/** Per-session orchestrator switch and model overrides inside the composer model menu. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ModelRouteRef, SessionOrchestratorOverride } from '../types.ts'
import {
  deriveFallbackSessionState,
  findCatalogModel,
  formatModelRoute,
  sameModelRoute,
} from './api.ts'
import type { OrchestratorClientStore } from './api.ts'
import { errorLabel } from './locales.ts'

/** Injected props supplied by the client plugin entry. */
export interface OrchestratorModelOptionsInjected {
  readonly store: OrchestratorClientStore
  readonly openSettings: () => void
}

/** Full props of the composer model-menu orchestrator controls. */
export type OrchestratorModelOptionsProps = PropsRuntime<'conversation.input.model.options'>
  & PropsLocale<'superdsh-orchestrator'>
  & OrchestratorModelOptionsInjected

/**
 * Render orchestrator options only for root conversations (hidden in subagent sessions).
 * @param props - Session hooks, menu state, locale translator, and store callbacks.
 * @returns Controls mounted inside the model selector root menu.
 */
export function OrchestratorModelOptions(props: OrchestratorModelOptionsProps) {
  const addressedChild = props.useSession(snapshot => snapshot.subagent !== null)
  const listedChild = props.useSessions(state => state.byId[props.sessionId]?.origin === 'subagent')
  if (addressedChild || listedChild) return null
  return <RootOrchestratorModelOptions {...props} />
}

function RootOrchestratorModelOptions({
  sessionId,
  locked,
  dismiss,
  reportFailure,
  store,
  openSettings,
  t,
}: OrchestratorModelOptionsProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [activePicker, setActivePicker] = useState<'planner' | 'executor' | null>(null)

  useEffect(() => store.watchSession(sessionId), [store, sessionId])

  const catalog = snapshot.state?.catalog ?? []
  const session = snapshot.sessions[sessionId]
    ?? (snapshot.state ? deriveFallbackSessionState(sessionId, snapshot.state.config, catalog) : undefined)
  const pending = snapshot.pendingSessions[sessionId] === true
  const disabled = locked || pending || !session
  const override = session?.override ?? {}
  const hasOverride = Object.keys(override).length > 0
  const showDetails = Boolean(session?.effectiveEnabled) || hasOverride

  const commitOverride = (next: SessionOrchestratorOverride) => {
    void store.saveSessionOverride(sessionId, next).catch((error: unknown) => {
      const code = error instanceof Error && error.message ? error.message : 'orchestrator_storage_error'
      reportFailure(errorLabel(code, t))
    })
  }

  const updateRole = (role: 'planner' | 'executor', route: ModelRouteRef | undefined) => {
    const next: SessionOrchestratorOverride = { ...override }
    if (route === undefined) delete next[role]
    else next[role] = route
    commitOverride(next)
  }

  const openConfig = () => {
    dismiss()
    openSettings()
  }

  const roleValueLabel = (role: 'planner' | 'executor'): string => {
    const roleOverride = override[role]
    if (roleOverride !== undefined) return formatModelRoute(catalog, roleOverride, t('notSelected'))
    const globalRoute = snapshot.state?.config[role] ?? null
    if (!globalRoute) return t('menuFollowGlobal')
    return t('menuFollowGlobalWith', { model: formatModelRoute(catalog, globalRoute, t('notSelected')) })
  }

  return (
    <div
      className="sdshOrchMenuRoot"
      data-superdsh-orchestrator-menu=""
      onKeyDown={(event) => {
        if (event.key === 'Escape' && activePicker !== null) {
          event.preventDefault()
          event.stopPropagation()
          setActivePicker(null)
        }
      }}
    >
      <div className="sdshOrchMenuRow">
        <span className="sdshOrchMenuRowLabel">
          <span>{t('menuLabel')}</span>
          {hasOverride && <span className="sdshOrchMenuTag">{t('menuOverridden')}</span>}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(session?.effectiveEnabled)}
          aria-label={t('menuLabel')}
          className="sdshOrchSwitch"
          disabled={disabled}
          onClick={() => {
            commitOverride({ ...override, enabled: !(session?.effectiveEnabled ?? false) })
          }}
        >
          <span className="sdshOrchSwitchThumb" />
        </button>
      </div>

      {showDetails && session && (
        <>
          {!session.ready && (
            <div className="sdshOrchMenuWarn">
              <span>{t('menuSetupHint')}</span>
              <button type="button" className="sdshOrchMenuAction" onClick={openConfig}>
                {t('openSettings')}
              </button>
            </div>
          )}

          {(['planner', 'executor'] as const).map((role) => {
            const expanded = activePicker === role
            const currentOverride = override[role]
            const selectedEntry = findCatalogModel(catalog, currentOverride)
            const efforts = selectedEntry?.reasoningEfforts ?? []
            return (
              <div key={role}>
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={expanded}
                  className="sdshOrchMenuCell"
                  disabled={disabled}
                  onClick={() => { setActivePicker(expanded ? null : role) }}
                >
                  <span className="sdshOrchMenuCellLabel">
                    {role === 'planner' ? t('menuPlanner') : t('menuExecutor')}
                  </span>
                  <span className="sdshOrchMenuCellValue">{roleValueLabel(role)}</span>
                </button>

                {expanded && (
                  <div className="sdshOrchMenuPicker scrollable" role="menu" aria-label={role === 'planner' ? t('menuPlanner') : t('menuExecutor')}>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={currentOverride === undefined}
                      className="sdshOrchMenuOption"
                      disabled={disabled}
                      onClick={() => {
                        updateRole(role, undefined)
                        setActivePicker(null)
                      }}
                    >
                      <span className="sdshOrchMenuOptionText">{t('menuFollowGlobal')}</span>
                    </button>
                    {catalog.length === 0 ? (
                      <div className="sdshOrchHint">{t('menuNoModels')}</div>
                    ) : catalog.map((option) => {
                      const route: ModelRouteRef = { provider: option.provider, model: option.model }
                      const checked = currentOverride !== undefined
                        && currentOverride !== null
                        && currentOverride.provider === option.provider
                        && currentOverride.model === option.model
                      return (
                        <button
                          key={`${option.provider}:${option.model}`}
                          type="button"
                          role="menuitemradio"
                          aria-checked={checked}
                          className="sdshOrchMenuOption"
                          disabled={disabled}
                          onClick={() => {
                            if (sameModelRoute(currentOverride, route) && currentOverride?.reasoningEffort === undefined) {
                              setActivePicker(null)
                              return
                            }
                            updateRole(role, route)
                            if (!option.reasoningEfforts?.length) setActivePicker(null)
                          }}
                        >
                          <span className="sdshOrchMenuOptionText">{option.name}</span>
                          <span className="sdshOrchMenuOptionMeta">{option.providerName}</span>
                        </button>
                      )
                    })}

                    {currentOverride && efforts.length > 0 && (
                      <div className="sdshOrchEffortWrap">
                        <span className="sdshOrchHint">{t('menuEffortHeading')}</span>
                        <div className="sdshOrchEffortChips">
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={currentOverride.reasoningEffort === undefined}
                            className="sdshOrchEffortChip"
                            disabled={disabled}
                            onClick={() => {
                              updateRole(role, { provider: currentOverride.provider, model: currentOverride.model })
                            }}
                          >
                            {t('providerDefault')}
                          </button>
                          {efforts.map(effort => (
                            <button
                              key={effort.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={currentOverride.reasoningEffort === effort.id}
                              className="sdshOrchEffortChip"
                              disabled={disabled}
                              onClick={() => {
                                updateRole(role, {
                                  provider: currentOverride.provider,
                                  model: currentOverride.model,
                                  reasoningEffort: effort.id,
                                })
                              }}
                            >
                              {effort.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          <div className="sdshOrchMenuFooter">
            {hasOverride && (
              <button
                type="button"
                className="sdshOrchMenuAction"
                disabled={disabled}
                onClick={() => {
                  setActivePicker(null)
                  commitOverride({})
                }}
              >
                {t('menuResetSession')}
              </button>
            )}
            <button type="button" className="sdshOrchMenuAction" onClick={openConfig}>
              {t('settingsShort')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
