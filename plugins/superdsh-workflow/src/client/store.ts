import type {
  ExecutionMode,
  RunSummary,
  WorkflowEvent,
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowStatePayload,
  WorkflowSuggestion,
  WorkflowTemplate,
} from '../types.ts'
import { api, WORKFLOW_EVENTS_URL } from './api.ts'
import type { SessionStatusResponse, StartRunInput, StartSuggestionResponse, WorkflowApiClient } from './api.ts'

const RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const
const FALLBACK_POLL_MS = 2_500

const ACTIVE_STATUSES = new Set<WorkflowRunStatus>(['running', 'waiting_pick', 'waiting_review', 'waiting_input'])
const ATTENTION_STATUSES = new Set<WorkflowRunStatus>(['waiting_pick', 'waiting_review', 'waiting_input'])
const RETRYABLE_ERRORS = new Set([
  'invalid_report',
  'executor_failed',
  'step_timeout',
  'provider_step_failed',
  'step_aborted',
  'step_max_tokens',
  'step_refusal',
  'output_too_large',
])

export type WorkflowTab = 'runs' | 'templates'

export interface WorkflowClientError {
  readonly code: string
  readonly detail?: string
}

export interface StartingDraft {
  readonly template: WorkflowTemplate
  readonly task: string
  readonly cwd: string
  readonly mode: ExecutionMode
  readonly startedAt: number
}

export interface WorkflowClientSnapshot {
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  readonly error: WorkflowClientError | null
  readonly state: WorkflowStatePayload | null
  readonly runsById: Readonly<Record<string, WorkflowRun>>
  readonly runsBySession: Readonly<Record<string, readonly RunSummary[]>>
  readonly suggestionsBySession: Readonly<Record<string, readonly WorkflowSuggestion[]>>
  readonly mountedSuggestionIds: ReadonlySet<string>
  readonly mountedRunIds: ReadonlySet<string>
  readonly activeCount: number
  readonly attentionCount: number
  readonly focusedRunId: string | null
  readonly activeTab: WorkflowTab
  readonly startingDraft: StartingDraft | null
}

export interface MessageEventLike {
  readonly data: string
}

export interface EventSourceLike {
  onopen: ((event: unknown) => void) | null
  onmessage: ((event: MessageEventLike) => void) | null
  onerror: ((event: unknown) => void) | null
  addEventListener(type: string, listener: (event: MessageEventLike) => void): void
  removeEventListener?(type: string, listener: (event: MessageEventLike) => void): void
  close(): void
}

export interface WorkflowClientStoreOptions {
  readonly client?: WorkflowApiClient
  readonly createEventSource?: (url: string) => EventSourceLike | null
  readonly pollIntervalMs?: number
  readonly reconnectDelaysMs?: readonly number[]
}

const EMPTY_MOUNTED_IDS: ReadonlySet<string> = new Set()

const INITIAL_SNAPSHOT: WorkflowClientSnapshot = {
  status: 'idle',
  error: null,
  state: null,
  runsById: {},
  runsBySession: {},
  suggestionsBySession: {},
  mountedSuggestionIds: EMPTY_MOUNTED_IDS,
  mountedRunIds: EMPTY_MOUNTED_IDS,
  activeCount: 0,
  attentionCount: 0,
  focusedRunId: null,
  activeTab: 'runs',
  startingDraft: null,
}

export function isActiveRunStatus(status: WorkflowRunStatus): boolean {
  return ACTIVE_STATUSES.has(status)
}

export function isAttentionRunStatus(status: WorkflowRunStatus): boolean {
  return ATTENTION_STATUSES.has(status)
}

export function isRetryableRun(run: Pick<WorkflowRun, 'status' | 'error'>): boolean {
  return run.status === 'interrupted' || (run.status === 'failed' && RETRYABLE_ERRORS.has(run.error ?? ''))
}

export function summarizeRun(run: WorkflowRun): RunSummary {
  const stepIndex = run.template.steps.findIndex(step => step.id === run.stepId)
  const step = stepIndex >= 0 ? run.template.steps[stepIndex] : undefined
  const completedSteps = new Set(
    run.turns.filter(turn => turn.finishedAt !== undefined && turn.report !== undefined).map(turn => turn.stepId),
  ).size
  const lastTurn = run.turns.at(-1)
  return {
    id: run.id,
    revision: run.revision,
    status: run.status,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    executionMode: run.executionMode,
    templateId: run.template.id,
    templateName: run.template.name,
    task: run.task,
    cwd: run.cwd,
    stepId: run.stepId,
    stepTitle: step?.title ?? run.stepId,
    stepIndex,
    totalSteps: run.template.steps.length,
    completedSteps,
    activeStepStartedAt: run.status === 'running' ? lastTurn?.startedAt : undefined,
    sessionId: run.sessionId,
    origin: run.origin,
    summaryTitle: run.summaryTitle,
    needsAttention: ATTENTION_STATUSES.has(run.status) || run.status === 'failed',
  }
}

export function toClientError(cause: unknown): WorkflowClientError {
  return {
    code: cause instanceof Error ? cause.message : 'unknown',
    detail: cause instanceof Error && typeof cause.cause === 'string' ? cause.cause : undefined,
  }
}

interface SessionOverlayEntry {
  readonly data: SessionStatusResponse
  readonly seq: number
}

function shouldReplace(
  existing: { readonly revision?: number; readonly updatedAt: number },
  incoming: { readonly revision?: number; readonly updatedAt: number },
  incomingNewerSource: boolean,
): boolean {
  if (existing.revision !== undefined && incoming.revision !== undefined) {
    if (incoming.revision > existing.revision) return true
    if (incoming.revision < existing.revision) return false
  }
  if (incoming.updatedAt > existing.updatedAt) return true
  if (incoming.updatedAt < existing.updatedAt) return false
  return incomingNewerSource
}

function isDetailBehindSummary(
  detail: Pick<WorkflowRun, 'revision' | 'status' | 'stepId' | 'updatedAt'> | undefined,
  summary: Pick<RunSummary, 'revision' | 'status' | 'stepId' | 'updatedAt'> | undefined,
): boolean {
  if (!detail || !summary) return false
  if (summary.revision !== undefined) {
    if (summary.revision > detail.revision) return true
    if (summary.revision < detail.revision) return false
  }
  return summary.updatedAt > detail.updatedAt
    || summary.status !== detail.status
    || summary.stepId !== detail.stepId
}

function staleRefetchSignature(
  summary: Pick<RunSummary, 'revision' | 'status' | 'stepId' | 'updatedAt'>,
  detail: Pick<WorkflowRun, 'revision' | 'status' | 'stepId' | 'updatedAt'>,
): string {
  return `${summary.revision ?? ''}:${summary.updatedAt}:${summary.status}:${summary.stepId}|${detail.revision}:${detail.updatedAt}:${detail.status}:${detail.stepId}`
}

function indexState(
  state: WorkflowStatePayload | null,
  stateSeq: number,
  sessionOverlays: ReadonlyMap<string, SessionOverlayEntry>,
): Pick<
  WorkflowClientSnapshot,
  'runsBySession' | 'suggestionsBySession' | 'activeCount' | 'attentionCount'
> & { readonly runningCount: number } {
  const allRunsById = new Map<string, { readonly run: RunSummary; readonly seq: number }>()
  const runsBySessionMap = new Map<string, Map<string, { readonly run: RunSummary; readonly seq: number }>>()
  const suggestionsBySessionMap = new Map<string, Map<string, { readonly suggestion: WorkflowSuggestion; readonly seq: number }>>()

  const addRun = (run: RunSummary, seq: number, sessionId?: string) => {
    const prevGlobal = allRunsById.get(run.id)
    if (!prevGlobal || shouldReplace(prevGlobal.run, run, seq >= prevGlobal.seq)) {
      allRunsById.set(run.id, { run, seq })
    }
    const targetSession = sessionId ?? run.sessionId
    if (!targetSession) return
    let bucket = runsBySessionMap.get(targetSession)
    if (!bucket) {
      bucket = new Map()
      runsBySessionMap.set(targetSession, bucket)
    }
    const existing = bucket.get(run.id)
    if (!existing || shouldReplace(existing.run, run, seq >= existing.seq)) {
      bucket.set(run.id, { run, seq })
    }
  }

  const addSuggestion = (suggestion: WorkflowSuggestion, seq: number, sessionId?: string) => {
    const targetSession = sessionId ?? suggestion.sessionId
    let bucket = suggestionsBySessionMap.get(targetSession)
    if (!bucket) {
      bucket = new Map()
      suggestionsBySessionMap.set(targetSession, bucket)
    }
    const existing = bucket.get(suggestion.id)
    if (!existing || shouldReplace(existing.suggestion, suggestion, seq >= existing.seq)) {
      bucket.set(suggestion.id, { suggestion, seq })
    }
  }

  if (state) {
    for (const run of state.runs) addRun(run, stateSeq)
    for (const suggestion of state.suggestions) addSuggestion(suggestion, stateSeq)
  }

  for (const [sessionId, entry] of sessionOverlays) {
    for (const run of entry.data.runs) addRun(run, entry.seq, sessionId)
    for (const suggestion of entry.data.suggestions) addSuggestion(suggestion, entry.seq, sessionId)
  }

  let activeCount = 0
  let attentionCount = 0
  let runningCount = 0
  for (const { run } of allRunsById.values()) {
    if (ACTIVE_STATUSES.has(run.status)) activeCount += 1
    if (ATTENTION_STATUSES.has(run.status)) attentionCount += 1
    if (run.status === 'running') runningCount += 1
  }

  const runsBySession: Record<string, readonly RunSummary[]> = {}
  for (const [sessionId, bucket] of runsBySessionMap) {
    runsBySession[sessionId] = [...bucket.values()]
      .map(entry => entry.run)
      .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.createdAt - a.createdAt))
  }

  const suggestionsBySession: Record<string, readonly WorkflowSuggestion[]> = {}
  for (const [sessionId, bucket] of suggestionsBySessionMap) {
    suggestionsBySession[sessionId] = [...bucket.values()]
      .map(entry => entry.suggestion)
      .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.createdAt - a.createdAt))
  }

  return {
    runsBySession,
    suggestionsBySession,
    activeCount,
    attentionCount,
    runningCount,
  }
}

function parseWorkflowEvent(raw: string): WorkflowEvent | undefined {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const record = parsed as { kind?: unknown; runId?: unknown; suggestionId?: unknown; sessionId?: unknown }
    if (record.kind === 'state') return { kind: 'state' }
    if (record.kind === 'run' && typeof record.runId === 'string' && record.runId.length > 0) {
      return {
        kind: 'run',
        runId: record.runId,
        ...(typeof record.sessionId === 'string' && record.sessionId.length > 0 ? { sessionId: record.sessionId } : {}),
      }
    }
    if (
      record.kind === 'suggestion'
      && typeof record.suggestionId === 'string'
      && record.suggestionId.length > 0
      && typeof record.sessionId === 'string'
      && record.sessionId.length > 0
    ) {
      return { kind: 'suggestion', suggestionId: record.suggestionId, sessionId: record.sessionId }
    }
  } catch {
    // Malformed SSE frames are ignored so the stream stays alive.
  }
  return undefined
}

function defaultEventSource(url: string): EventSourceLike | null {
  const ctor = (globalThis as {
    EventSource?: new (sourceUrl: string, init?: { withCredentials?: boolean }) => EventSourceLike
  }).EventSource
  if (typeof ctor !== 'function') return null
  return new ctor(url, { withCredentials: true })
}

export class WorkflowClientStore {
  private readonly client: WorkflowApiClient
  private readonly createEventSource: (url: string) => EventSourceLike | null
  private readonly pollIntervalMs: number
  private readonly reconnectDelaysMs: readonly number[]
  private snapshot: WorkflowClientSnapshot = INITIAL_SNAPSHOT
  private readonly listeners = new Set<() => void>()
  private readonly runWatchers = new Map<string, number>()
  private readonly runControllers = new Map<string, AbortController>()
  private readonly runGenerations = new Map<string, number>()
  private readonly pendingRunRefetch = new Set<string>()
  private readonly lastStaleRefetchSignature = new Map<string, string>()
  private readonly inlineSuggestions = new Map<string, number>()
  private readonly inlineRuns = new Map<string, number>()
  private readonly sessionWatchers = new Map<string, number>()
  private readonly sessionControllers = new Map<string, AbortController>()
  private readonly sessionGenerations = new Map<string, number>()
  private readonly sessionOverlays = new Map<string, SessionOverlayEntry>()
  private stateController: AbortController | null = null
  private stateGeneration = 0
  private mergeSeq = 0
  private stateSeq = 0
  private runningCount = 0
  private eventSource: EventSourceLike | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private reconnectAttempt = 0
  private needsStreamResync = false
  private hasOpenedStream = false
  private disposed = false

  constructor(options: WorkflowClientStoreOptions = {}) {
    this.client = options.client ?? api
    this.createEventSource = options.createEventSource ?? defaultEventSource
    this.pollIntervalMs = options.pollIntervalMs ?? FALLBACK_POLL_MS
    this.reconnectDelaysMs = options.reconnectDelaysMs ?? RECONNECT_DELAYS_MS
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => {}
    this.listeners.add(listener)
    if (this.listeners.size === 1) {
      this.openStream()
      if (this.snapshot.status === 'idle') void this.ensureLoaded()
      this.syncFallbackPoll()
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) {
        this.closeStream()
        this.stopFallbackPoll()
      }
    }
  }

  readonly getSnapshot = (): WorkflowClientSnapshot => this.snapshot

  private emit(patch: Partial<WorkflowClientSnapshot>, reindex = false): void {
    if (this.disposed) return
    const nextState = 'state' in patch ? (patch.state ?? null) : this.snapshot.state
    const shouldReindex = reindex || 'state' in patch
    if ('state' in patch && patch.state !== undefined) this.stateSeq = ++this.mergeSeq
    if (shouldReindex) {
      const { runningCount, ...derived } = indexState(nextState, this.stateSeq, this.sessionOverlays)
      this.runningCount = runningCount
      this.snapshot = {
        ...this.snapshot,
        ...patch,
        ...derived,
      }
    } else {
      this.snapshot = {
        ...this.snapshot,
        ...patch,
      }
    }
    this.syncFallbackPoll()
    for (const listener of this.listeners) listener()
  }

  private hasRunningWork(): boolean {
    if (this.snapshot.startingDraft !== null) return true
    if (this.runningCount > 0) return true
    for (const runId of this.runWatchers.keys()) {
      const cached = this.snapshot.runsById[runId]
      if (cached?.status === 'running') {
        const summary = cached.sessionId
          ? this.snapshot.runsBySession[cached.sessionId]?.find(item => item.id === runId)
          : this.snapshot.state?.runs.find(item => item.id === runId)
        if (!summary || summary.status === 'running') return true
      }
    }
    return false
  }

  private latestKnownSummary(runId: string): RunSummary | undefined {
    let best: RunSummary | undefined
    let bestSeq = -1
    const consider = (candidate: RunSummary | undefined, seq: number) => {
      if (!candidate) return
      if (!best || shouldReplace(best, candidate, seq >= bestSeq)) {
        best = candidate
        bestSeq = seq
      }
    }
    consider(this.snapshot.state?.runs.find(item => item.id === runId), this.stateSeq)
    for (const entry of this.sessionOverlays.values()) {
      consider(entry.data.runs.find(item => item.id === runId), entry.seq)
    }
    return best
  }

  private revalidateStaleRuns(summaries: readonly RunSummary[]): void {
    if (this.disposed) return
    for (const summary of summaries) {
      const isObserved = this.runWatchers.has(summary.id) || this.snapshot.focusedRunId === summary.id
      if (!isObserved) continue
      const cached = this.snapshot.runsById[summary.id]
      if (!cached || !isDetailBehindSummary(cached, summary)) {
        this.pendingRunRefetch.delete(summary.id)
        this.lastStaleRefetchSignature.delete(summary.id)
        continue
      }
      if (this.runControllers.has(summary.id)) {
        // Coalesce into a single follow-up fetch when the in-flight request settles.
        this.pendingRunRefetch.add(summary.id)
        continue
      }
      const signature = staleRefetchSignature(summary, cached)
      if (this.lastStaleRefetchSignature.get(summary.id) === signature) continue
      this.lastStaleRefetchSignature.set(summary.id, signature)
      void this.fetchRun(summary.id)
    }
  }

  private maybeScheduleFollowUpRunFetch(runId: string): void {
    if (this.disposed) return
    this.pendingRunRefetch.delete(runId)
    const isObserved = this.runWatchers.has(runId) || this.snapshot.focusedRunId === runId
    if (!isObserved || this.runControllers.has(runId)) return
    const summary = this.latestKnownSummary(runId)
    const detail = this.snapshot.runsById[runId]
    if (!summary || !detail || !isDetailBehindSummary(detail, summary)) {
      this.lastStaleRefetchSignature.delete(runId)
      return
    }
    const signature = staleRefetchSignature(summary, detail)
    if (this.lastStaleRefetchSignature.get(runId) === signature) return
    this.lastStaleRefetchSignature.set(runId, signature)
    void this.fetchRun(runId)
  }

  private resyncAll(): void {
    if (this.disposed) return
    void this.refreshState()
    for (const sessionId of this.sessionWatchers.keys()) {
      void this.fetchSessionStatus(sessionId)
    }
    const runsToFetch = new Set<string>(this.runWatchers.keys())
    if (this.snapshot.focusedRunId) runsToFetch.add(this.snapshot.focusedRunId)
    for (const runId of runsToFetch) {
      void this.fetchRun(runId)
    }
  }

  private syncFallbackPoll(): void {
    if (this.disposed || this.listeners.size === 0 || !this.hasRunningWork()) {
      this.stopFallbackPoll()
      return
    }
    if (this.pollTimer !== null) return
    this.pollTimer = setInterval(() => {
      if (this.disposed || this.listeners.size === 0) {
        this.stopFallbackPoll()
        return
      }
      void this.refreshState()
      for (const sessionId of this.sessionWatchers.keys()) {
        if (this.snapshot.runsBySession[sessionId]?.some(item => item.status === 'running')) {
          void this.fetchSessionStatus(sessionId)
        }
      }
      const watched = new Set<string>(this.runWatchers.keys())
      if (this.snapshot.focusedRunId) watched.add(this.snapshot.focusedRunId)
      for (const runId of watched) {
        const cached = this.snapshot.runsById[runId]
        const summary = this.snapshot.state?.runs.find(item => item.id === runId)
        if (cached?.status === 'running' || summary?.status === 'running') {
          void this.fetchRun(runId)
        }
      }
    }, this.pollIntervalMs)
  }

  private stopFallbackPoll(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
  }

  private handleEvent = (raw: string): void => {
    this.reconnectAttempt = 0
    const parsed = parseWorkflowEvent(raw)
    if (!parsed) return
    if (parsed.kind === 'state') {
      void this.refreshState()
      for (const sessionId of this.sessionWatchers.keys()) {
        void this.fetchSessionStatus(sessionId)
      }
      return
    }
    if (parsed.kind === 'suggestion') {
      void this.refreshState()
      if (this.sessionWatchers.has(parsed.sessionId)) {
        void this.fetchSessionStatus(parsed.sessionId)
      }
      return
    }
    if (parsed.kind === 'run') {
      void this.refreshState()
      if (parsed.sessionId && this.sessionWatchers.has(parsed.sessionId)) {
        void this.fetchSessionStatus(parsed.sessionId)
      }
      const shouldFetch = this.runWatchers.has(parsed.runId)
        || this.snapshot.focusedRunId === parsed.runId
        || Object.hasOwn(this.snapshot.runsById, parsed.runId)
      if (shouldFetch) void this.fetchRun(parsed.runId)
    }
  }

  private openStream(): void {
    if (this.disposed || this.eventSource !== null) return
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    const source = this.createEventSource(WORKFLOW_EVENTS_URL)
    if (!source) return
    this.eventSource = source
    const onWorkflowEvent = (event: MessageEventLike) => {
      this.handleEvent(event.data)
    }
    source.onopen = () => {
      if (this.eventSource !== source || this.disposed) return
      const shouldResync = this.needsStreamResync || this.hasOpenedStream
      this.hasOpenedStream = true
      this.needsStreamResync = false
      this.reconnectAttempt = 0
      if (shouldResync) this.resyncAll()
    }
    source.addEventListener('workflow', onWorkflowEvent)
    source.onmessage = onWorkflowEvent
    source.onerror = () => {
      if (this.eventSource !== source) return
      source.close()
      this.eventSource = null
      this.needsStreamResync = true
      if (this.disposed || this.listeners.size === 0) return
      const delay = this.reconnectDelaysMs[Math.min(this.reconnectAttempt, this.reconnectDelaysMs.length - 1)] ?? 1_000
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
      if (this.hasOpenedStream) this.needsStreamResync = true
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
    if (this.snapshot.state === null) this.emit({ status: 'loading', error: null })
    try {
      const payload = await this.client.state(controller.signal)
      if (this.disposed || controller.signal.aborted || generation !== this.stateGeneration) return
      this.emit({ status: 'ready', error: null, state: payload })
      this.revalidateStaleRuns(payload.runs)
    } catch (cause) {
      if (this.disposed || controller.signal.aborted || generation !== this.stateGeneration) return
      this.emit({
        status: this.snapshot.state === null ? 'error' : 'ready',
        error: toClientError(cause),
      })
    } finally {
      if (this.stateController === controller) this.stateController = null
    }
  }

  async fetchSessionStatus(sessionId: string): Promise<SessionStatusResponse | undefined> {
    if (this.disposed || !sessionId) return undefined
    this.sessionControllers.get(sessionId)?.abort()
    const controller = new AbortController()
    this.sessionControllers.set(sessionId, controller)
    const generation = (this.sessionGenerations.get(sessionId) ?? 0) + 1
    this.sessionGenerations.set(sessionId, generation)
    try {
      const next = await this.client.sessionStatus(sessionId, undefined, controller.signal)
      if (
        this.disposed
        || controller.signal.aborted
        || this.sessionGenerations.get(sessionId) !== generation
        || !this.sessionWatchers.has(sessionId)
      ) {
        return undefined
      }
      this.sessionOverlays.set(sessionId, { data: next, seq: ++this.mergeSeq })
      this.emit({}, true)
      this.revalidateStaleRuns(next.runs)
      return next
    } catch {
      return undefined
    } finally {
      if (this.sessionControllers.get(sessionId) === controller) this.sessionControllers.delete(sessionId)
    }
  }

  watchSession(sessionId: string): () => void {
    if (this.disposed || !sessionId) return () => {}
    const count = this.sessionWatchers.get(sessionId) ?? 0
    this.sessionWatchers.set(sessionId, count + 1)
    if (count === 0) {
      void this.ensureLoaded()
      void this.fetchSessionStatus(sessionId)
    }
    this.syncFallbackPoll()
    let active = true
    return () => {
      if (!active) return
      active = false
      const current = this.sessionWatchers.get(sessionId)
      if (current === undefined) return
      if (current <= 1) {
        this.sessionWatchers.delete(sessionId)
        this.sessionControllers.get(sessionId)?.abort()
        this.sessionControllers.delete(sessionId)
        if (this.sessionOverlays.delete(sessionId)) {
          this.emit({}, true)
        } else {
          this.syncFallbackPoll()
        }
      } else {
        this.sessionWatchers.set(sessionId, current - 1)
        this.syncFallbackPoll()
      }
    }
  }

  async fetchRun(runId: string): Promise<WorkflowRun | undefined> {
    if (this.disposed || !runId) return undefined
    this.runControllers.get(runId)?.abort()
    const controller = new AbortController()
    this.runControllers.set(runId, controller)
    const generation = (this.runGenerations.get(runId) ?? 0) + 1
    this.runGenerations.set(runId, generation)
    let fetched: WorkflowRun | undefined
    try {
      const next = await this.client.run(runId, controller.signal)
      if (this.disposed || controller.signal.aborted || this.runGenerations.get(runId) !== generation) return undefined
      fetched = next
      this.upsertRun(next)
    } catch {
      return undefined
    } finally {
      if (this.runControllers.get(runId) === controller) this.runControllers.delete(runId)
    }
    if (fetched !== undefined) {
      this.maybeScheduleFollowUpRunFetch(runId)
    }
    return fetched
  }

  watchRun(runId: string): () => void {
    if (this.disposed || !runId) return () => {}
    const count = this.runWatchers.get(runId) ?? 0
    this.runWatchers.set(runId, count + 1)
    if (count === 0) {
      this.lastStaleRefetchSignature.delete(runId)
      void this.fetchRun(runId)
    }
    this.syncFallbackPoll()
    let active = true
    return () => {
      if (!active) return
      active = false
      const current = this.runWatchers.get(runId)
      if (current === undefined) return
      if (current <= 1) {
        this.runWatchers.delete(runId)
        this.runControllers.get(runId)?.abort()
        this.runControllers.delete(runId)
        this.pendingRunRefetch.delete(runId)
        this.lastStaleRefetchSignature.delete(runId)
      } else {
        this.runWatchers.set(runId, current - 1)
      }
      this.syncFallbackPoll()
    }
  }

  /**
   * Track inline suggestion cards currently mounted inside the transcript (`commandview` / `turnTail`).
   * While a pending suggestion is NOT mounted inline (for example in a blank Hero session),
   * `WorkflowSessionDock` safely renders a fallback card; once mounted inline, the dock yields
   * automatically so the card is never duplicated.
   */
  registerInlineSuggestion(suggestionId: string): () => void {
    if (this.disposed || !suggestionId) return () => {}
    const count = this.inlineSuggestions.get(suggestionId) ?? 0
    this.inlineSuggestions.set(suggestionId, count + 1)
    if (count === 0) {
      this.emit({ mountedSuggestionIds: new Set(this.inlineSuggestions.keys()) })
    }
    let active = true
    return () => {
      if (!active) return
      active = false
      const current = this.inlineSuggestions.get(suggestionId)
      if (current === undefined) return
      if (current <= 1) {
        this.inlineSuggestions.delete(suggestionId)
        this.emit({
          mountedSuggestionIds: this.inlineSuggestions.size === 0
            ? EMPTY_MOUNTED_IDS
            : new Set(this.inlineSuggestions.keys()),
        })
      } else {
        this.inlineSuggestions.set(suggestionId, current - 1)
      }
    }
  }

  /**
   * Track inline run cards currently mounted inside the transcript (`commandview` / `turnTail`).
   * While a session's latest/active run has no inline card mounted (for example in a blank Hero
   * session where `turn/start` has not occurred), `WorkflowSessionDock` renders the full run card
   * (active or terminal) and yields automatically once an inline card mounts for that run.
   */
  registerInlineRun(runId: string): () => void {
    if (this.disposed || !runId) return () => {}
    const count = this.inlineRuns.get(runId) ?? 0
    this.inlineRuns.set(runId, count + 1)
    if (count === 0) {
      this.emit({ mountedRunIds: new Set(this.inlineRuns.keys()) })
    }
    let active = true
    return () => {
      if (!active) return
      active = false
      const current = this.inlineRuns.get(runId)
      if (current === undefined) return
      if (current <= 1) {
        this.inlineRuns.delete(runId)
        this.emit({
          mountedRunIds: this.inlineRuns.size === 0
            ? EMPTY_MOUNTED_IDS
            : new Set(this.inlineRuns.keys()),
        })
      } else {
        this.inlineRuns.set(runId, current - 1)
      }
    }
  }

  upsertRun(run: WorkflowRun): void {
    if (this.disposed) return
    const existing = this.snapshot.runsById[run.id]
    if (existing && existing.revision > run.revision) return
    const knownSummary = this.latestKnownSummary(run.id)
    const detailBehindSummary = knownSummary !== undefined && isDetailBehindSummary(run, knownSummary)
    if (detailBehindSummary) {
      // Never roll back a fresher known summary with a delayed older detail snapshot.
      if (!existing || run.revision > existing.revision) {
        this.emit({ runsById: { ...this.snapshot.runsById, [run.id]: run } })
      }
      return
    }
    this.lastStaleRefetchSignature.delete(run.id)
    const runsById = { ...this.snapshot.runsById, [run.id]: run }
    const summary = summarizeRun(run)
    if (run.sessionId) {
      const overlay = this.sessionOverlays.get(run.sessionId)
      if (overlay) {
        const existingOverlaySummary = overlay.data.runs.find(item => item.id === run.id)
        if (!existingOverlaySummary || shouldReplace(existingOverlaySummary, summary, true)) {
          this.sessionOverlays.set(run.sessionId, {
            data: {
              ...overlay.data,
              runs: [summary, ...overlay.data.runs.filter(item => item.id !== run.id)],
            },
            seq: ++this.mergeSeq,
          })
        }
      }
    }
    const existingGlobalSummary = this.snapshot.state?.runs.find(item => item.id === run.id)
    const nextState = this.snapshot.state && (!existingGlobalSummary || shouldReplace(existingGlobalSummary, summary, true))
      ? {
        ...this.snapshot.state,
        runs: [summary, ...this.snapshot.state.runs.filter(item => item.id !== run.id)].slice(0, 100),
      }
      : null
    this.emit(
      {
        runsById,
        ...(nextState ? { state: nextState } : {}),
      },
      true,
    )
  }

  private upsertSuggestion(suggestion: WorkflowSuggestion): void {
    if (this.disposed) return
    const overlay = this.sessionOverlays.get(suggestion.sessionId)
    if (overlay) {
      this.sessionOverlays.set(suggestion.sessionId, {
        data: {
          ...overlay.data,
          suggestions: [suggestion, ...overlay.data.suggestions.filter(item => item.id !== suggestion.id)],
        },
        seq: ++this.mergeSeq,
      })
    }
    const nextState = this.snapshot.state
      ? {
        ...this.snapshot.state,
        suggestions: [
          suggestion,
          ...this.snapshot.state.suggestions.filter(item => item.id !== suggestion.id),
        ].slice(0, 200),
      }
      : null
    this.emit(nextState ? { state: nextState } : {}, true)
  }

  upsertTemplate(template: WorkflowTemplate): void {
    if (this.disposed || !this.snapshot.state) return
    this.emit({
      state: {
        ...this.snapshot.state,
        templates: [...this.snapshot.state.templates.filter(item => item.id !== template.id), template],
      },
    })
  }

  removeTemplate(id: string): void {
    if (this.disposed || !this.snapshot.state) return
    this.emit({
      state: {
        ...this.snapshot.state,
        templates: this.snapshot.state.templates.filter(item => item.id !== id),
      },
    })
  }

  setActiveTab(tab: WorkflowTab): void {
    if (this.snapshot.activeTab === tab) return
    this.emit({ activeTab: tab })
  }

  focusRun(runId: string | null): void {
    if (this.snapshot.startingDraft !== null) return
    this.emit({
      activeTab: 'runs',
      focusedRunId: runId,
    })
    if (runId) void this.fetchRun(runId)
  }

  async startRunOptimistic(template: WorkflowTemplate, input: StartRunInput): Promise<WorkflowRun> {
    if (this.disposed) throw new Error('workflow_unavailable')
    if (this.snapshot.startingDraft !== null) throw new Error('start_in_progress')
    const draft: StartingDraft = {
      template,
      task: input.task,
      cwd: input.cwd,
      mode: input.executionMode ?? 'simulated',
      startedAt: Date.now(),
    }
    this.emit({
      activeTab: 'runs',
      startingDraft: draft,
      error: null,
    })
    try {
      const created = await this.client.start(input)
      if (this.disposed) return created
      const runsById = { ...this.snapshot.runsById, [created.id]: created }
      const summary = summarizeRun(created)
      if (created.sessionId) {
        const overlay = this.sessionOverlays.get(created.sessionId)
        if (overlay) {
          this.sessionOverlays.set(created.sessionId, {
            data: {
              ...overlay.data,
              runs: [summary, ...overlay.data.runs.filter(item => item.id !== created.id)],
            },
            seq: ++this.mergeSeq,
          })
        }
      }
      const nextState = this.snapshot.state
        ? {
          ...this.snapshot.state,
          runs: [summary, ...this.snapshot.state.runs.filter(item => item.id !== created.id)].slice(0, 100),
        }
        : null
      this.emit(
        {
          activeTab: 'runs',
          focusedRunId: created.id,
          startingDraft: null,
          runsById,
          ...(nextState ? { state: nextState } : {}),
        },
        true,
      )
      return created
    } catch (cause) {
      if (!this.disposed) this.emit({ startingDraft: null })
      throw cause
    }
  }

  async startSuggestion(id: string, executionMode?: ExecutionMode): Promise<StartSuggestionResponse> {
    const result = await this.client.startSuggestion(id, executionMode)
    if (!this.disposed) {
      this.upsertSuggestion(result.suggestion)
      this.upsertRun(result.run)
    }
    return result
  }

  async dismissSuggestion(id: string): Promise<WorkflowSuggestion> {
    const dismissed = await this.client.dismissSuggestion(id)
    if (!this.disposed) this.upsertSuggestion(dismissed)
    return dismissed
  }

  async performRunAction(
    run: WorkflowRun,
    method: 'pick' | 'review' | 'input' | 'cancel' | 'retry',
    data?: object,
  ): Promise<WorkflowRun> {
    try {
      const next = await this.client.action(method, run, undefined, data)
      if (!this.disposed) this.upsertRun(next)
      return next
    } catch (cause) {
      if (!this.disposed && cause instanceof Error && cause.message === 'stale_run_revision') {
        await this.fetchRun(run.id)
      }
      throw cause
    }
  }

  async saveTemplate(template: WorkflowTemplate): Promise<WorkflowTemplate> {
    const saved = await this.client.saveTemplate({ ...template, builtin: false })
    if (!this.disposed) this.upsertTemplate(saved)
    return saved
  }

  async importTemplate(document: string): Promise<WorkflowTemplate> {
    const saved = await this.client.importFlow(document)
    if (!this.disposed) this.upsertTemplate(saved)
    return saved
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.client.deleteTemplate(id)
    if (!this.disposed) this.removeTemplate(id)
  }

  exportTemplate(id: string): Promise<{ document: string }> {
    return this.client.exportFlow(id)
  }

  dispose(): void {
    this.disposed = true
    this.closeStream()
    this.stopFallbackPoll()
    this.stateController?.abort()
    this.stateController = null
    for (const controller of this.runControllers.values()) controller.abort()
    this.runControllers.clear()
    for (const controller of this.sessionControllers.values()) controller.abort()
    this.sessionControllers.clear()
    this.runWatchers.clear()
    this.sessionWatchers.clear()
    this.sessionOverlays.clear()
    this.pendingRunRefetch.clear()
    this.lastStaleRefetchSignature.clear()
    this.inlineSuggestions.clear()
    this.inlineRuns.clear()
    this.listeners.clear()
  }
}
