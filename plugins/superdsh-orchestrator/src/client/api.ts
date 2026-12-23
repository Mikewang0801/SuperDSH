/** Browser API client and external state store for the dual-model orchestrator. */
import type {
  CatalogModelOption,
  ModelRouteRef,
  OrchestratorConfig,
  OrchestratorEvent,
  OrchestratorStatePayload,
  SessionOrchestratorOverride,
  SessionOrchestratorState,
} from '../types.ts'

const API_PREFIX = '/api/superdsh-orchestrator/'
const RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const

/** Editable global configuration fields accepted by POST /config (never includes schemaVersion). */
export type OrchestratorConfigPatch = Partial<Omit<OrchestratorConfig, 'schemaVersion'>>

/** Structured error raised when an orchestrator HTTP endpoint responds with a non-2xx status. */
export class OrchestratorApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, status: number) {
    super(code)
    this.name = 'OrchestratorApiError'
    this.code = code
    this.status = status
  }
}

/** Immutable snapshot exposed to React components via useSyncExternalStore. */
export interface OrchestratorClientSnapshot {
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  readonly savingConfig: boolean
  readonly pendingSessions: Readonly<Record<string, boolean>>
  readonly error: string | null
  readonly state: OrchestratorStatePayload | null
  readonly sessions: Readonly<Record<string, SessionOrchestratorState>>
}

const INITIAL_SNAPSHOT: OrchestratorClientSnapshot = {
  status: 'idle',
  savingConfig: false,
  pendingSessions: {},
  error: null,
  state: null,
  sessions: {},
}

function readErrorCode(data: unknown, fallbackStatus: number): string {
  if (typeof data === 'object' && data !== null && 'code' in data) {
    const code = (data as { code?: unknown }).code
    if (typeof code === 'string' && code.length > 0) return code
  }
  return `http_${fallbackStatus}`
}

function parseEvent(raw: string): OrchestratorEvent | undefined {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const record = parsed as { kind?: unknown; sessionId?: unknown }
    if (record.kind === 'config') return { kind: 'config' }
    if (record.kind === 'session' && typeof record.sessionId === 'string' && record.sessionId.length > 0) {
      return { kind: 'session', sessionId: record.sessionId }
    }
  } catch {
    // Malformed SSE frames are ignored so the stream stays alive.
  }
  return undefined
}

async function requestJson<T>(path: string, signal?: AbortSignal, body?: unknown): Promise<T> {
  const response = await fetch(API_PREFIX + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const data: unknown = await response.json().catch(() => undefined)
  if (!response.ok) throw new OrchestratorApiError(readErrorCode(data, response.status), response.status)
  return data as T
}

function pickConfigPatch(patch: OrchestratorConfigPatch): OrchestratorConfigPatch {
  const clean: OrchestratorConfigPatch = {}
  if (patch.enabled !== undefined) clean.enabled = patch.enabled
  if (patch.planner !== undefined) clean.planner = patch.planner
  if (patch.executor !== undefined) clean.executor = patch.executor
  if (patch.handoffMode !== undefined) clean.handoffMode = patch.handoffMode
  if (patch.autoReview !== undefined) clean.autoReview = patch.autoReview
  if (patch.maxAutoRounds !== undefined) clean.maxAutoRounds = patch.maxAutoRounds
  if (patch.syncSubagentDefaultModel !== undefined) clean.syncSubagentDefaultModel = patch.syncSubagentDefaultModel
  return clean
}

/**
 * Compare two optional model routes including reasoning effort.
 * @param left - First model route or null.
 * @param right - Second model route or null.
 * @returns True when both routes match identically.
 */
export function sameModelRoute(left: ModelRouteRef | null | undefined, right: ModelRouteRef | null | undefined): boolean {
  if (!left && !right) return true
  if (!left || !right) return false
  return left.provider === right.provider
    && left.model === right.model
    && left.reasoningEffort === right.reasoningEffort
}

/**
 * Find the matching catalog entry for a saved route.
 * @param catalog - Available provider/model catalog options.
 * @param route - Saved route to resolve.
 * @returns Matching catalog entry, or undefined when unavailable.
 */
export function findCatalogModel(
  catalog: readonly CatalogModelOption[],
  route: ModelRouteRef | null | undefined,
): CatalogModelOption | undefined {
  if (!route) return undefined
  return catalog.find(entry => entry.provider === route.provider && entry.model === route.model)
}

/**
 * Render a concise human-readable label for a model route.
 * @param catalog - Available provider/model catalog options.
 * @param route - Saved route to format.
 * @param emptyLabel - Label returned when no route is configured.
 * @returns Display string including effort when set.
 */
export function formatModelRoute(
  catalog: readonly CatalogModelOption[],
  route: ModelRouteRef | null | undefined,
  emptyLabel: string,
): string {
  if (!route) return emptyLabel
  const entry = findCatalogModel(catalog, route)
  const name = entry ? entry.name : `${route.provider}/${route.model}`
  if (!route.reasoningEffort) return name
  const effort = entry?.reasoningEfforts?.find(item => item.id === route.reasoningEffort)?.name ?? route.reasoningEffort
  return `${name} · ${effort}`
}

/**
 * Build a provisional session state from global config while GET /session is in flight.
 * @param sessionId - Root session id.
 * @param config - Current global configuration.
 * @param catalog - Current model catalog.
 * @returns Provisional session state with idle phase and empty override.
 */
export function deriveFallbackSessionState(
  sessionId: string,
  config: OrchestratorConfig,
  catalog: readonly CatalogModelOption[],
): SessionOrchestratorState {
  const supports = (route: ModelRouteRef | null) => route === null || catalog.some(entry =>
    entry.provider === route.provider
    && entry.model === route.model
    && (route.reasoningEffort === undefined || entry.reasoningEfforts?.some(effort => effort.id === route.reasoningEffort)))
  const unreadyReason = !config.planner
    ? 'planner_missing'
    : !config.executor
      ? 'executor_missing'
      : !supports(config.planner) || !supports(config.executor)
        ? 'model_unavailable'
        : undefined
  return {
    sessionId,
    effectiveEnabled: config.enabled,
    ready: unreadyReason === undefined,
    unreadyReason,
    phase: 'idle',
    activeRole: null,
    activeModel: null,
    planner: config.planner,
    executor: config.executor,
    handoffMode: config.handoffMode,
    autoReview: config.autoReview,
    maxAutoRounds: config.maxAutoRounds,
    currentRound: 0,
    override: {},
    updatedAt: 0,
  }
}

/** Shared client store syncing global config, catalog, and watched session states via HTTP and SSE. */
export class OrchestratorClientStore {
  private snapshot: OrchestratorClientSnapshot = INITIAL_SNAPSHOT
  private readonly listeners = new Set<() => void>()
  private readonly watchers = new Map<string, number>()
  private readonly sessionGenerations = new Map<string, number>()
  private readonly sessionControllers = new Map<string, AbortController>()
  private stateController: AbortController | null = null
  private stateGeneration = 0
  private eventSource: EventSource | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempt = 0
  private disposed = false

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => {}
    this.listeners.add(listener)
    if (this.listeners.size === 1) this.openStream()
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) this.closeStream()
    }
  }

  readonly getSnapshot = (): OrchestratorClientSnapshot => this.snapshot

  private update(next: Partial<OrchestratorClientSnapshot>): void {
    if (this.disposed) return
    this.snapshot = { ...this.snapshot, ...next }
    for (const listener of this.listeners) listener()
  }

  private openStream(): void {
    if (this.disposed || this.eventSource !== null || typeof EventSource === 'undefined') return
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    const source = new EventSource(API_PREFIX + 'events', { withCredentials: true })
    this.eventSource = source
    source.onopen = () => {
      this.reconnectAttempt = 0
    }
    source.onmessage = (event) => {
      this.reconnectAttempt = 0
      const parsed = parseEvent(event.data)
      if (!parsed) return
      if (parsed.kind === 'config') {
        void this.refreshState()
      } else if (this.watchers.has(parsed.sessionId) || Object.hasOwn(this.snapshot.sessions, parsed.sessionId)) {
        void this.fetchSession(parsed.sessionId)
      }
    }
    source.onerror = () => {
      if (this.eventSource !== source) return
      source.close()
      this.eventSource = null
      if (this.disposed || this.listeners.size === 0) return
      const delay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)]!
      this.reconnectAttempt += 1
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null
        this.openStream()
      }, delay)
    }
  }

  private closeStream(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.eventSource !== null) {
      this.eventSource.close()
      this.eventSource = null
    }
    this.reconnectAttempt = 0
  }

  ensureLoaded(): Promise<void> {
    if (this.snapshot.status === 'ready' || this.snapshot.status === 'loading') return Promise.resolve()
    return this.refreshState()
  }

  async refreshState(): Promise<void> {
    if (this.disposed) return
    this.stateController?.abort()
    const controller = new AbortController()
    this.stateController = controller
    const generation = ++this.stateGeneration
    if (this.snapshot.state === null) this.update({ status: 'loading', error: null })
    else this.update({ error: null })
    try {
      const payload = await requestJson<OrchestratorStatePayload>('state', controller.signal)
      if (this.disposed || generation !== this.stateGeneration || controller.signal.aborted) return
      this.update({
        status: 'ready',
        error: null,
        state: payload,
        sessions: { ...this.snapshot.sessions, ...payload.sessions },
      })
      for (const sessionId of this.watchers.keys()) {
        if (!Object.hasOwn(payload.sessions, sessionId)) void this.fetchSession(sessionId)
      }
    } catch (error) {
      if (this.disposed || generation !== this.stateGeneration || controller.signal.aborted) return
      const code = error instanceof OrchestratorApiError ? error.code : 'network_error'
      this.update({ status: this.snapshot.state === null ? 'error' : 'ready', error: code })
    } finally {
      if (this.stateController === controller) this.stateController = null
    }
  }

  watchSession(sessionId: string): () => void {
    if (this.disposed || !sessionId) return () => {}
    const count = this.watchers.get(sessionId) ?? 0
    this.watchers.set(sessionId, count + 1)
    void this.ensureLoaded()
    void this.fetchSession(sessionId)
    let active = true
    return () => {
      if (!active) return
      active = false
      const current = this.watchers.get(sessionId)
      if (current === undefined) return
      if (current <= 1) {
        this.watchers.delete(sessionId)
        this.sessionControllers.get(sessionId)?.abort()
        this.sessionControllers.delete(sessionId)
      } else {
        this.watchers.set(sessionId, current - 1)
      }
    }
  }

  async fetchSession(sessionId: string): Promise<void> {
    if (this.disposed || !sessionId) return
    this.sessionControllers.get(sessionId)?.abort()
    const controller = new AbortController()
    this.sessionControllers.set(sessionId, controller)
    const generation = (this.sessionGenerations.get(sessionId) ?? 0) + 1
    this.sessionGenerations.set(sessionId, generation)
    try {
      const next = await requestJson<SessionOrchestratorState>(
        `session?id=${encodeURIComponent(sessionId)}`,
        controller.signal,
      )
      if (this.disposed || controller.signal.aborted || this.sessionGenerations.get(sessionId) !== generation) return
      this.update({ sessions: { ...this.snapshot.sessions, [sessionId]: next } })
    } catch {
      // Transient session fetch failures retain the last known snapshot.
    } finally {
      if (this.sessionControllers.get(sessionId) === controller) this.sessionControllers.delete(sessionId)
    }
  }

  async saveConfig(patch: OrchestratorConfigPatch): Promise<OrchestratorStatePayload> {
    if (this.disposed) throw new OrchestratorApiError('disposed', 0)
    this.update({ savingConfig: true, error: null })
    try {
      const payload = await requestJson<OrchestratorStatePayload>('config', undefined, pickConfigPatch(patch))
      if (!this.disposed) {
        this.stateGeneration += 1
        this.update({
          status: 'ready',
          savingConfig: false,
          error: null,
          state: payload,
          sessions: { ...this.snapshot.sessions, ...payload.sessions },
        })
        for (const sessionId of this.watchers.keys()) {
          if (!Object.hasOwn(payload.sessions, sessionId)) void this.fetchSession(sessionId)
        }
      }
      return payload
    } catch (error) {
      const code = error instanceof OrchestratorApiError ? error.code : 'network_error'
      this.update({ savingConfig: false, error: code })
      throw error instanceof OrchestratorApiError ? error : new OrchestratorApiError(code, 0)
    }
  }

  async saveSessionOverride(sessionId: string, override: SessionOrchestratorOverride): Promise<SessionOrchestratorState> {
    if (this.disposed) throw new OrchestratorApiError('disposed', 0)
    this.update({ pendingSessions: { ...this.snapshot.pendingSessions, [sessionId]: true } })
    const generation = (this.sessionGenerations.get(sessionId) ?? 0) + 1
    this.sessionGenerations.set(sessionId, generation)
    try {
      const next = await requestJson<SessionOrchestratorState>('session', undefined, { sessionId, override })
      if (!this.disposed && this.sessionGenerations.get(sessionId) === generation) {
        this.update({ sessions: { ...this.snapshot.sessions, [sessionId]: next } })
      }
      return next
    } catch (error) {
      const code = error instanceof OrchestratorApiError ? error.code : 'network_error'
      throw error instanceof OrchestratorApiError ? error : new OrchestratorApiError(code, 0)
    } finally {
      if (!this.disposed) {
        const pendingSessions = { ...this.snapshot.pendingSessions }
        delete pendingSessions[sessionId]
        this.update({ pendingSessions })
      }
    }
  }

  dispose(): void {
    this.disposed = true
    this.closeStream()
    this.stateController?.abort()
    this.stateController = null
    for (const controller of this.sessionControllers.values()) controller.abort()
    this.sessionControllers.clear()
    this.watchers.clear()
    this.listeners.clear()
  }
}
