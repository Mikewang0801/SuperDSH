import { randomUUID } from 'node:crypto'
import { WorkflowError } from './engine.ts'
import type { NativeModelOption, NativeRoute, NativeStatus, ProviderStepExecution, ProviderStepResult, StepSelection } from './types.ts'

interface NativeAgent { readonly id: string }
interface NativeAgentsService {
  get(id: string): NativeAgent | undefined
  create(options: {
    sessionId: string; meta: { cwd: string; agentPreset?: string }; agentOptions: NativeRoute;
    signal: AbortSignal; setup?: (ctx: unknown) => Promise<void>;
  }): Promise<{ agent: NativeAgent; dispose(): Promise<void> }>
}
interface NativeProvider {
  readonly name: string
  readonly capabilities?: { readonly agentOptions?: boolean; readonly depthLimit?: boolean; readonly outputSchema?: boolean }
  readonly inheritsParentContext?: boolean
  readonly prepareContinuable?: unknown
  readonly start?: unknown
}
interface NativeResult {
  readonly stopReason: string
  readonly output: readonly { readonly type: string; readonly text?: unknown }[]
  readonly diagnostic?: string
  readonly structured?: unknown
}
interface NativeActivation {
  readonly childId: string
  readonly result: Promise<NativeResult>
  dispose(): Promise<void>
}
interface NativeSubagentsService {
  getProvider(name: string): NativeProvider | undefined
  resolveMaxDepth(): number | undefined
  startActivation(spec: {
    provider: 'spawn'; parent: NativeAgent; label: string; cwd: string; agentOptions: NativeRoute;
    prompt: { type: 'text'; text: string }[]; delivery: 'caller'; maxDepth: number; signal: AbortSignal; outputSchema?: Record<string, unknown>;
  }): Promise<NativeActivation>
  drainDescendants(parents: readonly NativeAgent[]): Promise<void>
}
interface NativeLlmService {
  listProviders(): readonly { readonly id: string }[]
  listModels(provider: string): Promise<readonly { readonly id: string; readonly name: string }[]>
  isModelInCatalog(provider: string, model: string): Promise<boolean>
}
interface NativePresetsService {
  resolve(id?: string): Promise<{ readonly id: string; readonly broken?: string }>
  assertNewConversationPreset(preset: string): void
  mount(ctx: unknown, id: string): Promise<unknown>
}
export interface NativeRuntimeHost {
  getAgents(): NativeAgentsService | undefined
  getSubagents(): NativeSubagentsService | undefined
  /** Return the underlying identity of a context-bound service view. */
  serviceIdentity(service: object): object
  getLlm(): NativeLlmService | undefined
  getDefaultModel(): { currentSelection(): NativeRoute } | undefined
  getPresets(): NativePresetsService | undefined
  hasPermissionBoundary(): boolean
  onError?: (error: unknown) => void
}
export interface NativeSubagentBridge {
  inspect(): Promise<NativeStatus>
  resolveSelection(pick: StepSelection): Promise<NativeRoute & { providerName: 'spawn' }>
  executeStep(request: ProviderStepExecution): Promise<ProviderStepResult>
}

function isTrustedSpawnProvider(provider: NativeProvider | undefined): provider is NativeProvider {
  return provider?.name === 'spawn' && typeof provider.prepareContinuable === 'function' && provider.start === undefined
    && provider.inheritsParentContext === false && provider.capabilities?.agentOptions === true && provider.capabilities.depthLimit === true
}
const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128 && id.trim() === id
const OUTPUT_LIMIT = 256 * 1024
function routeError(code: string, status = 409): WorkflowError { return new WorkflowError(code, status) }

export function createNativeSubagentBridge(host: NativeRuntimeHost): NativeSubagentBridge {
  function admission() {
    const agents = host.getAgents()
    const subagents = host.getSubagents()
    const provider = subagents?.getProvider('spawn')
    if (!agents || !subagents || !isTrustedSpawnProvider(provider)) throw routeError('provider_runner_unavailable')
    if (!host.hasPermissionBoundary()) throw routeError('permission_boundary_unavailable')
    let depth: number | undefined
    try { depth = subagents.resolveMaxDepth() } catch { throw routeError('delegation_disabled') }
    if (typeof depth !== 'number' || !Number.isSafeInteger(depth) || depth < 1) throw routeError('delegation_disabled')
    const llm = host.getLlm()
    if (!llm) throw routeError('model_unavailable')
    return { agents, subagents, provider, llm, maxDepth: Math.min(1, depth) }
  }
  function defaultRoute(): NativeRoute | undefined {
    const choice = host.getDefaultModel()?.currentSelection()
    if (choice && validId(choice.provider) && validId(choice.model)) return { provider: choice.provider, model: choice.model }
  }
  async function catalog(llm: NativeLlmService): Promise<NativeModelOption[]> {
    const models = await Promise.all(llm.listProviders().filter(p => validId(p.id)).map(async ({ id }) => {
      try {
        return (await llm.listModels(id)).filter(entry => validId(entry.id))
          .map(entry => ({ provider: id, model: entry.id, name: entry.name.slice(0, 200) }))
      } catch { return [] }
    }))
    return [...new Map(models.flat().map(entry => [JSON.stringify([entry.provider, entry.model]), entry])).values()]
  }
  async function inspect(): Promise<NativeStatus> {
    const registered = host.getSubagents()?.getProvider('spawn')
    const base = { spawnRegistered: registered !== undefined, supportsModelOverride: isTrustedSpawnProvider(registered) }
    try {
      const { llm } = admission()
      const models = await catalog(llm)
      const choice = defaultRoute()
      const defaultModel = choice && models.some(entry => entry.provider === choice.provider && entry.model === choice.model) ? choice : undefined
      return { ...base, available: models.length > 0, models, defaultModel, reason: models.length ? undefined : 'model_unavailable' }
    } catch (error) {
      return { ...base, available: false, models: [], reason: error instanceof WorkflowError ? error.code : 'provider_unavailable' }
    }
  }
  async function resolveSelection(pick: StepSelection): Promise<NativeRoute & { providerName: 'spawn' }> {
    if (pick.runnerId !== 'spawn') throw routeError('provider_runner_unavailable')
    const { llm } = admission()
    let { provider, model } = pick
    const choice = defaultRoute()
    if (provider !== undefined && model === undefined) throw routeError('invalid_model_selection', 400)
    try {
      if (model === undefined) { provider = choice?.provider; model = choice?.model }
      else if (provider === undefined) {
        if (choice && await llm.isModelInCatalog(choice.provider, model)) provider = choice.provider
        else {
          const matches = (await catalog(llm)).filter(entry => entry.model === model)
          if (matches.length > 1) throw routeError('ambiguous_model')
          provider = matches[0]?.provider
        }
      }
      if (!validId(provider) || !validId(model) || !await llm.isModelInCatalog(provider, model)) throw routeError('model_unavailable')
    } catch (error) {
      throw error instanceof WorkflowError ? error : routeError('model_unavailable')
    }
    return { providerName: 'spawn', provider, model }
  }
  async function executeStep(request: ProviderStepExecution): Promise<ProviderStepResult> {
    const { signal } = request
    const base: ProviderStepResult = { providerName: 'spawn' }
    const startup = new AbortController()
    const abortStartup = () => startup.abort(signal.reason)
    signal.addEventListener('abort', abortStartup, { once: true })
    let parent: Awaited<ReturnType<NativeAgentsService['create']>> | undefined
    let subagents: NativeSubagentsService | undefined
    let activation: NativeActivation | undefined
    let disposal: Promise<void> | undefined
    let result: NativeResult | undefined
    let failure: string | undefined
    let teardownError = false
    let usedOutputSchema = false
    let abortPublished: (() => void) | undefined
    function disposeActivation() {
      return disposal ??= Promise.resolve().then(() => activation?.dispose())
    }
    async function cleanup(operation: () => Promise<void>) {
      try { await operation() } catch { teardownError = true }
    }
    try {
      signal.throwIfAborted()
      const { provider, model } = await resolveSelection(request.selection)
      const runtime = admission()
      subagents = runtime.subagents
      const agentsIdentity = host.serviceIdentity(runtime.agents)
      const subagentsIdentity = host.serviceIdentity(subagents)
      const presets = host.getPresets()
      let presetId: string | undefined
      if (presets) {
        try {
          const preset = await presets.resolve(undefined)
          if (preset.broken !== undefined) throw routeError('preset_unavailable')
          presets.assertNewConversationPreset(preset.id)
          presetId = preset.id
        } catch { throw routeError('preset_unavailable') }
      }
      signal.throwIfAborted()
      const options = { provider, model }
      parent = await runtime.agents.create({
        sessionId: `session-wf-parent-${randomUUID()}`, meta: { cwd: request.cwd, ...(presetId && { agentPreset: presetId }) },
        agentOptions: options, signal: startup.signal,
        setup: presets && presetId ? async ctx => {
          try { await presets.mount(ctx, presetId); presets.assertNewConversationPreset(presetId) }
          catch { throw routeError('preset_unavailable') }
        } : undefined,
      })
      signal.throwIfAborted()
      const current = admission()
      if (host.serviceIdentity(current.agents) !== agentsIdentity
        || host.serviceIdentity(current.subagents) !== subagentsIdentity || current.provider !== runtime.provider
        || current.agents.get(parent.agent.id) !== parent.agent) throw routeError('provider_runner_unavailable')
      usedOutputSchema = current.provider.capabilities?.outputSchema === true
      const outputSchema = usedOutputSchema ? {
        type: 'object', additionalProperties: false, required: ['outcome', 'summary'],
        properties: {
          outcome: { type: 'string', enum: request.step.transitions.map(edge => edge.outcome) },
          summary: { type: 'string' }, notes: { type: 'string' },
          deliverables: { type: 'array', items: { type: 'string' } },
        },
      } : undefined
      const prompt = usedOutputSchema ? 'Prefer the structured_output tool for the final report. Use the marked format below if the tool is unavailable.\n\n' + request.prompt : request.prompt
      activation = await subagents.startActivation({
        provider: 'spawn', label: `workflow:${request.step.id}`, prompt: [{ type: 'text', text: prompt }],
        ...(outputSchema && { outputSchema }),
        parent: parent.agent, cwd: request.cwd, agentOptions: options, maxDepth: current.maxDepth,
        delivery: 'caller', signal: startup.signal,
      })
      base.parentSessionId = parent.agent.id
      base.childSessionId = activation.childId
      try {
        request.onActivated?.({ parentSessionId: parent.agent.id, childSessionId: activation.childId })
      } catch (error) { host.onError?.(error) }
      signal.removeEventListener('abort', abortStartup)
      // Only the exact activation owns post-publication cancellation. The race here
      // does not release the engine's lock: the finally block awaits teardown.
      const cancelled = new Promise<never>((_, reject) => {
        abortPublished = () => { void disposeActivation().catch(() => {}); reject(signal.reason) }
        signal.addEventListener('abort', abortPublished, { once: true })
        if (signal.aborted) abortPublished()
      })
      result = await Promise.race([activation.result, cancelled])
    } catch (error) { failure = error instanceof WorkflowError ? error.code : 'provider_step_failed' }
    finally {
      signal.removeEventListener('abort', abortStartup)
      if (abortPublished) signal.removeEventListener('abort', abortPublished)
      if (activation) await cleanup(disposeActivation)
      if (parent && subagents) await cleanup(() => subagents!.drainDescendants([parent!.agent]))
      if (parent) await cleanup(() => parent!.dispose())
    }
    if (teardownError) {
      host.onError?.(new Error('Workflow native teardown failed'))
      return { ...base, errorCode: 'teardown_failed', teardownError: true }
    }
    if (!result) return { ...base, errorCode: signal.aborted ? 'step_aborted' : failure ?? 'provider_step_failed' }
    const parts: string[] = []
    let bytes = 0
    for (const block of result.output) if (block.type === 'text' && typeof block.text === 'string') {
      bytes += Buffer.byteLength(block.text)
      if (bytes > OUTPUT_LIMIT) return { ...base, errorCode: 'output_too_large' }
      parts.push(block.text)
    }
    const output = parts.join('')
    const structured = usedOutputSchema ? result.structured : undefined
    if (structured !== undefined && Buffer.byteLength(JSON.stringify(structured) ?? '') + bytes > OUTPUT_LIMIT) {
      return { ...base, errorCode: 'output_too_large' }
    }
    if (signal.aborted) return { ...base, stopReason: 'aborted', errorCode: 'step_aborted', output, structured }
    if (result.stopReason !== 'completed') {
      const code = result.stopReason === 'aborted' ? 'step_aborted' : result.stopReason === 'max-tokens' ? 'step_max_tokens'
        : result.stopReason === 'refusal' ? 'step_refusal' : 'provider_step_failed'
      const structuredFallbackCandidate = usedOutputSchema && result.stopReason === 'error'
        && result.diagnostic === undefined && structured === undefined && output.length > 0
      return { ...base, stopReason: result.stopReason, errorCode: code, output, structured, structuredFallbackCandidate }
    }
    return { ...base, stopReason: 'completed', output, structured }
  }
  return { inspect, resolveSelection, executeStep }
}
