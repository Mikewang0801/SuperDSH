import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'
import { buildStepPrompt, createSimulatedStepExecutor, parseStepReport, probeRunners, validateStepReportObject } from './adapters.ts'
import { RUN_ID, WorkflowStore } from './store.ts'
import { BUILTIN_TEMPLATES } from './templates.ts'
import { COMPLETE, RUNNER_IDS, edgeKey } from './types.ts'
import type { NativeSubagentBridge } from './subagent-bridge.ts'
import type { NativeStatus, ProviderStepResult, RunSummary, RunnerProber, StepExecutor, StepSelection, StepTransition, WorkflowEvent, WorkflowOrchestratorRoles, WorkflowRun, WorkflowRunOrigin, WorkflowSessionBridge, WorkflowSettings, WorkflowStatePayload, WorkflowStepDef, WorkflowSuggestion, WorkflowSuggestionSource, WorkflowTemplate, WorkspaceOption } from './types.ts'
import { fields, parseWorkflowDocument, runnerId, selection, serializeWorkflowYaml, text, validateWorkflowTemplate } from './yaml.ts'

export class WorkflowError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status }
}
const active = (run: WorkflowRun) => ['running', 'waiting_pick', 'waiting_review', 'waiting_input'].includes(run.status)
const receiptDue = (run: WorkflowRun) => ['completed', 'failed', 'cancelled'].includes(run.status)
  && run.sessionId !== undefined && run.receiptInjectedAt === undefined
const templateVersion = (template: WorkflowTemplate) => createHash('sha256').update(JSON.stringify(template)).digest('hex')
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
  session?: WorkflowSessionBridge
  validateChatSession?: (sessionId: string) => Promise<boolean>
  receiptRetryDelayMs?: number
  receiptTimeoutMs?: number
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
      || (run.status === 'waiting_review' && !last(run).report)
      || (run.sessionId !== undefined && (typeof run.sessionId !== 'string' || run.sessionId.length === 0 || run.sessionId.length > 128))
      || (run.origin !== undefined && run.origin !== 'workspace_panel' && run.origin !== 'chat')
      || (run.summaryTitle !== undefined && (typeof run.summaryTitle !== 'string' || run.summaryTitle.length > 200))
      || (run.suggestionId !== undefined && (typeof run.suggestionId !== 'string' || !RUN_ID.test(run.suggestionId)))
      || (run.receiptInjectedAt !== undefined && !Number.isFinite(run.receiptInjectedAt))) return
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
  private readonly receiptJobs = new Map<string, AbortController>()
  private readonly receipts = new Set<Promise<void>>()
  private readonly templates = new Map(BUILTIN_TEMPLATES.map(template => [template.id, validateWorkflowTemplate(template)]))
  private readonly runs = new Map<string, WorkflowRun>()
  private readonly suggestions = new Map<string, WorkflowSuggestion>()
  private readonly runsBySuggestion = new Map<string, string>()
  private readonly listeners = new Set<(event: WorkflowEvent) => void>()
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
        if (run.suggestionId !== undefined && !this.runsBySuggestion.has(run.suggestionId)) {
          this.runsBySuggestion.set(run.suggestionId, run.id)
        }
      }
      const storedSuggestions = await this.store.readSuggestions()
      if (Array.isArray(storedSuggestions)) for (const value of storedSuggestions) {
        const suggestion = this.storedSuggestion(value)
        if (!suggestion) { this.options.onError?.(new Error('Skipped invalid stored workflow suggestion')); continue }
        const runId = this.runsBySuggestion.get(suggestion.id)
        const run = runId === undefined ? undefined : this.runs.get(runId)
        if (run && run.sessionId === suggestion.sessionId && suggestion.status === 'pending') {
          this.markSuggestionStarted(suggestion, run)
        } else {
          this.suggestions.set(suggestion.id, suggestion)
        }
      }
      this.ready = true
      for (const run of this.runs.values()) this.scheduleReceipt(run)
    })
  }
  private storedSuggestion(value: unknown): WorkflowSuggestion | undefined {
    if (!value || typeof value !== 'object') return
    const row = value as WorkflowSuggestion
    try {
      if (typeof row.id !== 'string' || !RUN_ID.test(row.id)
        || typeof row.sessionId !== 'string' || row.sessionId.length === 0 || row.sessionId.length > 128
        || typeof row.cwd !== 'string' || !isAbsolute(row.cwd)
        || typeof row.templateId !== 'string'
        || (row.templateVersion !== undefined && (typeof row.templateVersion !== 'string' || !/^[a-f0-9]{64}$/u.test(row.templateVersion)))
        || typeof row.task !== 'string' || row.task.length === 0 || row.task.length > 6000
        || (row.title !== undefined && (typeof row.title !== 'string' || row.title.length > 200))
        || !Number.isFinite(row.createdAt) || !Number.isFinite(row.updatedAt)
        || !['pending', 'started', 'dismissed', 'superseded'].includes(row.status)
        || !['agent_tool', 'slash_command', 'action_card'].includes(row.source)
        || (row.executionMode !== 'simulated' && row.executionMode !== 'provider')
        || !Array.isArray(row.stepsPreview) || row.stepsPreview.length > 100
        || row.stepsPreview.some(step => !step || typeof step.id !== 'string' || step.id.length > 64
          || typeof step.title !== 'string' || step.title.length > 150
          || !['pick_at_start', 'pinned', 'follow_task', 'human', 'orchestrator_planner', 'orchestrator_executor'].includes(step.agentPolicy)
          || (step.reviewGate !== undefined && step.reviewGate !== 'none' && step.reviewGate !== 'human_review'))) return
      return structuredClone(row)
    } catch { return undefined }
  }
  private emit(event: WorkflowEvent): void {
    for (const listener of this.listeners) {
      try { listener(event) } catch { this.options.onError?.(new Error('Workflow event listener failed')) }
    }
  }
  subscribe(listener: (event: WorkflowEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private async commit(run: WorkflowRun): Promise<void> {
    run.revision++
    run.updatedAt = this.now()
    await this.store.writeRun(run)
    this.runs.set(run.id, run)
    // The run record is the durable commit for explicit approval.
    if (run.suggestionId !== undefined && !this.runsBySuggestion.has(run.suggestionId)) {
      this.runsBySuggestion.set(run.suggestionId, run.id)
      const suggestion = this.suggestions.get(run.suggestionId)
      if (suggestion?.status === 'pending') {
        this.markSuggestionStarted(suggestion, run)
        this.emit({ kind: 'suggestion', suggestionId: suggestion.id, sessionId: suggestion.sessionId })
      }
    }
    this.emit({ kind: 'run', runId: run.id, sessionId: run.sessionId })
    if (receiptDue(run)) this.scheduleReceipt(run)
    else if (active(run)) {
      this.receiptJobs.get(run.id)?.abort()
      this.receiptJobs.delete(run.id)
    }
  }
  private scheduleReceipt(run: WorkflowRun): void {
    const bridge = this.options.session
    if (!bridge || this.disposed || !receiptDue(run) || this.receiptJobs.has(run.id)) return
    const controller = new AbortController()
    this.receiptJobs.set(run.id, controller)
    const job = this.deliverReceipt(run.id, bridge, controller.signal).catch(error => {
      if (!controller.signal.aborted) this.options.onError?.(error)
    })
    this.receipts.add(job)
    void job.finally(() => {
      this.receipts.delete(job)
      if (this.receiptJobs.get(run.id) === controller) this.receiptJobs.delete(run.id)
    })
  }
  private async deliverReceipt(runId: string, bridge: WorkflowSessionBridge, signal: AbortSignal): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await delay(this.options.receiptRetryDelayMs ?? 15_000, undefined, { signal, ref: false })
      const run = this.runs.get(runId)
      if (signal.aborted || !run || !receiptDue(run)) return

      try {
        const deadline = new AbortController()
        const attemptSignal = AbortSignal.any([signal, deadline.signal])
        const timer = setTimeout(() => deadline.abort(), this.options.receiptTimeoutMs ?? 60_000)
        timer.unref()
        let abort: (() => void) | undefined
        let injected: boolean
        try {
          const cancelled = new Promise<false>(resolve => {
            abort = () => resolve(false)
            attemptSignal.addEventListener('abort', abort, { once: true })
          })
          injected = await Promise.race([bridge.injectReceipt(structuredClone(run), attemptSignal), cancelled])
        } finally {
          clearTimeout(timer)
          if (abort) attemptSignal.removeEventListener('abort', abort)
        }
        if (!injected) continue

        await this.serial(async () => {
          const current = this.runs.get(runId)
          if (signal.aborted || !current || !receiptDue(current)) return
          await this.commit({ ...current, receiptInjectedAt: this.now() })
        })
        return
      } catch (error) {
        if (!signal.aborted) this.options.onError?.(error)
      }
    }
  }
  private lookup(id: unknown): WorkflowRun {
    if (typeof id !== 'string' || !RUN_ID.test(id)) throw new WorkflowError('invalid_run_id')
    const run = this.runs.get(id)
    if (!run) throw new WorkflowError('run_not_found', 404)
    return run
  }
  getRun(id: unknown): WorkflowRun { this.ensureReady(); return structuredClone(this.lookup(id)) }
  private summarize(run: WorkflowRun): RunSummary {
    const stepIndex = run.template.steps.findIndex(step => step.id === run.stepId)
    const step = stepIndex >= 0 ? run.template.steps[stepIndex] : undefined
    const completedSteps = new Set(run.turns.filter(turn => turn.finishedAt !== undefined && turn.report !== undefined).map(turn => turn.stepId)).size
    const lastTurn = run.turns.at(-1)
    return {
      id: run.id, revision: run.revision, status: run.status, createdAt: run.createdAt, updatedAt: run.updatedAt,
      executionMode: run.executionMode, templateId: run.template.id, templateName: run.template.name,
      task: run.task, cwd: run.cwd, stepId: run.stepId, stepTitle: step?.title ?? run.stepId,
      stepIndex, totalSteps: run.template.steps.length, completedSteps,
      activeStepStartedAt: run.status === 'running' ? lastTurn?.startedAt : undefined,
      sessionId: run.sessionId, origin: run.origin, summaryTitle: run.summaryTitle,
      needsAttention: run.status === 'waiting_pick' || run.status === 'waiting_review' || run.status === 'waiting_input' || run.status === 'failed',
    }
  }
  private persistedSuggestions(suggestions = this.suggestions.values()): WorkflowSuggestion[] {
    return [...suggestions].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 200)
  }
  async getState(): Promise<WorkflowStatePayload> {
    this.ensureReady()
    const native = await this.inspectNative()
    const runners = await probeRunners(this.settings, this.options.prober, native)
    return {
      orchestratorRoles: this.orchestratorRoles(),
      templates: structuredClone([...this.templates.values()]), runners,
      nativeExecution: { available: native.available, defaultModel: native.defaultModel, reason: native.reason },
      workspaces: [...this.options.getWorkspaces?.() ?? []],
      runs: [...this.runs.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 100).map(run => this.summarize(run)),
      suggestions: this.persistedSuggestions().map(suggestion => structuredClone(suggestion)),
    }
  }
  getSessionStatus(sessionId: string, runId?: string): { runs: RunSummary[]; suggestions: WorkflowSuggestion[] } {
    this.ensureReady()
    const suggestions = [...this.suggestions.values()].filter(item => item.sessionId === sessionId)
      .sort((a, b) => b.updatedAt - a.updatedAt).map(item => structuredClone(item))
    if (runId !== undefined) {
      const run = this.lookup(runId)
      if (run.sessionId !== sessionId) throw new WorkflowError('run_not_found', 404)
      return { runs: [this.summarize(run)], suggestions }
    }
    const runs = [...this.runs.values()].filter(run => run.sessionId === sessionId)
      .sort((a, b) => b.updatedAt - a.updatedAt).map(run => this.summarize(run))
    return { runs, suggestions }
  }
  hasActiveSessionRun(sessionId: string): boolean {
    return [...this.runs.values()].some(run => run.sessionId === sessionId && active(run))
  }
  async cancelSessionRuns(sessionId: string): Promise<number> {
    return this.serial(async () => {
      let count = 0
      for (const run of this.runs.values()) {
        if (run.sessionId !== sessionId || !active(run)) continue
        if (run.status === 'running') { last(run).finishedAt = this.now(); last(run).error = 'cancelled' }
        run.status = 'cancelled'
        run.error = undefined
        await this.commit(run)
        const task = this.tasks.get(run.id)
        if (run.executionMode === 'simulated') this.tasks.delete(run.id)
        task?.controller.abort()
        count++
      }
      return count
    })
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
  async describeWorkflows(includeSteps = false) {
    this.ensureReady()
    const native = await this.inspectNative()
    return {
      orchestratorRoles: this.orchestratorRoles(),
      nativeExecution: { available: native.available, defaultModel: native.defaultModel, reason: native.reason },
      templates: [...this.templates.values()].map(template => ({
        id: template.id, name: template.name, description: template.description, builtin: template.builtin === true,
        entryStepId: template.entryStepId, maxTotalTurns: template.maxTotalTurns,
        steps: template.steps.map(step => includeSteps
          ? { id: step.id, title: step.title, description: step.description, agentPolicy: step.agentPolicy, reviewGate: step.reviewGate, transitions: step.transitions }
          : { id: step.id, title: step.title, agentPolicy: step.agentPolicy }),
      })),
    }
  }
  saveTemplate(input: unknown): Promise<WorkflowTemplate> {
    return this.serial(async () => {
      this.ensureReady()
      const template = { ...validateWorkflowTemplate(input), builtin: false }
      if (this.templates.get(template.id)?.builtin) throw new WorkflowError('builtin_template', 409)
      const rest = [...this.templates.values()].filter(item => !item.builtin && item.id !== template.id)
      if (rest.length >= 50) throw new WorkflowError('template_limit', 409)
      await this.store.writeTemplates([...rest, template])
      this.templates.set(template.id, template)
      this.emit({ kind: 'state' })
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
      this.emit({ kind: 'state' })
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
      this.emit({ kind: 'state' })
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
      const row = fields(input, ['templateId', 'task', 'cwd', 'taskSelection', 'executionMode', 'sessionId', 'origin', 'summaryTitle'])
      return this.startRunRow(row)
    })
  }
  private async startRunRow(row: Record<string, unknown>, suggestionId?: string): Promise<WorkflowRun> {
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
    if (row.origin !== undefined && row.origin !== 'workspace_panel' && row.origin !== 'chat') throw new WorkflowError('invalid_origin')
    const origin: WorkflowRunOrigin = row.origin === 'chat' ? 'chat' : 'workspace_panel'
    let sessionId: string | undefined
    if (origin === 'chat') {
      sessionId = text(row.sessionId, 128, 'session id')
      if (this.options.validateChatSession && !(await this.options.validateChatSession(sessionId))) {
        throw new WorkflowError('session_not_found', 404)
      }
    } else if (row.sessionId !== undefined) {
      sessionId = text(row.sessionId, 128, 'session id')
    }
    const id = this.options.idGenerator?.() ?? randomUUID()
    if (!RUN_ID.test(id) || this.runs.has(id)) throw new WorkflowError('run_id_conflict', 409)
    const summaryTitle = row.summaryTitle === undefined
      ? (origin === 'workspace_panel' ? `工作流 · ${text(row.task, 6000, 'task').slice(0, 24).trim()}` : undefined)
      : text(row.summaryTitle, 120, 'summary title')
    const run: WorkflowRun = {
      id, template: structuredClone(template), cwd, task: text(row.task, 6000, 'task'), executionMode: mode,
      status: 'waiting_pick', stepId: template.entryStepId, revision: 0, createdAt: this.now(), updatedAt: this.now(), turns: [], retries: {},
      origin, summaryTitle,
    }
    run.suggestionId = suggestionId
    if (row.taskSelection !== undefined) run.taskSelection = await this.resolvedPick(selection(row.taskSelection), mode)
    await this.enter(run)
    const summary = origin === 'workspace_panel' && sessionId === undefined && summaryTitle !== undefined
      ? await this.options.session?.ensureSummarySession({ cwd, title: summaryTitle, task: run.task })
        .catch(error => { this.options.onError?.(error); return undefined })
      : undefined
    run.sessionId = summary?.sessionId ?? sessionId
    try {
      await this.commit(run)
    } catch (error) {
      await summary?.discard().catch(cleanupError => this.options.onError?.(cleanupError))
      throw error
    }
    return this.launchCommitted(run)
  }
  suggestWorkflow(input: unknown): Promise<WorkflowSuggestion> {
    return this.serial(async () => {
      this.ensureReady()
      const row = fields(input, ['sessionId', 'cwd', 'templateId', 'task', 'title', 'executionMode', 'source', 'turn', 'commandId'])
      const sessionId = text(row.sessionId, 128, 'session id')
      if (this.options.validateChatSession && !(await this.options.validateChatSession(sessionId))) {
        throw new WorkflowError('session_not_found', 404)
      }
      const cwd = await this.authorizeDirectory(row.cwd)
      const template = this.templates.get(text(row.templateId, 64, 'template id'))
      if (!template) throw new WorkflowError('template_not_found', 404)
      const mode = row.executionMode === undefined ? 'simulated' : row.executionMode
      if (mode !== 'simulated' && mode !== 'provider') throw new WorkflowError('invalid_execution_mode')
      const source = row.source === undefined ? 'agent_tool' : row.source
      if (source !== 'agent_tool' && source !== 'slash_command' && source !== 'action_card') throw new WorkflowError('invalid_suggestion_source')
      if (row.turn !== undefined && (!Number.isSafeInteger(row.turn) || (row.turn as number) < 0)) throw new WorkflowError('invalid_turn')
      const now = this.now()
      const id = `sug-${this.options.idGenerator?.() ?? randomUUID()}`
      if (!RUN_ID.test(id) || this.suggestions.has(id)) throw new WorkflowError('suggestion_id_conflict', 409)
      const suggestion: WorkflowSuggestion = {
        id, sessionId, cwd, templateId: template.id, templateName: template.name,
        templateVersion: templateVersion(template),
        title: row.title === undefined ? template.name : text(row.title, 120, 'title'),
        task: text(row.task, 6000, 'task'), executionMode: mode, status: 'pending', source: source as WorkflowSuggestionSource,
        createdAt: now, updatedAt: now,
        stepsPreview: template.steps.map(step => ({ id: step.id, title: step.title, agentPolicy: step.agentPolicy, reviewGate: step.reviewGate })),
        orchestratorRoles: this.orchestratorRoles(),
      }
      if (row.turn !== undefined) suggestion.turn = Number(row.turn)
      if (row.commandId !== undefined) suggestion.commandId = text(row.commandId, 128, 'command id')
      const next = new Map(this.suggestions)
      for (const item of next.values()) {
        if (item.sessionId === sessionId && item.status === 'pending') {
          next.set(item.id, { ...item, status: 'superseded', updatedAt: now })
        }
      }
      next.set(id, suggestion)
      await this.store.writeSuggestions(this.persistedSuggestions(next.values()))
      for (const [key, value] of next) this.suggestions.set(key, value)
      this.emit({ kind: 'suggestion', suggestionId: id, sessionId })
      return structuredClone(suggestion)
    })
  }
  private async transitionSuggestion(suggestion: WorkflowSuggestion, status: WorkflowSuggestion['status']): Promise<WorkflowSuggestion> {
    const updated = { ...suggestion, status, updatedAt: this.now() }
    const next = new Map(this.suggestions).set(updated.id, updated)
    await this.store.writeSuggestions(this.persistedSuggestions(next.values()))
    this.suggestions.set(updated.id, updated)
    this.emit({ kind: 'suggestion', suggestionId: updated.id, sessionId: updated.sessionId })
    return structuredClone(updated)
  }
  private markSuggestionStarted(suggestion: WorkflowSuggestion, run: WorkflowRun): void {
    this.suggestions.set(suggestion.id, { ...suggestion, status: 'started', runId: run.id, updatedAt: run.createdAt })
  }
  startSuggestion(input: unknown): Promise<{ suggestion: WorkflowSuggestion; run: WorkflowRun }> {
    return this.serial(async () => {
      this.ensureReady()
      const row = fields(input, ['id', 'executionMode'])
      const id = text(row.id, 80, 'suggestion id')
      const suggestion = this.suggestions.get(id)
      if (!suggestion) throw new WorkflowError('suggestion_not_found', 404)
      if (suggestion.status !== 'pending' || this.runsBySuggestion.has(id)) throw new WorkflowError('suggestion_not_pending', 409)
      const template = this.templates.get(suggestion.templateId)
      if (!template || suggestion.templateVersion !== templateVersion(template)) {
        throw new WorkflowError('suggestion_template_changed', 409)
      }
      const mode = row.executionMode === undefined ? suggestion.executionMode : row.executionMode
      if (mode !== 'simulated' && mode !== 'provider') throw new WorkflowError('invalid_execution_mode')
      const run = await this.startRunRow({
        templateId: suggestion.templateId, cwd: suggestion.cwd, task: suggestion.task,
        executionMode: mode, sessionId: suggestion.sessionId, origin: 'chat',
        summaryTitle: suggestion.title,
      }, id)
      return { suggestion: structuredClone(this.suggestions.get(id)!), run }
    })
  }
  dismissSuggestion(input: unknown): Promise<WorkflowSuggestion> {
    return this.serial(async () => {
      this.ensureReady()
      const row = fields(input, ['id'])
      const id = text(row.id, 80, 'suggestion id')
      const suggestion = this.suggestions.get(id)
      if (!suggestion) throw new WorkflowError('suggestion_not_found', 404)
      if (suggestion.status !== 'pending') throw new WorkflowError('suggestion_not_pending', 409)
      return this.transitionSuggestion(suggestion, 'dismissed')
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
    return this.launchCommitted(run)
  }
  private launchCommitted(run: WorkflowRun): WorkflowRun {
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
            onActivated: info => {
              void this.serial(async () => {
                if (this.disposed || this.tasks.get(run.id)?.token !== token) return
                const next = this.runs.get(run.id)
                if (!next) return
                const turn = last(next)
                if (turn.stepId !== step.id || turn.finishedAt !== undefined) return
                // Live-only update: the step-end commit persists these ids. Bumping
                // revision here would invalidate in-flight optimistic-lock actions.
                turn.parentSessionId = info.parentSessionId
                turn.childSessionId = info.childSessionId
                this.emit({ kind: 'run', runId: next.id, sessionId: next.sessionId })
              }).catch(error => this.options.onError?.(error))
            },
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
    for (const controller of this.receiptJobs.values()) controller.abort()
    this.receiptJobs.clear()
    for (const task of this.tasks.values()) task.controller.abort()
    this.tasks.clear()
    await Promise.allSettled([...this.teardowns, ...this.receipts])
    await this.queue
  }
}
