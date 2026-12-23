/** Composer dock status bar displaying the active orchestrator phase and model route. */
import { useEffect, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-agent/types'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { deriveFallbackSessionState, formatModelRoute } from './api.ts'
import type { OrchestratorClientStore } from './api.ts'

/** Injected props supplied by the client plugin entry. */
export interface OrchestratorPhaseBarInjected {
  readonly store: OrchestratorClientStore
  readonly openSettings: () => void
}

/** Full props of the composer-dock orchestrator status bar. */
export type OrchestratorPhaseBarProps = PropsRuntime<'conversation.input.dock'>
  & PropsLocale<'superdsh-orchestrator'>
  & OrchestratorPhaseBarInjected

/**
 * Render the active phase bar above the composer for enabled root conversations.
 * @param props - Session scope hooks, locale translator, and shared orchestrator store.
 * @returns Compact status strip or null when hidden.
 */
export function OrchestratorPhaseBar(props: OrchestratorPhaseBarProps) {
  const addressedChild = props.useSession(snapshot => snapshot.subagent !== null)
  const listedChild = props.useSessions(state => state.byId[props.sessionId]?.origin === 'subagent')
  if (addressedChild || listedChild) return null
  return <RootOrchestratorPhaseBar {...props} />
}

function RootOrchestratorPhaseBar({
  sessionId,
  useProjection,
  store,
  openSettings,
  t,
}: OrchestratorPhaseBarProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const modelSelection = useProjection('modelSelection')

  useEffect(() => store.watchSession(sessionId), [store, sessionId])

  const catalog = snapshot.state?.catalog ?? []
  const session = snapshot.sessions[sessionId]
    ?? (snapshot.state ? deriveFallbackSessionState(sessionId, snapshot.state.config, catalog) : undefined)
  if (!session || !session.effectiveEnabled) return null

  const displayPhase = session.ready ? session.phase : 'unready'
  const phaseLabel = (() => {
    switch (displayPhase) {
      case 'planning': return t('phasePlanning')
      case 'awaiting_approval': return t('phaseAwaitingApproval')
      case 'executing': return t('phaseExecuting')
      case 'reviewing': return t('phaseReviewing')
      case 'unready': return t('phaseUnready')
      default: return t('phaseIdle')
    }
  })()

  const activeRoute = session.activeModel ?? modelSelection?.next ?? modelSelection?.lastUsed ?? null
  const rolePrefix = session.activeRole === 'planner'
    ? t('rolePlanner')
    : session.activeRole === 'executor'
      ? t('roleExecutor')
      : null
  const activeModelText = formatModelRoute(catalog, activeRoute, t('notSelected'))
  const plannerText = formatModelRoute(catalog, session.planner, t('notSelected'))
  const executorText = formatModelRoute(catalog, session.executor, t('notSelected'))
  const showRound = session.currentRound > 0 || session.phase !== 'idle'

  return (
    <div className="sdshOrchDockWrap" data-superdsh-orchestrator-bar="">
      <div className="sdshOrchDockBar" data-phase={displayPhase} role="status">
        <div className="sdshOrchDockMain">
          <span className="sdshOrchPhaseBadge">
            <span className="sdshOrchPhaseDot" aria-hidden="true" />
            <span>{phaseLabel}</span>
          </span>
          {session.ready ? (
            <>
              <span className="sdshOrchDockModel">
                {rolePrefix ? `${rolePrefix}: ${activeModelText}` : activeModelText}
              </span>
              {session.phase === 'idle' && (
                <span className="sdshOrchDockRoute">
                  {t('routeArrow', { planner: plannerText, executor: executorText })}
                </span>
              )}
            </>
          ) : (
            <span className="sdshOrchDockRoute">
              {session.unreadyReason === 'planner_missing'
                ? t('reasonPlannerMissing')
                : session.unreadyReason === 'executor_missing'
                  ? t('reasonExecutorMissing')
                  : t('reasonModelUnavailable')}
            </span>
          )}
        </div>

        <div className="sdshOrchDockMeta">
          {showRound && session.ready && (
            <span className="sdshOrchDockChip">
              {t('roundProgress', { current: session.currentRound, max: session.maxAutoRounds })}
            </span>
          )}
          <span className="sdshOrchDockChip">
            {session.handoffMode === 'auto' ? t('modeAutoBadge') : t('modeConfirmBadge')}
          </span>
          {!session.ready && (
            <button type="button" className="sdshOrchDockBtn" onClick={openSettings}>
              {t('settingsShort')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
