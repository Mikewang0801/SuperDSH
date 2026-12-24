import type {
  ExecutionMode,
  RunSummary,
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowSuggestion,
  WorkflowTemplate,
} from '../types.ts'
import { formatElapsed } from './locales.ts'
import type { Translate } from './locales.ts'
import { isActiveRunStatus, isAttentionRunStatus } from './store.ts'
import type { WorkflowClientSnapshot } from './store.ts'

export type SidebarTone = 'running' | 'warn' | 'done' | 'error' | 'idle'

export interface SidebarRowView {
  readonly kind: 'run' | 'suggestion'
  readonly tone: SidebarTone
  readonly badgeText: string
  readonly templateName: string
  readonly stepLine: string
  readonly statusLine: string
  readonly run?: RunSummary
  readonly suggestion?: WorkflowSuggestion
}

export interface NavBadgeState {
  readonly visible: boolean
  readonly count: number
  readonly label: string
  readonly tone: 'warn' | 'running'
}

export interface TurnTailSelection {
  readonly suggestions: readonly WorkflowSuggestion[]
  readonly runs: readonly RunSummary[]
}

export interface DockFallbackRun {
  readonly run: RunSummary
  readonly suggestion?: WorkflowSuggestion
}

export interface DockSelection {
  readonly activeRun?: RunSummary
  readonly fallbackRun?: DockFallbackRun
  readonly unanchoredSuggestion?: WorkflowSuggestion
}

export function getNavBadgeState(
  snapshot: Pick<WorkflowClientSnapshot, 'activeCount' | 'attentionCount'>,
): NavBadgeState {
  if (snapshot.activeCount <= 0) {
    return { visible: false, count: 0, label: '', tone: 'running' }
  }
  return {
    visible: true,
    count: snapshot.activeCount,
    label: snapshot.activeCount > 99 ? '99+' : String(snapshot.activeCount),
    tone: snapshot.attentionCount > 0 ? 'warn' : 'running',
  }
}

export function getSidebarRowView(
  snapshot: Pick<WorkflowClientSnapshot, 'runsBySession' | 'suggestionsBySession'>,
  sessionId: string,
  t: Translate,
  nowMs: number,
): SidebarRowView | null {
  const runs = snapshot.runsBySession[sessionId]
  const latestRun = runs?.[0]
  if (latestRun) {
    const stepNo = Math.min(Math.max(latestRun.stepIndex + 1, 1), Math.max(latestRun.totalSteps, 1))
    const stepFrac = `${stepNo}/${Math.max(latestRun.totalSteps, 1)}`
    const elapsedMs = latestRun.status === 'running'
      ? Math.max(0, nowMs - (latestRun.activeStepStartedAt ?? latestRun.updatedAt))
      : Math.max(0, latestRun.updatedAt - latestRun.createdAt)
    const elapsedText = formatElapsed(elapsedMs)
    let tone: SidebarTone = 'idle'
    let badgeText = stepFrac
    switch (latestRun.status) {
      case 'running':
        tone = 'running'
        badgeText = stepFrac
        break
      case 'waiting_review':
        tone = 'warn'
        badgeText = t('sidebarBadgeReview')
        break
      case 'waiting_pick':
        tone = 'warn'
        badgeText = t('sidebarBadgePick')
        break
      case 'waiting_input':
        tone = 'warn'
        badgeText = t('sidebarBadgeInput')
        break
      case 'completed':
        tone = 'done'
        badgeText = t('sidebarBadgeDone')
        break
      case 'failed':
      case 'interrupted':
        tone = 'error'
        badgeText = t('sidebarBadgeFail')
        break
      case 'cancelled':
        tone = 'idle'
        badgeText = t('sidebarBadgeCancelled')
        break
    }
    const paddedStep = `${String(stepNo).padStart(2, '0')}/${String(Math.max(latestRun.totalSteps, 1)).padStart(2, '0')}`
    return {
      kind: 'run',
      tone,
      badgeText,
      templateName: latestRun.templateName,
      stepLine: `${paddedStep} · ${latestRun.stepTitle}`,
      statusLine: `${t(latestRun.status)} · ${elapsedText}`,
      run: latestRun,
    }
  }

  const pendingSuggestion = snapshot.suggestionsBySession[sessionId]?.find(item => item.status === 'pending')
  if (pendingSuggestion) {
    return {
      kind: 'suggestion',
      tone: 'warn',
      badgeText: t('sidebarBadgeReady'),
      templateName: pendingSuggestion.templateName,
      stepLine: `${pendingSuggestion.stepsPreview.length} ${t('stepsCount')}`,
      statusLine: t('suggestionTag'),
      suggestion: pendingSuggestion,
    }
  }

  return null
}

/**
 * Select the suggestion created by a specific `/workflow` command invocation.
 */
export function selectCommandSuggestion(
  snapshot: Pick<WorkflowClientSnapshot, 'suggestionsBySession'>,
  sessionId: string,
  commandId: string,
): WorkflowSuggestion | undefined {
  return snapshot.suggestionsBySession[sessionId]?.find(item => item.commandId === commandId)
}

/**
 * Select workflow cards anchored to a specific conversation turn without duplicating
 * slash-command suggestions (owned by `conversation.chat.commandview`).
 */
export function selectTurnTailItems(
  snapshot: Pick<WorkflowClientSnapshot, 'runsBySession' | 'suggestionsBySession'>,
  sessionId: string,
  turnNumber: number,
): TurnTailSelection {
  const sessionSuggestions = snapshot.suggestionsBySession[sessionId] ?? []
  const suggestions = sessionSuggestions
    .filter(item => item.commandId === undefined && item.turn === turnNumber)
    .sort((a, b) => a.createdAt - b.createdAt)

  const linkedAnchoredRunIds = new Set(
    sessionSuggestions
      .filter(item => item.turn !== undefined || item.commandId !== undefined)
      .map(item => item.runId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )

  const runs = turnNumber === 1
    ? (snapshot.runsBySession[sessionId] ?? []).filter(
      run => !linkedAnchoredRunIds.has(run.id) && (run.origin === 'workspace_panel' || run.origin === 'chat'),
    )
    : []

  return { suggestions, runs }
}

/**
 * Select dock content above the composer:
 * - `activeRun`: compact sticky status bar for an active run that IS already mounted inline
 *   in the transcript (`commandview` / `turnTail`).
 * - `fallbackRun`: full run card (active OR terminal) when the session's active/latest run has
 *   NO inline card mounted (e.g. blank Hero sessions where `turn/start` has not occurred). Keeps
 *   its originating suggestion binding so the card transitions seamlessly from pending -> active ->
 *   terminal and yields as soon as an inline transcript card mounts for that suggestion or run.
 * - `unanchoredSuggestion`: pending suggestion fallback when no inline card is mounted for it.
 *   Selected independently of `activeRun` / `fallbackRun` so a second `/workflow run` while a
 *   run is already active remains immediately accessible in the dock.
 */
export function selectDockState(
  snapshot: Pick<WorkflowClientSnapshot, 'runsBySession' | 'suggestionsBySession'> & {
    readonly mountedSuggestionIds?: ReadonlySet<string>
    readonly mountedRunIds?: ReadonlySet<string>
  },
  sessionId: string,
): DockSelection {
  const sessionRuns = snapshot.runsBySession[sessionId] ?? []
  const sessionSuggestions = snapshot.suggestionsBySession[sessionId] ?? []
  const mountedSuggestions = snapshot.mountedSuggestionIds
  const mountedRuns = snapshot.mountedRunIds

  const findLinkedSuggestion = (runId: string): WorkflowSuggestion | undefined =>
    sessionSuggestions.find(item => item.runId === runId)

  const isSuggestionMounted = (item: WorkflowSuggestion): boolean => {
    if (mountedSuggestions !== undefined) return mountedSuggestions.has(item.id)
    return item.commandId !== undefined || item.turn !== undefined
  }

  const isRunMounted = (run: RunSummary): boolean => {
    if (mountedRuns === undefined && mountedSuggestions === undefined) return true
    if (mountedRuns?.has(run.id)) return true
    const linked = findLinkedSuggestion(run.id)
    if (linked && mountedSuggestions?.has(linked.id)) return true
    return false
  }

  const unanchoredSuggestion = sessionSuggestions.find(
    item => item.status === 'pending' && !isSuggestionMounted(item),
  )

  const activeCandidate = sessionRuns.find(run => isActiveRunStatus(run.status))
  let activeRun: RunSummary | undefined
  let fallbackRun: DockFallbackRun | undefined

  if (activeCandidate) {
    if (isRunMounted(activeCandidate)) {
      activeRun = activeCandidate
    } else {
      fallbackRun = {
        run: activeCandidate,
        suggestion: findLinkedSuggestion(activeCandidate.id),
      }
    }
  } else {
    const latestRun = sessionRuns[0]
    if (latestRun && !isRunMounted(latestRun)) {
      fallbackRun = {
        run: latestRun,
        suggestion: findLinkedSuggestion(latestRun.id),
      }
    }
  }

  return { activeRun, fallbackRun, unanchoredSuggestion }
}

export interface RunViewPresentation {
  readonly isStarting: boolean
  readonly template: WorkflowTemplate | undefined
  readonly displayedRun: WorkflowRun | undefined
  readonly canOperateOnRun: boolean
  readonly title: string
  readonly cwd: string
  readonly mode: ExecutionMode
  readonly status: WorkflowRunStatus | 'pending'
  readonly clockStartMs: number | undefined
  readonly clockEndMs: number | undefined
}

/**
 * Resolve what the Run view renders. While a new run is being created (`startingDraft !== null`),
 * any previously focused run is completely isolated from the canvas, inspector, and action buttons.
 */
export function resolveRunViewPresentation(
  snapshot: Pick<WorkflowClientSnapshot, 'startingDraft' | 'runsById'>,
  effectiveRunId: string | null,
): RunViewPresentation {
  const draft = snapshot.startingDraft
  if (draft !== null) {
    return {
      isStarting: true,
      template: draft.template,
      displayedRun: undefined,
      canOperateOnRun: false,
      title: draft.task,
      cwd: draft.cwd,
      mode: draft.mode,
      status: 'running',
      clockStartMs: draft.startedAt,
      clockEndMs: undefined,
    }
  }
  const run = effectiveRunId ? snapshot.runsById[effectiveRunId] : undefined
  return {
    isStarting: false,
    template: run?.template,
    displayedRun: run,
    canOperateOnRun: run !== undefined,
    title: run?.summaryTitle ?? run?.task ?? run?.template.name ?? '',
    cwd: run?.cwd ?? '',
    mode: run?.executionMode ?? 'simulated',
    status: run?.status ?? 'pending',
    clockStartMs: run?.createdAt,
    clockEndMs: run && run.status !== 'running' ? run.updatedAt : undefined,
  }
}

/**
 * Determine whether a cached `WorkflowRun` detail is older than a fresher `RunSummary`
 * returned by `GET /state` or `GET /session/status`. Prefers authoritative server `revision`
 * when present, falling back to `updatedAt` / `status` / `stepId`.
 */
export function isRunDetailStale(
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

export interface ChatRunCardState {
  readonly detailStale: boolean
  readonly status: WorkflowRunStatus
  readonly stepId: string | undefined
  readonly canRenderDecisionForm: boolean
  readonly canActOnRun: boolean
}

/**
 * Resolve effective display and interactivity state for an in-conversation run card.
 * While cached detail is behind a fresher summary, show the summary's status/step and
 * pause decision forms and mutating controls until fresh detail arrives.
 */
export function resolveChatRunCardState(
  liveRun: WorkflowRun | undefined,
  summary: RunSummary | undefined,
): ChatRunCardState {
  const detailStale = isRunDetailStale(liveRun, summary)
  const status: WorkflowRunStatus = detailStale
    ? summary!.status
    : (liveRun?.status ?? summary?.status ?? 'running')
  const stepId = detailStale ? summary!.stepId : (liveRun?.stepId ?? summary?.stepId)
  const canActOnRun = Boolean(liveRun && !detailStale)
  const canRenderDecisionForm = Boolean(liveRun && !detailStale && isAttentionRunStatus(liveRun.status))
  return { detailStale, status, stepId, canRenderDecisionForm, canActOnRun }
}
