import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ExecutionMode, RunSummary, WorkflowRun, WorkflowSuggestion } from '../types.ts'
import { errorLabel, formatElapsed } from './locales.ts'
import type { Translate } from './locales.ts'
import {
  resolveChatRunCardState,
  selectCommandSuggestion,
  selectDockState,
  selectTurnTailItems,
} from './selectors.ts'
import { StepDecisionForm } from './StepDecisionForm.tsx'
import { isActiveRunStatus, isAttentionRunStatus, isRetryableRun, toClientError } from './store.ts'
import type { WorkflowClientError, WorkflowClientSnapshot, WorkflowClientStore } from './store.ts'

export { selectCommandSuggestion, selectDockState, selectTurnTailItems } from './selectors.ts'
export type { DockFallbackRun, DockSelection, TurnTailSelection } from './selectors.ts'

export interface WorkflowChatInjected {
  readonly sessionId: string
  readonly store: WorkflowClientStore
  readonly openChildSession: (childSessionId: string, parentSessionId?: string) => boolean
  readonly focusRunInCanvas: (runId: string) => void
}

function WorkflowMiniGlyph() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">
      <rect x="5.5" y="1.5" width="5" height="3.8" rx="1" />
      <path d="M8 5.3v2.9m-4.5 2.8V8.2h9v2.8" />
      <rect x="1.5" y="11" width="4" height="3.5" rx="1" />
      <rect x="10.5" y="11" width="4" height="3.5" rx="1" />
    </svg>
  )
}

interface HorizontalCardProps {
  readonly suggestion?: WorkflowSuggestion
  readonly runSummary?: RunSummary
  readonly store: WorkflowClientStore
  readonly snapshot: WorkflowClientSnapshot
  readonly t: Translate
  readonly openChildSession: (childSessionId: string, parentSessionId?: string) => boolean
  readonly focusRunInCanvas: (runId: string) => void
  readonly onSuggestionStarted?: (runId: string) => void
}

export function WorkflowChatCard({
  suggestion,
  runSummary,
  store,
  snapshot,
  t,
  openChildSession,
  focusRunInCanvas,
  onSuggestionStarted,
}: HorizontalCardProps) {
  const boundRunId = suggestion?.runId ?? runSummary?.id
  const liveRun: WorkflowRun | undefined = boundRunId ? snapshot.runsById[boundRunId] : undefined
  const summary: RunSummary | undefined = runSummary
    ?? (boundRunId && suggestion
      ? snapshot.runsBySession[suggestion.sessionId]?.find(item => item.id === boundRunId)
      : undefined)
    ?? (boundRunId ? snapshot.state?.runs.find(item => item.id === boundRunId) : undefined)
  const nativeAvailable = snapshot.state?.nativeExecution.available ?? false

  const [selectedMode, setSelectedMode] = useState<ExecutionMode>(
    suggestion?.executionMode === 'provider' && nativeAvailable ? 'provider' : (suggestion?.executionMode ?? 'simulated'),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<WorkflowClientError | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const decisionBoxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!boundRunId) return
    return store.watchRun(boundRunId)
  }, [boundRunId, store])

  const cardState = resolveChatRunCardState(liveRun, summary)
  const effectiveStatus = boundRunId ? cardState.status : undefined
  useEffect(() => {
    if (effectiveStatus !== 'running') return
    setNowMs(Date.now())
    const timer = setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [effectiveStatus])

  const decisionKey = cardState.canRenderDecisionForm && liveRun
    ? `${liveRun.id}:${liveRun.stepId}:${liveRun.status}:${liveRun.revision}`
    : ''
  useEffect(() => {
    if (!decisionKey) return
    decisionBoxRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [decisionKey])

  const runAction = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (cause) {
      setError(toClientError(cause))
    } finally {
      setBusy(false)
    }
  }

  // Case 1: Evolved into a live or completed run
  if (boundRunId && (liveRun || summary)) {
    const steps = liveRun?.template.steps ?? suggestion?.stepsPreview ?? []
    const currentStepId = cardState.stepId
    const currentStep = liveRun?.template.steps.find(step => step.id === currentStepId)
    const status = cardState.status
    const activeTurn = liveRun?.turns.at(-1)
    const latestChildTurn = liveRun ? [...liveRun.turns].reverse().find(turn => turn.childSessionId) : undefined
    const activeStart = status === 'running'
      ? (activeTurn?.startedAt ?? summary?.activeStepStartedAt ?? liveRun?.updatedAt ?? summary?.updatedAt ?? nowMs)
      : (liveRun?.createdAt ?? summary?.createdAt ?? nowMs)
    const activeEnd = status === 'running' ? nowMs : (cardState.detailStale ? (summary?.updatedAt ?? nowMs) : (liveRun?.updatedAt ?? summary?.updatedAt ?? nowMs))
    const title = liveRun?.summaryTitle ?? summary?.summaryTitle ?? suggestion?.title ?? liveRun?.template.name ?? summary?.templateName ?? t('nav')
    const templateName = liveRun?.template.name ?? summary?.templateName ?? suggestion?.templateName ?? ''
    const totalSteps = steps.length || summary?.totalSteps || 1
    const stepIdx = cardState.detailStale
      ? Math.max(0, summary?.stepIndex ?? 0)
      : liveRun
        ? Math.max(0, liveRun.template.steps.findIndex(item => item.id === liveRun.stepId))
        : Math.max(0, summary?.stepIndex ?? 0)
    const lastReport = activeTurn?.report ?? (liveRun ? [...liveRun.turns].reverse().find(turn => turn.report)?.report : undefined)

    return (
      <section className="sdshWfChatCard" data-state={status} data-superdsh-wf-card="run" data-run-id={boundRunId}>
        <div className="sdshWfChatHead">
          <div className="sdshWfChatTitleGroup">
            <span className="sdshWfChatDot" data-state={status} aria-hidden="true" />
            <strong className="sdshWfChatTitle" title={title}>{title}</strong>
            {templateName && templateName.trim() !== title.trim() && (
              <span className="sdshWfChatPill">{templateName}</span>
            )}
            <span className="sdshWfChatMeta">
              {t(status)} · {Math.min(stepIdx + 1, totalSteps)}/{totalSteps} · {formatElapsed(activeEnd - activeStart)}
            </span>
          </div>
          <div className="sdshWfChatHeadActions">
            {latestChildTurn?.childSessionId && (
              <button
                type="button"
                className="sdshWfChatGhostBtn"
                onClick={() => {
                  if (!openChildSession(latestChildTurn.childSessionId!, latestChildTurn.parentSessionId)) {
                    setError({ code: 'child_session_unavailable' })
                  }
                }}
              >
                {t('viewChildSession')}
              </button>
            )}
            <button
              type="button"
              className="sdshWfChatGhostBtn"
              onClick={() => focusRunInCanvas(boundRunId)}
            >
              {t('openInCanvas')}
            </button>
          </div>
        </div>

        {steps.length > 0 && (
          <div className="sdshWfStepper" role="list">
            {steps.map((step, idx) => {
              const stepTurn = liveRun ? [...liveRun.turns].reverse().find(turn => turn.stepId === step.id) : undefined
              const isCurrent = currentStepId === step.id
              const stepState = isCurrent
                ? status
                : stepTurn?.finishedAt !== undefined && stepTurn.report !== undefined
                  ? 'completed'
                  : stepTurn
                    ? 'visited'
                    : 'pending'
              const clickableChild = stepTurn?.childSessionId
              return (
                <div className="sdshWfStepperItem" key={step.id} role="listitem">
                  {idx > 0 && <span className="sdshWfStepperArrow" aria-hidden="true">→</span>}
                  {clickableChild ? (
                    <button
                      type="button"
                      className="sdshWfStepChip"
                      data-state={stepState}
                      data-clickable="true"
                      title={`${step.title} — ${t('viewChildSession')}`}
                      onClick={() => {
                        if (!openChildSession(clickableChild, stepTurn?.parentSessionId)) {
                          setError({ code: 'child_session_unavailable' })
                        }
                      }}
                    >
                      <span className="sdshWfStepChipDot" data-state={stepState} aria-hidden="true" />
                      <span className="sdshWfStepChipIdx">{String(idx + 1).padStart(2, '0')}</span>
                      <span className="sdshWfStepChipName">{step.title}</span>
                    </button>
                  ) : (
                    <span className="sdshWfStepChip" data-state={stepState} title={step.title}>
                      <span className="sdshWfStepChipDot" data-state={stepState} aria-hidden="true" />
                      <span className="sdshWfStepChipIdx">{String(idx + 1).padStart(2, '0')}</span>
                      <span className="sdshWfStepChipName">{step.title}</span>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {(liveRun?.error || error) && (
          <p className="sdshWfChatAlert" role="alert">
            {errorLabel((error?.code ?? liveRun?.error)!, t)}
            {error?.detail ? ` — ${error.detail}` : ''}
          </p>
        )}

        {lastReport && !isAttentionRunStatus(status) && (
          <p className="sdshWfChatSummary">{lastReport.summary}</p>
        )}

        {cardState.canRenderDecisionForm && liveRun && currentStep && snapshot.state && (
          <div className="sdshWfChatDecisionBox" ref={decisionBoxRef}>
            <div className="sdshWfChatDecisionHead">
              <span className="sdshWfChatPill" data-tone="warn">{t('actionRequired')}</span>
              <span>{currentStep.title} — {t(liveRun.status)}</span>
            </div>
            <StepDecisionForm
              key={`${liveRun.id}:${liveRun.stepId}:${liveRun.status}:${liveRun.revision}`}
              run={liveRun}
              step={currentStep}
              state={snapshot.state}
              t={t}
              busy={busy}
              compact
              onSubmit={(action, data) => {
                void runAction(() => store.performRunAction(liveRun, action, data))
              }}
            />
          </div>
        )}

        {cardState.canActOnRun && liveRun && (isActiveRunStatus(liveRun.status) || isRetryableRun(liveRun)) && (
          <div className="sdshWfChatFoot">
            <span className="sdshWfChatMeta">{t(liveRun.executionMode)}</span>
            <div className="sdshWfChatFootActions">
              {isRetryableRun(liveRun) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { void runAction(() => store.performRunAction(liveRun, 'retry')) }}
                >
                  {t('retry')}
                </button>
              )}
              {isActiveRunStatus(liveRun.status) && (
                <button
                  type="button"
                  data-variant="danger"
                  disabled={busy}
                  onClick={() => { void runAction(() => store.performRunAction(liveRun, 'cancel')) }}
                >
                  {t('cancel')}
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    )
  }

  // Case 2: Unstarted / dismissed / superseded Suggestion
  if (!suggestion) return null

  if (suggestion.status === 'dismissed' || suggestion.status === 'superseded') {
    return (
      <div className="sdshWfChatMutedRow" data-status={suggestion.status} data-superdsh-wf-card="suggestion-inactive">
        <WorkflowMiniGlyph />
        <span className="sdshWfChatMutedTitle">{suggestion.title}</span>
        <span className="sdshWfChatMeta">
          · {suggestion.status === 'dismissed' ? t('suggestionDismissed') : t('suggestionSuperseded')}
        </span>
      </div>
    )
  }

  const roles = suggestion.orchestratorRoles ?? snapshot.state?.orchestratorRoles
  const effectiveMode: ExecutionMode = selectedMode === 'provider' && !nativeAvailable ? 'simulated' : selectedMode

  return (
    <section
      className="sdshWfChatCard"
      data-state="suggestion"
      data-superdsh-wf-card="suggestion"
      data-suggestion-id={suggestion.id}
    >
      <div className="sdshWfChatHead">
        <div className="sdshWfChatTitleGroup">
          <span className="sdshWfChatIcon"><WorkflowMiniGlyph /></span>
          <strong className="sdshWfChatTitle" title={suggestion.title}>{suggestion.title}</strong>
          {suggestion.templateName.trim() !== suggestion.title.trim() && (
            <span className="sdshWfChatPill">{suggestion.templateName}</span>
          )}
          <span className="sdshWfChatPill" data-tone="warn">{t('suggestionTag')}</span>
        </div>
        <select
          className="sdshWfChatModeSelect"
          aria-label={t('mode')}
          disabled={busy}
          value={effectiveMode}
          onChange={event => setSelectedMode(event.target.value === 'provider' ? 'provider' : 'simulated')}
        >
          <option value="provider" disabled={!nativeAvailable}>{t('provider')}</option>
          <option value="simulated">{t('simulated')}</option>
        </select>
      </div>

      {roles?.available && (roles.planner || roles.executor) && (
        <div className="sdshWfChatRoles">
          {roles.planner && (
            <span className="sdshWfChatRoleChip">
              {t('plannerRole')}: {roles.planner.provider}/{roles.planner.model}
            </span>
          )}
          {roles.executor && (
            <span className="sdshWfChatRoleChip">
              {t('executorRole')}: {roles.executor.provider}/{roles.executor.model}
            </span>
          )}
        </div>
      )}

      <div className="sdshWfStepper" role="list">
        {suggestion.stepsPreview.map((step, idx) => (
          <div className="sdshWfStepperItem" key={step.id} role="listitem">
            {idx > 0 && <span className="sdshWfStepperArrow" aria-hidden="true">→</span>}
            <span className="sdshWfStepChip" data-state="pending" title={`${step.title} (${t(step.agentPolicy)})`}>
              <span className="sdshWfStepChipIdx">{String(idx + 1).padStart(2, '0')}</span>
              <span className="sdshWfStepChipName">{step.title}</span>
            </span>
          </div>
        ))}
      </div>

      {error && (
        <p className="sdshWfChatAlert" role="alert">
          {errorLabel(error.code, t)}{error.detail ? ` — ${error.detail}` : ''}
        </p>
      )}

      <div className="sdshWfChatFoot">
        <span className="sdshWfChatMeta">{t('suggestionZeroExec')}</span>
        <div className="sdshWfChatFootActions">
          <button
            type="button"
            disabled={busy}
            onClick={() => { void runAction(() => store.dismissSuggestion(suggestion.id)) }}
          >
            {t('dismissWorkflow')}
          </button>
          <button
            type="button"
            data-variant="primary"
            disabled={busy || (effectiveMode === 'provider' && !nativeAvailable)}
            onClick={() => {
              void runAction(async () => {
                const started = await store.startSuggestion(suggestion.id, effectiveMode)
                onSuggestionStarted?.(started.run.id)
              })
            }}
          >
            {t('startWorkflow')}
          </button>
        </div>
      </div>
    </section>
  )
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function InlineSuggestionCard({
  suggestion,
  store,
  snapshot,
  t,
  openChildSession,
  focusRunInCanvas,
}: {
  readonly suggestion: WorkflowSuggestion
  readonly store: WorkflowClientStore
  readonly snapshot: WorkflowClientSnapshot
  readonly t: Translate
  readonly openChildSession: (childSessionId: string, parentSessionId?: string) => boolean
  readonly focusRunInCanvas: (runId: string) => void
}) {
  useIsomorphicLayoutEffect(
    () => store.registerInlineSuggestion(suggestion.id),
    [suggestion.id, store],
  )
  useIsomorphicLayoutEffect(
    () => (suggestion.runId ? store.registerInlineRun(suggestion.runId) : undefined),
    [suggestion.runId, store],
  )
  return (
    <WorkflowChatCard
      suggestion={suggestion}
      store={store}
      snapshot={snapshot}
      t={t}
      openChildSession={openChildSession}
      focusRunInCanvas={focusRunInCanvas}
    />
  )
}

function InlineRunCard({
  runSummary,
  store,
  snapshot,
  t,
  openChildSession,
  focusRunInCanvas,
}: {
  readonly runSummary: RunSummary
  readonly store: WorkflowClientStore
  readonly snapshot: WorkflowClientSnapshot
  readonly t: Translate
  readonly openChildSession: (childSessionId: string, parentSessionId?: string) => boolean
  readonly focusRunInCanvas: (runId: string) => void
}) {
  useIsomorphicLayoutEffect(
    () => store.registerInlineRun(runSummary.id),
    [runSummary.id, store],
  )
  return (
    <WorkflowChatCard
      runSummary={runSummary}
      store={store}
      snapshot={snapshot}
      t={t}
      openChildSession={openChildSession}
      focusRunInCanvas={focusRunInCanvas}
    />
  )
}

export function WorkflowTurnTailCard({
  turn,
  sessionId,
  store,
  openChildSession,
  focusRunInCanvas,
  t,
}: PropsRuntime<'conversation.chat.turnTail'> & PropsLocale<'superdsh-workflow'> & WorkflowChatInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => store.watchSession(sessionId), [sessionId, store])
  const { suggestions, runs } = selectTurnTailItems(snapshot, sessionId, turn.turn)
  if (suggestions.length === 0 && runs.length === 0) return null

  return (
    <div className="sdshWfChatStack">
      {suggestions.map(suggestion => (
        <InlineSuggestionCard
          key={suggestion.id}
          suggestion={suggestion}
          store={store}
          snapshot={snapshot}
          t={t}
          openChildSession={openChildSession}
          focusRunInCanvas={focusRunInCanvas}
        />
      ))}
      {runs.map(runSummary => (
        <InlineRunCard
          key={runSummary.id}
          runSummary={runSummary}
          store={store}
          snapshot={snapshot}
          t={t}
          openChildSession={openChildSession}
          focusRunInCanvas={focusRunInCanvas}
        />
      ))}
    </div>
  )
}

export function WorkflowCommandView({
  node,
  sessionId,
  store,
  openChildSession,
  focusRunInCanvas,
  t,
}: PropsRuntime<'conversation.chat.commandview'> & PropsLocale<'superdsh-workflow'> & WorkflowChatInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => store.watchSession(sessionId), [sessionId, store])
  const suggestion = selectCommandSuggestion(snapshot, sessionId, String(node.commandId))
  const failed = node.outcome?.kind === 'error'
  const text = node.outcome?.text

  return (
    <div className="sdshWfChatStack" data-superdsh-wf-command="">
      <div className="sdshWfCmdRow" data-error={failed ? 'true' : undefined}>
        <span className="sdshWfChatIcon"><WorkflowMiniGlyph /></span>
        <span className="sdshWfCmdName">{t('commandWorkflowTitle')}{node.args ? ` ${node.args.trim()}` : ''}</span>
        {text && !suggestion && <span className="sdshWfCmdText">{text}</span>}
      </div>
      {suggestion && (
        <InlineSuggestionCard
          suggestion={suggestion}
          store={store}
          snapshot={snapshot}
          t={t}
          openChildSession={openChildSession}
          focusRunInCanvas={focusRunInCanvas}
        />
      )}
    </div>
  )
}

export function WorkflowSessionDock({
  sessionId,
  store,
  openChildSession,
  focusRunInCanvas,
  t,
}: PropsRuntime<'conversation.input.dock'> & PropsLocale<'superdsh-workflow'> & WorkflowChatInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => store.watchSession(sessionId), [sessionId, store])
  const { activeRun, fallbackRuns, unanchoredSuggestion } = selectDockState(snapshot, sessionId)
  const [expanded, setExpanded] = useState(false)
  const [selectedRunId, setSelectedRunId] = useState<string>()
  const [nowMs, setNowMs] = useState(() => Date.now())
  const fallbackRun = fallbackRuns.find(({ run }) => run.id === selectedRunId)
    ?? fallbackRuns.find(({ run }) => isActiveRunStatus(run.status))
    ?? fallbackRuns[0]

  useEffect(() => {
    setExpanded(false)
  }, [activeRun?.id])

  useEffect(() => {
    setSelectedRunId(undefined)
  }, [sessionId])

  const isRunning = activeRun?.status === 'running'
  useEffect(() => {
    if (!isRunning) return
    setNowMs(Date.now())
    const timer = setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [isRunning])

  useEffect(() => {
    if (!activeRun?.id) return
    return store.watchRun(activeRun.id)
  }, [activeRun?.id, store])

  if (!activeRun && !fallbackRun && !unanchoredSuggestion) return null

  return (
    <div className="sdshWfDockWrap" data-superdsh-wf-dock="">
      {activeRun && (
        <>
          <div className="sdshWfDockBar" data-state={activeRun.status} data-run-id={activeRun.id}>
            <span className="sdshWfChatDot" data-state={activeRun.status} aria-hidden="true" />
            <span className="sdshWfDockTitle">{activeRun.templateName}</span>
            <span className="sdshWfDockStep">
              {String(Math.min(activeRun.stepIndex + 1, Math.max(activeRun.totalSteps, 1))).padStart(2, '0')}/
              {String(Math.max(activeRun.totalSteps, 1)).padStart(2, '0')} · {activeRun.stepTitle}
            </span>
            <span className="sdshWfDockStatus">
              {t(activeRun.status)}
              {isRunning ? ` · ${formatElapsed(nowMs - (activeRun.activeStepStartedAt ?? activeRun.updatedAt))}` : ''}
            </span>
            <div className="sdshWfDockActions">
              {isAttentionRunStatus(activeRun.status) && (
                <button
                  type="button"
                  data-variant="primary"
                  onClick={() => setExpanded(open => !open)}
                >
                  {expanded ? t('collapseAction') : t('expandAction')}
                </button>
              )}
              <button
                type="button"
                className="sdshWfChatGhostBtn"
                onClick={() => focusRunInCanvas(activeRun.id)}
              >
                {t('openInCanvas')}
              </button>
            </div>
          </div>
          {expanded && (
            <WorkflowChatCard
              runSummary={activeRun}
              store={store}
              snapshot={snapshot}
              t={t}
              openChildSession={openChildSession}
              focusRunInCanvas={focusRunInCanvas}
            />
          )}
        </>
      )}
      {fallbackRun && fallbackRuns.length > 1 && (
        <select
          className="sdshWfDockRunSelect"
          aria-label={t('selectDockRun')}
          value={fallbackRun.run.id}
          onChange={event => setSelectedRunId(event.target.value)}
        >
          {fallbackRuns.map(({ run }) => (
            <option key={run.id} value={run.id}>
              {(run.task.trim() || run.summaryTitle || run.templateName).replace(/\s+/gu, ' ').slice(0, 80)} · {t(run.status)}
            </option>
          ))}
        </select>
      )}
      {fallbackRun && (
        <WorkflowChatCard
          key={fallbackRun.suggestion?.id ?? fallbackRun.run.id}
          suggestion={fallbackRun.suggestion}
          runSummary={fallbackRun.run}
          store={store}
          snapshot={snapshot}
          t={t}
          openChildSession={openChildSession}
          focusRunInCanvas={focusRunInCanvas}
        />
      )}
      {unanchoredSuggestion && (
        <WorkflowChatCard
          key={unanchoredSuggestion.id}
          suggestion={unanchoredSuggestion}
          store={store}
          snapshot={snapshot}
          t={t}
          openChildSession={openChildSession}
          focusRunInCanvas={focusRunInCanvas}
          onSuggestionStarted={runId => setSelectedRunId(runId)}
        />
      )}
    </div>
  )
}
