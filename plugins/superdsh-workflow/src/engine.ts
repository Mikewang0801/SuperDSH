import { randomUUID } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'
import { buildStepPrompt, createSimulatedStepExecutor, parseStepReport, probeRunners, validateStepReportObject } from './adapters.ts'
import { RUN_ID, WorkflowStore } from './store.ts'
import { BUILTIN_TEMPLATES } from './templates.ts'
import { COMPLETE, RUNNER_IDS, edgeKey } from './types.ts'
import type { NativeSubagentBridge } from './subagent-bridge.ts'
import type { NativeStatus, ProviderStepResult, RunnerProber, StepExecutor, StepSelection, StepTransition, WorkflowOrchestratorRoles, WorkflowRun, WorkflowSettings, WorkflowStatePayload, WorkflowStepDef, WorkflowTemplate, WorkspaceOption } from './types.ts'
import { fields, parseWorkflowDocument, runnerId, selection, serializeWorkflowYaml, text, validateWorkflowTemplate } from './yaml.ts'

export class WorkflowError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status }
}
const active = (run: WorkflowRun) => ['running', 'waiting_pick', 'waiting_review', 'waiting_input'].includes(run.status)
const current = (run: WorkflowRun) => run.template.steps.find(step => step.id === run.stepId)!
const last = (run: WorkflowRun) => run.turns.at(-1)!
const retryableErrors = ['invalid_report', 'executor_failed', 'step_timeout', 'provider_step_failed', 'step_aborted', 'step_max_tokens', 'step_refusal', 'output_too_large']
interface EngineOptions {
  store: WorkflowStore
  executor?: StepExecutor
  nativeBridge?: NativeSubagentBridge
  prober?: RunnerProber
  getOrchestratorRoles?: () => WorkflowOrchestratorRoles
  getWorkspaces?: () => readonly WorkspaceOption[]
  allowedRoots?: readonly string[]
  now?: () => number
  idGenerator?: () => string
  onError?: (error: unknown) => void
}
function settingsPatch(value: unknown): WorkflowSettings {
  const row = fields(value, RUNNER_IDS)
  const patch: WorkflowSettings = {}
  for (const [key, entry] of Object.entries(row)) {
    const id = runnerId(key)
    const config = fields(entry, ['enabled', 'defaultModel'])
    const item: NonNullable<WorkflowSettings[typeof id]> = {}
    if (config.enabled !== undefined) {
      if (typeof config.enabled !== 'boolean') throw new WorkflowError('invalid_settings')
      item.enabled = config.enabled
    }
    if (config.defaultModel !== undefined) item.defaultModel = text(config.defaultModel, 128, 'default model').trim()
    patch[id] = item
  }
  return patch
}
function storedRun(value: unknown): WorkflowRun | undefined {
  if (!value || typeof value !== 'object') return
  const run = value as WorkflowRun
  try {
    const template = validateWorkflowTemplate(run.template)
    if (typeof run.id !== 'string' || !RUN_ID.test(run.id) || !template.steps.some(step => step.id === run.stepId)
      || !Number.isSafeInteger(run.revision) || !Number.isFinite(run.createdAt) || !Number.isFinite(run.updatedAt)
      || typeof run.cwd !== 'string' || !isAbsolute(run.cwd) || typeof run.task !== 'string'
      || !Array.isArray(run.turns) || run.turns.length > template.maxTotalTurns
      || run.turns.some(turn => !turn || !template.steps.some(step => step.id === turn.stepId) || turn.executionMode !== run.executionMode
         || (turn.providerName !== undefined && (run.executionMode !== 'provider' || turn.providerName !== 'spawn'))
         || (turn.childSessionId !== undefined && (run.executionMode !== 'provider' || typeof turn.childSessionId !== 'string' || turn.childSessionId.length > 128))
         || (turn.parentSessionId !== undefined && (run.executionMode !== 'provider' || typeof turn.parentSessionId !== 'string'
           || turn.parentSessionId.length === 0 || turn.parentSessionId.length > 128)))
      || !run.retries || typeof run.retries !== 'object' || Array.isArray(run.retries)
      || Object.values(run.retries).some(count => !Number.isSafeInteger(count) || count < 0)
      || (run.executionMode !== 'simulated' && run.executionMode !== 'provider')
      || !['running', 'waiting_pick', 'waiting_review', 'waiting_input', 'completed', 'failed', 'cancelled', 'interrupted'].includes(run.status)
      || (['running', 'waiting_review', 'interrupted'].includes(run.status) && last(run)?.stepId !== run.stepId)
      || (run.status === 'waiting_review' && !last(run).report)) return
    return { ...run, template }
  } catch { return undefined }
}

export class WorkflowEngine {
  private options: EngineOptions
  private executor: StepExecutor
  private queue: Promise<unknown> = Promise.resolve()
  private disposed = false
  private ready = false
  private token = 0
  private readonly tasks = new Map<string, { token: number; controller: AbortController }>()
  private readonly workspaceLocks = new Map<string, string>()
  private readonly taintedWorkspaces = new Set<string>()
  private readonly teardowns = new Set<Promise<void>>()
  private readonly templates = new Map(BUILTIN_TEMPLATES.map(template => [template.id, validateWorkflowTemplate(template)]))
  private readonly runs = new Map<string, WorkflowRun>()
  private settings: WorkflowSettings = {}
  constructor(options: EngineOptions) {
    this.options = options
    this.executor = options.executor ?? createSimulatedStepExecutor()
  }
  private get store(): WorkflowStore { return this.options.store }
  private now(): number { return this.options.now?.() ?? Date.now() }
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.queue.then(fn)
    this.queue = result.catch(() => undefined)
    return result
  }
  private ensureReady(): void {
    if (!this.ready || this.disposed) throw new WorkflowError('workflow_unavailable', 503)
  }
  init(): Promise<void> {
    return this.serial(async () => {
      if (this.ready) return
      const templates = await this.store.readTemplates()
      if (Array.isArray(templates)) for (const value of templates) {
        try {
          const template = validateWorkflowTemplate(value)
          if (!this.templates.has(template.id)) this.templates.set(template.id, { ...template, builtin: false })
        } catch { this.options.onError?.(new Error('Skipped invalid stored workflow template')) }
      }
      try { this.settings = settingsPatch(await this.store.readSettings() ?? {}) } catch { this.options.onError?.(new Error('Ignored invalid workflow settings')) }
      for (const value of await this.store.readRuns()) {
        const run = storedRun(value)
        if (!run) { this.options.onError?.(new Error('Skipped invalid stored workflow run')); continue }
        if (run.status === 'running') {
          run.status = 'interrupted'
          last(run).finishedAt = this.now()
          last(run).error = 'interrupted'
          await this.commit(run)
        } else this.runs.set(run.id, run)
      }
      this.ready = true
    })
  }
  private async commit(run: WorkflowRun): Promise<void> {
    run.revision++
    run.updatedAt = this.now()
    await this.store.writeRun(run)
    this.runs.set(run.id, run)
  }
  private lookup(id: unknown): WorkflowRun {
    if (typeof id !== 'string' || !RUN_ID.test(id)) throw new WorkflowError('invalid_run_id')
    const run = this.runs.get(id)
    if (!run) throw new WorkflowError('run_not_found', 404)
    return run
  }
  getRun(id: unknown): WorkflowRun { this.ensureReady(); return structuredClone(this.lookup(id)) }
  async getState(): Promise<WorkflowStatePayload> {
    this.ensureReady()
    const native = await this.inspectNative()
    const runners = await probeRunners(this.settings, this.options.prober, native)
    return {
      orchestratorRoles: this.orchestratorRoles(),
      templates: structuredClone([...this.templates.values()]), runners,
      nativeExecution: { available: native.available, defaultModel: native.defaultModel, reason: native.reason },
      workspaces: [...this.options.getWorkspaces?.() ?? []],
      runs: [...this.runs.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 100)
        .map(({ id, status, updatedAt, executionMode, template }) => ({ id, status, updatedAt, executionMode, templateName: template.name })),
    }
  }
  private orchestratorRoles(): WorkflowOrchestratorRoles {
    try { return this.options.getOrchestratorRoles?.() ?? { available: false } }
    catch { return { available: false } }
  }
  private async inspectNative(): Promise<NativeStatus> {
    if (this.settings.spawn?.enabled === false) return { available: false, reason: 'runner_disabled', spawnRegistered: false, supportsModelOverride: false, models: [] }
    return await this.options.nativeBridge?.inspect() ?? { available: false, reason: 'provider_unavailable', spawnRegistered: false, supportsModelOverride: false, models: [] }
  }
  async probeRunners() { this.ensureReady(); return probeRunners(this.settings, this.options.prober, await this.inspectNative()) }
  saveTemplate(input: unknown): Promise<WorkflowTemplate> {
    return this.serial(async () => {
      this.ensureReady()
      const template = { ...validateWorkflowTemplate(input), builtin: false }
      if (this.templates.get(template.id)?.builtin) throw new WorkflowError('builtin_template', 409)
      const rest = [...this.templates.values()].filter(item => !item.builtin && item.id !== template.id)
      if (rest.length >= 50) throw new WorkflowError('template_limit', 409)
      await this.store.writeTemplates([...rest, template])
      this.templates.set(template.id, template)
      return structuredClone(template)
    })
  }
  importTemplate(raw: string): Promise<WorkflowTemplate> { return this.saveTemplate(parseWorkflowDocument(raw)) }
  deleteTemplate(id: string): Promise<void> {
    return this.serial(async () => {
      this.ensureReady()
      const template = this.templates.get(id)
      if (!template) throw new WorkflowError('template_not_found', 404)
      if (template.builtin) throw new WorkflowError('builtin_template', 409)
      await this.store.writeTemplates([...this.templates.values()].filter(item => !item.builtin && item.id !== id))
      this.templates.delete(id)
    })
  }
  exportTemplateYaml(id: string): string {
    this.ensureReady()
    const template = this.templates.get(id)
    if (!template) throw new WorkflowError('template_not_found', 404)
    return serializeWorkflowYaml(template)
  }
  updateSettings(input: unknown): Promise<WorkflowSettings> {
    return this.serial(async () => {
      this.ensureReady()
      const patch = settingsPatch(input)
      const settings = { ...this.settings }
      for (const id of RUNNER_IDS) if (patch[id]) settings[id] = { ...settings[id], ...patch[id] }
      await this.store.writeSettings(settings)
      this.settings = settings
      return structuredClone(settings)
    })
  }
  private async authorizeDirectory(value: unknown): Promise<string> {
    const reject = () => new WorkflowError('workspace_not_authorized', 403)
    if (typeof value !== 'string' || value.length > 4096 || !isAbsolute(value)) throw reject()
    const cwd = await realpath(value).catch(() => undefined)
    if (!cwd || !(await stat(cwd).catch(() => undefined))?.isDirectory()) throw reject()
    const roots = [...this.options.getWorkspaces?.().map(item => item.path) ?? [], ...this.options.allowedRoots ?? []]
    for (const root of roots) {
      if (!isAbsolute(root)) continue
      const path = await realpath(root).catch(() => undefined)
      if (!path || !(await stat(path).catch(() => undefined))?.isDirectory()) continue
      const offset = relative(path, cwd)
      if (offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset)) return cwd
    }
    throw reject()
  }
  private checkWorkspace(cwd: string): void {
    const contains = (root: string, target: string) => {
      const offset = relative(root, target)
      return offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset)
    }
    const overlaps = (path: string) => contains(path, cwd) || contains(cwd, path)
    if ([...this.taintedWorkspaces].some(overlaps)) throw new WorkflowError('workspace_teardown_failed', 409)
    if ([...this.workspaceLocks.keys()].some(overlaps)) throw new WorkflowError('workspace_busy', 409)
  }
  private async resolvedPick(pick: StepSelection, mode: WorkflowRun['executionMode']): Promise<StepSelection> {
    if (this.settings[pick.runnerId]?.enabled === false) throw new WorkflowError('runner_disabled', 409)
    if (mode === 'provider') {
      if (!this.options.nativeBridge) throw new WorkflowError('provider_unavailable', 409)
      const { provider, model } = await this.options.nativeBridge.resolveSelection(pick)
      return { ...pick, provider, model }
    }
    const model = pick.model ?? this.settings[pick.runnerId]?.defaultModel
    return { ...pick, ...(model ? { model } : {}) }
  }
  private checkDifferent(run: WorkflowRun, step: WorkflowStepDef, pick: StepSelection): void {
    if (!step.differentFromStep) return
    const other = run.turns.findLast(turn => turn.stepId === step.differentFromStep && turn.selection && turn.report)?.selection
    if (!other) throw new WorkflowError('comparison_step_unavailable', 409)
    if (other.runnerId === pick.runnerId && (other.provider ?? '') === (pick.provider ?? '') && (other.model ?? '') === (pick.model ?? '') && !pick.overrideDifferentConstraint) {
      throw new WorkflowError('different_runner_required', 409)
    }
  }
  private async enter(run: WorkflowRun): Promise<void> {
    if (run.turns.length >= run.template.maxTotalTurns) { run.status = 'failed'; run.error = 'turn_limit'; return }
    const step = current(run)
    run.error = undefined
    if (step.agentPolicy === 'human') { run.status = 'waiting_input'; return }
    const isOrchestrated = step.agentPolicy === 'orchestrator_planner' || step.agentPolicy === 'orchestrator_executor'
    const roles = isOrchestrated ? this.orchestratorRoles() : undefined
    const route = step.agentPolicy === 'orchestrator_planner' ? roles?.planner : roles?.executor
    const auto: StepSelection | undefined = step.agentPolicy === 'pinned' ? step.pinned
      : step.agentPolicy === 'follow_task' ? run.taskSelection
      : route ? { runnerId: run.executionMode === 'provider' ? 'spawn' : 'dsh', provider: route.provider, model: route.model } : undefined
    if (auto) {
      try { await this.begin(run, auto); return } catch (error) {
        if (!(error instanceof WorkflowError) && !isOrchestrated) throw error
        run.error = error instanceof WorkflowError ? error.code : 'model_unavailable'
      }
    }
    run.status = 'waiting_pick'
  }
  private async begin(run: WorkflowRun, input: StepSelection): Promise<void> {
    const step = current(run)
    if (run.executionMode === 'provider') this.checkWorkspace(run.cwd)
    const pick = await this.resolvedPick(input, run.executionMode)
    this.checkDifferent(run, step, pick)
    run.taskSelection ??= { runnerId: pick.runnerId, provider: pick.provider, model: pick.model }
    run.turns.push({ stepId: step.id, executionMode: run.executionMode, selection: pick, startedAt: this.now() })
    run.status = 'running'
    run.error = undefined
  }
  startRun(input: unknown): Promise<WorkflowRun> {
    return this.serial(async () => {
      this.ensureReady()
      const row = fields(input, ['templateId', 'task', 'cwd', 'taskSelection', 'executionMode'])
      const template = this.templates.get(text(row.templateId, 64, 'template id'))
      if (!template) throw new WorkflowError('template_not_found', 404)
      if ([...this.runs.values()].filter(active).length >= 8) throw new WorkflowError('active_run_limit', 409)
      const cwd = await this.authorizeDirectory(row.cwd)
      const mode = row.executionMode === undefined ? 'simulated' : row.executionMode
      if (mode !== 'simulated' && mode !== 'provider') throw new WorkflowError('invalid_execution_mode')
      if (mode === 'provider') {
        this.checkWorkspace(cwd)
        const status = await this.inspectNative()
        if (!status.available) throw new WorkflowError(status.reason === 'delegation_disabled' || status.reason === 'permission_boundary_unavailable'
          ? status.reason : 'provider_unavailable', 409)
      }
      const id = this.options.idGenerator?.() ?? randomUUID()
      if (!RUN_ID.test(id) || this.runs.has(id)) throw new WorkflowError('run_id_conflict', 409)
      const run: WorkflowRun = {
        id, template: structuredClone(template), cwd, task: text(row.task, 6000, 'task'), executionMode: mode,
        status: 'waiting_pick', stepId: template.entryStepId, revision: 0, createdAt: this.now(), updatedAt: this.now(), turns: [], retries: {},
      }
      if (row.taskSelection !== undefined) run.taskSelection = await this.resolvedPick(selection(row.taskSelection), mode)
      await this.enter(run)
      return this.saveAndLaunch(run)
    })
  }
  private update(id: unknown, revision: unknown, fn: (run: WorkflowRun) => void | Promise<void>): Promise<WorkflowRun> {
    return this.serial(async () => {
      const run = this.getRun(id)
      if (run.revision !== revision) throw new WorkflowError('stale_run_revision', 409)
      await fn(run)
      return this.saveAndLaunch(run)
    })
  }
  private async saveAndLaunch(run: WorkflowRun): Promise<WorkflowRun> {
    await this.commit(run)
    if (run.status === 'running' && !this.tasks.has(run.id) && !this.disposed) this.launch(run)
    return structuredClone(run)
  }
  submitPick(id: unknown, input: unknown): Promise<WorkflowRun> {
    const row = fields(input, ['revision', 'selection'])
    return this.update(id, row.revision, async run => {
      if (run.status !== 'waiting_pick') throw new WorkflowError('not_waiting_pick', 409)
      run.cwd = await this.authorizeDirectory(run.cwd)
      await this.begin(run, selection(row.selection, true))
    })
  }
  private async transition(run: WorkflowRun, edge: StepTransition, feedback?: string): Promise<void> {
    if (edge.isReturn) {
      const key = edgeKey(run.stepId, edge)
      const count = run.retries[key] ?? 0
      if (count >= edge.maxRetries!) { run.status = 'failed'; run.error = 'return_limit'; return }
      run.retries[key] = count + 1
    }
    run.feedback = edge.isReturn ? feedback ?? last(run).report?.summary : undefined
    if (edge.targetStepId === COMPLETE) { run.status = 'completed'; return }
    run.stepId = edge.targetStepId
    await this.enter(run)
  }
  private decision(id: unknown, input: unknown, review: boolean): Promise<WorkflowRun> {
    const row = fields(input, ['revision', 'outcome', 'feedback'])
    return this.update(id, row.revision, async run => {
      if (run.status !== (review ? 'waiting_review' : 'waiting_input')) throw new WorkflowError('not_waiting_decision', 409)
      run.cwd = await this.authorizeDirectory(run.cwd)
      const edge = current(run).transitions.find(edge => edge.outcome === row.outcome)
      if (!edge || (review && !edge.isReturn && last(run).report?.outcome !== edge.outcome)) throw new WorkflowError('invalid_decision')
      const feedback = row.feedback === undefined ? undefined : text(row.feedback, 2000, 'feedback')
      if (!review) run.turns.push({ stepId: run.stepId, executionMode: run.executionMode, startedAt: this.now(), finishedAt: this.now() })
      last(run).decision = { outcome: edge.outcome, feedback }
      await this.transition(run, edge, feedback)
    })
  }
  submitReview(id: unknown, input: unknown): Promise<WorkflowRun> { return this.decision(id, input, true) }
  submitHumanInput(id: unknown, input: unknown): Promise<WorkflowRun> { return this.decision(id, input, false) }
  retryStep(id: unknown, revision: unknown): Promise<WorkflowRun> {
    return this.update(id, revision, async run => {
      if (run.status !== 'interrupted' && !(run.status === 'failed' && retryableErrors.includes(run.error ?? ''))) throw new WorkflowError('not_retryable', 409)
      run.cwd = await this.authorizeDirectory(run.cwd)
      if (run.executionMode === 'provider') this.checkWorkspace(run.cwd)
      await this.enter(run)
    })
  }
  async cancelRun(id: unknown, revision: unknown): Promise<WorkflowRun> {
    return this.serial(async () => {
      const run = this.getRun(id)
      if (revision !== run.revision) throw new WorkflowError('stale_run_revision', 409)
      if (!active(run)) throw new WorkflowError('not_active', 409)
      if (run.status === 'running') { last(run).finishedAt = this.now(); last(run).error = 'cancelled' }
      run.status = 'cancelled'
      run.error = undefined
      await this.commit(run)
      const task = this.tasks.get(run.id)
      if (run.executionMode === 'simulated') this.tasks.delete(run.id)
      task?.controller.abort()
      return structuredClone(run)
    })
  }
  private launch(run: WorkflowRun): void {
    if (run.executionMode === 'provider') { this.launchNative(run); return }
    const token = ++this.token
    const controller = new AbortController()
    this.tasks.set(run.id, { token, controller })
    const step = current(run)
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(step.timeoutMs ?? 30_000)])
    const execute = async (): Promise<void> => {
      let output: string | undefined
      let failure: string | undefined
      const abort = () => signal.throwIfAborted()
      let onAbort: (() => void) | undefined
      try {
        await this.authorizeDirectory(run.cwd)
        abort()
        const cancelled = new Promise<never>((_, reject) => {
          onAbort = () => reject(signal.reason)
          signal.addEventListener('abort', onAbort, { once: true })
        })
        try {
          output = await Promise.race([Promise.resolve().then(() => this.executor({
            step: structuredClone(step), selection: structuredClone(last(run).selection!), signal,
            prompt: buildStepPrompt({ task: run.task, step, feedback: run.feedback, prior: run.turns.flatMap(turn => turn.report ? [turn.report] : []) }),
          })), cancelled])
        } finally { if (onAbort) signal.removeEventListener('abort', onAbort) }
      } catch (error) { failure = signal.aborted ? 'step_timeout' : error instanceof WorkflowError ? error.code : 'executor_failed' }
      await this.serial(async () => {
        if (this.disposed || this.tasks.get(run.id)?.token !== token) return
        const nextRun = this.getRun(run.id)
        const turn = last(nextRun)
        turn.finishedAt = this.now()
        if (output !== undefined) {
          turn.logTail = output.slice(-4096)
          try { turn.report = parseStepReport(output, step.transitions.map(edge => edge.outcome)) } catch { failure = 'invalid_report' }
        }
        if (failure || !turn.report) { nextRun.status = 'failed'; nextRun.error = turn.error = failure ?? 'invalid_report' }
        else if (step.reviewGate === 'human_review') nextRun.status = 'waiting_review'
        else await this.transition(nextRun, step.transitions.find(edge => edge.outcome === turn.report!.outcome)!)
        await this.commit(nextRun)
        this.tasks.delete(run.id)
        if (nextRun.status === 'running') this.launch(nextRun)
      })
    }
    void execute().catch(error => this.options.onError?.(error))
  }
  private launchNative(run: WorkflowRun): void {
    const token = ++this.token
    const controller = new AbortController()
    this.checkWorkspace(run.cwd)
    this.workspaceLocks.set(run.cwd, run.id)
    this.tasks.set(run.id, { token, controller })
    const step = current(run)
    const deadline = AbortSignal.timeout(step.timeoutMs ?? 300_000)
    const signal = AbortSignal.any([controller.signal, deadline])
    const execute = async () => {
      let result: ProviderStepResult | undefined
      let failure: string | undefined
      try {
        const cwd = await this.authorizeDirectory(run.cwd)
        if (cwd !== run.cwd) throw new WorkflowError('workspace_not_authorized', 403)
        signal.throwIfAborted()
        const bridge = this.options.nativeBridge
        if (!bridge) throw new WorkflowError('provider_unavailable', 409)
        try {
          result = await bridge.executeStep({ runId: run.id, cwd, step: structuredClone(step),
            selection: structuredClone(last(run).selection!), signal,
            prompt: buildStepPrompt({ task: run.task, step, feedback: run.feedback, prior: run.turns.flatMap(turn => turn.report ? [turn.report] : []) }),
          })
        } catch {
          // An unexpected bridge rejection cannot certify quiescence.
          result = { providerName: 'spawn', errorCode: 'teardown_failed', teardownError: true }
        }
      } catch (error) { failure = error instanceof WorkflowError ? error.code : 'provider_step_failed' }
      finally {
        if (result?.teardownError) this.taintedWorkspaces.add(run.cwd)
        this.workspaceLocks.delete(run.cwd)
      }
      await this.serial(async () => {
        if (this.disposed || this.tasks.get(run.id)?.token !== token) return
        this.tasks.delete(run.id)
        const next = this.getRun(run.id)
        const turn = last(next)
        turn.providerName = result?.providerName
        turn.parentSessionId = result?.parentSessionId
        turn.childSessionId = result?.childSessionId
        if (result?.output) turn.logTail = result.output.slice(-4096)
        else if (result?.structured !== undefined) {
          try { turn.logTail = JSON.stringify(result.structured)?.slice(-4096) }
          catch { /* Invalid structured output may fail serialization and report validation. */ }
        }
        if (next.status === 'cancelled') {
          if (result?.teardownError) next.error = 'teardown_failed'
          if (turn.childSessionId || result?.teardownError) await this.commit(next)
          return
        }
        turn.finishedAt = this.now()
        failure = result?.teardownError ? 'teardown_failed' : deadline.aborted ? 'step_timeout' : failure ?? result?.errorCode
        const allowed = step.transitions.map(edge => edge.outcome)
        const fallback = result?.structuredFallbackCandidate === true && result.errorCode === 'provider_step_failed'
        if ((!failure && result?.stopReason === 'completed') || (fallback && failure === 'provider_step_failed' && !deadline.aborted)) {
          try {
            if (result?.structured !== undefined) turn.report = validateStepReportObject(result.structured, allowed)
            else if (result?.output !== undefined) turn.report = parseStepReport(result.output, allowed)
            failure = turn.report ? undefined : 'invalid_report'
          } catch { failure = 'invalid_report' }
        }
        if (failure || !turn.report) { next.status = 'failed'; next.error = turn.error = failure ?? 'invalid_report' }
        else if (step.reviewGate === 'human_review') next.status = 'waiting_review'
        else await this.transition(next, step.transitions.find(edge => edge.outcome === turn.report!.outcome)!)
        await this.saveAndLaunch(next)
      })
    }
    const completion = execute().catch(() => this.options.onError?.(new Error('Workflow native completion failed')))
    this.teardowns.add(completion)
    void completion.then(() => this.teardowns.delete(completion), () => this.teardowns.delete(completion))
  }
  async dispose(): Promise<void> {
    this.disposed = true
    for (const task of this.tasks.values()) task.controller.abort()
    this.tasks.clear()
    await Promise.allSettled([...this.teardowns])
    await this.queue
  }
}
