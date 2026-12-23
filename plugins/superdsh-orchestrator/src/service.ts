/** Implements the shared Cordis service and serializes preference mutations. */
import { DEFAULT_CONFIG, OrchestratorError, OrchestratorStore, parseConfigPatch, parseOverride, SESSION_LIMIT, sessionId } from './store.ts'
import type { SubagentSyncRecord } from './store.ts'
import { OrchestratorTurns } from './state-machine.ts'
import { syncSubagentDefault } from './subagent-sync.ts'
import type { SubagentSettings } from './subagent-sync.ts'
import type {
  CatalogModelOption, ModelRouteRef, OrchestratorConfig, OrchestratorEvent, OrchestratorStatePayload,
  SessionOrchestratorOverride, SessionOrchestratorState, SubagentSyncStatus, SuperdshOrchestratorService,
} from './types.ts'

interface ServiceOptions {
  store: OrchestratorStore
  catalog(): Promise<CatalogModelOption[]>
  defaultModel(): ModelRouteRef | undefined
  settings(): SubagentSettings | undefined
  onError(): void
}
export class OrchestratorService implements SuperdshOrchestratorService {
  private readonly options: ServiceOptions
  private config: OrchestratorConfig = { ...DEFAULT_CONFIG }
  private overrides = new Map<string, SessionOrchestratorOverride>()
  private catalog: CatalogModelOption[] = []
  private lastRefresh = 0
  private refresh: Promise<void> | undefined
  private sync: SubagentSyncRecord | undefined
  private syncStatus: SubagentSyncStatus = 'disabled'
  private readonly listeners = new Set<(event: OrchestratorEvent) => void>()
  private queue: Promise<unknown> = Promise.resolve()
  readonly turns = new OrchestratorTurns(sessionId => this.emit({ kind: 'session', sessionId }))

  constructor(options: ServiceOptions) { this.options = options }

  async init(): Promise<void> {
    const [saved, overrides] = await Promise.all([this.options.store.readConfig(), this.options.store.readSessions()])
    this.config = saved.config
    this.overrides = overrides
    this.sync = saved.sync
    if (this.config.planner || this.config.executor || this.overrides.size > 0) await this.refreshCatalog()
    await this.syncDefault()
  }

  refreshCatalog(force = false): Promise<void> {
    if (this.refresh) return this.refresh
    if (!force && Date.now() - this.lastRefresh < 15_000) return Promise.resolve()
    this.refresh = this.options.catalog().then(catalog => {
      this.catalog = catalog
    }, () => {
      this.catalog = []
      this.options.onError()
    }).finally(() => {
      this.lastRefresh = Date.now()
      this.refresh = undefined
    })
    return this.refresh
  }

  private supports(route: ModelRouteRef | null): boolean {
    return route === null || this.catalog.some(entry => entry.provider === route.provider && entry.model === route.model &&
      (route.reasoningEffort === undefined || entry.reasoningEfforts?.some(effort => effort.id === route.reasoningEffort)))
  }

  private async syncDefault(): Promise<void> {
    const { enabled, syncSubagentDefaultModel, executor } = this.config
    const active = enabled && syncSubagentDefaultModel
    if (active && (!executor || !this.supports(executor))) { this.syncStatus = 'unavailable'; return }
    try {
      this.syncStatus = await syncSubagentDefault(this.options.settings(), active ? executor : null, this.sync, async record => {
        await this.options.store.writeConfig(this.config, record)
        this.sync = record
      })
    } catch {
      this.syncStatus = 'unavailable'
      this.options.onError()
    }
  }

  getSubagentSyncStatus(): SubagentSyncStatus { return this.syncStatus }

  getConfig(): OrchestratorConfig { return structuredClone(this.config) }

  getEffectiveRoles(id?: string) {
    const { enabled, planner, executor, syncSubagentDefaultModel } = id === undefined ? this.config : this.effective(id)
    return structuredClone({ enabled, planner: this.supports(planner) ? planner : null,
      executor: this.supports(executor) ? executor : null, syncSubagentDefaultModel })
  }

  private effective(id: string): OrchestratorConfig { return { ...this.config, ...this.overrides.get(id) } }

  turnConfig(id: string): OrchestratorConfig {
    const config = this.effective(id)
    const { planner, executor } = this.getEffectiveRoles(id)
    return { ...config, planner, executor, syncSubagentDefaultModel: config.syncSubagentDefaultModel &&
      this.syncStatus === 'synced' && executor?.provider === this.config.executor?.provider && executor?.model === this.config.executor?.model }
  }

  getSessionState(id: string): SessionOrchestratorState {
    const { enabled, planner, executor, handoffMode, autoReview, maxAutoRounds } = this.effective(id)
    const unreadyReason = !planner ? 'planner_missing' : !executor ? 'executor_missing'
      : !this.supports(planner) || !this.supports(executor) ? 'model_unavailable' : undefined
    return structuredClone({
      sessionId: id, effectiveEnabled: enabled, ready: !unreadyReason, unreadyReason,
      phase: 'idle', activeRole: null, activeModel: null, planner, executor, handoffMode, autoReview, maxAutoRounds,
      currentRound: 0, override: this.overrides.get(id) ?? {}, updatedAt: 0, ...this.turns.view(id),
    })
  }

  async getState(): Promise<OrchestratorStatePayload> {
    await this.refreshCatalog()
    const ids = new Set([...this.overrides.keys(), ...this.activeIds])
    return { config: this.getConfig(), catalog: structuredClone(this.catalog),
      defaultModel: this.options.defaultModel() ?? null, subagentSyncStatus: this.syncStatus,
      sessions: Object.fromEntries([...ids].map(id => [id, this.getSessionState(id)])) }
  }

  private readonly activeIds = new Set<string>()

  private emit(event: OrchestratorEvent): void {
    if (event.kind === 'session') {
      if (this.turns.view(event.sessionId).phase) this.activeIds.add(event.sessionId)
      else this.activeIds.delete(event.sessionId)
    }
    for (const listener of this.listeners) {
      try { listener(event) } catch { this.options.onError() }
    }
  }

  subscribe(listener: (event: OrchestratorEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work)
    this.queue = result.catch(() => {})
    return result
  }

  private async validateModels(config: SessionOrchestratorOverride): Promise<void> {
    if (config.planner || config.executor) await this.refreshCatalog(true)
    if ((config.planner && !this.supports(config.planner)) || (config.executor && !this.supports(config.executor))) {
      throw new OrchestratorError('model_unavailable', 409)
    }
  }

  updateConfig(input: unknown): Promise<OrchestratorConfig> {
    return this.serial(async () => {
      const patch = parseConfigPatch(input)
      await this.validateModels(patch)
      const next = { ...this.config, ...patch }
      await this.options.store.writeConfig(next, this.sync)
      this.config = next
      await this.syncDefault()
      this.emit({ kind: 'config' })
      return this.getConfig()
    })
  }

  setSessionOverride(id: string, input: unknown): Promise<SessionOrchestratorState> {
    return this.serial(async () => {
      sessionId(id)
      const override = parseOverride(input)
      await this.validateModels(override)
      const next = new Map(this.overrides)
      next.delete(id)
      if (Object.keys(override).length) next.set(id, override)
      while (next.size > SESSION_LIMIT) {
        const oldest = next.keys().next()
        if (oldest.done) break
        next.delete(oldest.value)
      }
      await this.options.store.writeSessions(next)
      const evicted = [...this.overrides.keys()].filter(key => key !== id && !next.has(key))
      this.overrides = next
      for (const key of evicted) this.emit({ kind: 'session', sessionId: key })
      this.emit({ kind: 'session', sessionId: id })
      return this.getSessionState(id)
    })
  }
}
