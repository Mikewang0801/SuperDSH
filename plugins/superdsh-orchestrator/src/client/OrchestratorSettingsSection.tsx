/** Settings section for global dual-model orchestrator routing and Mode C preferences. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CatalogModelOption, ModelRouteRef, OrchestratorConfig } from '../types.ts'
import { findCatalogModel, sameModelRoute } from './api.ts'
import type { OrchestratorClientStore, OrchestratorConfigPatch } from './api.ts'
import { errorLabel } from './locales.ts'
import type { Translate } from './locales.ts'

type EditableConfig = Omit<OrchestratorConfig, 'schemaVersion'>

const DEFAULT_EDITABLE: EditableConfig = {
  enabled: false,
  planner: null,
  executor: null,
  handoffMode: 'auto',
  autoReview: true,
  maxAutoRounds: 3,
  syncSubagentDefaultModel: true,
}

function toEditable(config: OrchestratorConfig): EditableConfig {
  return {
    enabled: config.enabled,
    planner: config.planner ? { ...config.planner } : null,
    executor: config.executor ? { ...config.executor } : null,
    handoffMode: config.handoffMode,
    autoReview: config.autoReview,
    maxAutoRounds: config.maxAutoRounds,
    syncSubagentDefaultModel: config.syncSubagentDefaultModel,
  }
}

function configsEqual(left: EditableConfig, right: EditableConfig): boolean {
  return left.enabled === right.enabled
    && sameModelRoute(left.planner, right.planner)
    && sameModelRoute(left.executor, right.executor)
    && left.handoffMode === right.handoffMode
    && left.autoReview === right.autoReview
    && left.maxAutoRounds === right.maxAutoRounds
    && left.syncSubagentDefaultModel === right.syncSubagentDefaultModel
}

interface ProviderGroup {
  readonly id: string
  readonly name: string
  readonly models: readonly CatalogModelOption[]
}

function groupProviders(catalog: readonly CatalogModelOption[]): ProviderGroup[] {
  const map = new Map<string, { id: string; name: string; models: CatalogModelOption[] }>()
  for (const item of catalog) {
    let group = map.get(item.provider)
    if (!group) {
      group = { id: item.provider, name: item.providerName, models: [] }
      map.set(item.provider, group)
    }
    group.models.push(item)
  }
  return [...map.values()]
}

function RoleCard({
  role,
  title,
  description,
  value,
  providers,
  catalog,
  defaultModel,
  disabled,
  onChange,
  t,
}: {
  role: 'planner' | 'executor'
  title: string
  description: string
  value: ModelRouteRef | null
  providers: readonly ProviderGroup[]
  catalog: readonly CatalogModelOption[]
  defaultModel: ModelRouteRef | null
  disabled: boolean
  onChange: (next: ModelRouteRef | null) => void
  t: Translate
}) {
  const providerGroup = value ? providers.find(group => group.id === value.provider) : undefined
  const selectedModel = findCatalogModel(catalog, value)
  const efforts = selectedModel?.reasoningEfforts ?? []
  const effortMissing = Boolean(value?.reasoningEffort) && !efforts.some(item => item.id === value?.reasoningEffort)
  const providerId = `sdsh-orch-${role}-provider`
  const modelId = `sdsh-orch-${role}-model`
  const effortId = `sdsh-orch-${role}-effort`

  return (
    <div className="sdshOrchRoleCard" data-role={role}>
      <div className="sdshOrchRoleHead">
        <div className="sdshOrchHeaderCopy">
          <h4 className="sdshOrchRoleTitle">{title}</h4>
          <p className="sdshOrchHint">{description}</p>
        </div>
        <div className="sdshOrchRoleActions">
          {value === null && defaultModel !== null && (
            <button
              type="button"
              className="sdshOrchBtn"
              data-size="sm"
              disabled={disabled}
              onClick={() => { onChange({ ...defaultModel }) }}
            >
              {t('useDefaultModel')}
            </button>
          )}
          {value !== null && (
            <button
              type="button"
              className="sdshOrchBtn"
              data-size="sm"
              data-variant="ghost"
              disabled={disabled}
              onClick={() => { onChange(null) }}
            >
              {t('clearModel')}
            </button>
          )}
        </div>
      </div>

      <div className="sdshOrchField">
        <label htmlFor={providerId} className="sdshOrchFieldLabel">{t('providerLabel')}</label>
        <select
          id={providerId}
          className="sdshOrchSelect"
          disabled={disabled}
          value={value?.provider ?? ''}
          onChange={(event) => {
            const nextProvider = event.target.value
            if (!nextProvider) {
              onChange(null)
              return
            }
            const group = providers.find(item => item.id === nextProvider)
            const first = group?.models[0]
            if (!first) return
            onChange({ provider: first.provider, model: first.model })
          }}
        >
          <option value="">{t('notSelected')}</option>
          {value !== null && providerGroup === undefined && (
            <option value={value.provider}>{t('unavailableInCatalog', { value: value.provider })}</option>
          )}
          {providers.map(group => (
            <option key={group.id} value={group.id}>{group.name}</option>
          ))}
        </select>
      </div>

      <div className="sdshOrchField">
        <label htmlFor={modelId} className="sdshOrchFieldLabel">{t('modelLabel')}</label>
        <select
          id={modelId}
          className="sdshOrchSelect"
          disabled={disabled || value === null}
          value={value?.model ?? ''}
          onChange={(event) => {
            if (!value || !event.target.value) return
            onChange({ provider: value.provider, model: event.target.value })
          }}
        >
          {value === null && <option value="">{t('selectModel')}</option>}
          {value !== null && selectedModel === undefined && (
            <option value={value.model}>{t('unavailableInCatalog', { value: value.model })}</option>
          )}
          {(providerGroup?.models ?? []).map(model => (
            <option key={model.model} value={model.model}>{model.name}</option>
          ))}
        </select>
      </div>

      {value !== null && (efforts.length > 0 || effortMissing) && (
        <div className="sdshOrchField">
          <label htmlFor={effortId} className="sdshOrchFieldLabel">{t('effortLabel')}</label>
          <select
            id={effortId}
            className="sdshOrchSelect"
            disabled={disabled}
            value={value.reasoningEffort ?? ''}
            onChange={(event) => {
              const nextEffort = event.target.value
              onChange(nextEffort
                ? { provider: value.provider, model: value.model, reasoningEffort: nextEffort }
                : { provider: value.provider, model: value.model })
            }}
          >
            <option value="">{t('providerDefault')}</option>
            {effortMissing && value.reasoningEffort && (
              <option value={value.reasoningEffort}>{t('unavailableInCatalog', { value: value.reasoningEffort })}</option>
            )}
            {efforts.map(effort => (
              <option key={effort.id} value={effort.id}>{effort.name}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}

/** Props injected into the registered settings section. */
export type OrchestratorSettingsSectionProps = PropsRuntime<'settings.section'>
  & PropsLocale<'superdsh-orchestrator'>
  & { readonly store: OrchestratorClientStore }

/**
 * Render the dual-model orchestrator settings page.
 * @param props - Settings runtime props, localized translator, and shared orchestrator store.
 * @returns Settings panel markup.
 */
export function OrchestratorSettingsSection({ store, t }: OrchestratorSettingsSectionProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [draft, setDraft] = useState<EditableConfig | null>(null)
  const [dirty, setDirty] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedFlag, setSavedFlag] = useState(false)

  useEffect(() => {
    void store.ensureLoaded()
  }, [store])

  useEffect(() => {
    if (snapshot.state && !dirty) {
      setDraft(toEditable(snapshot.state.config))
    }
  }, [snapshot.state, dirty])

  const state = snapshot.state
  const providers = useMemo(() => groupProviders(state?.catalog ?? []), [state?.catalog])
  const current = draft ?? (state ? toEditable(state.config) : DEFAULT_EDITABLE)
  const hasChanges = state !== null && !configsEqual(current, toEditable(state.config))

  const updateDraft = (patch: Partial<EditableConfig>) => {
    setDirty(true)
    setSavedFlag(false)
    setSaveError(null)
    setDraft(previous => ({ ...(previous ?? current), ...patch }))
  }

  const refresh = () => {
    setRefreshing(true)
    setSaveError(null)
    void store.refreshState().finally(() => { setRefreshing(false) })
  }

  const save = () => {
    const payload: OrchestratorConfigPatch = {
      enabled: current.enabled,
      planner: current.planner,
      executor: current.executor,
      handoffMode: current.handoffMode,
      autoReview: current.autoReview,
      maxAutoRounds: current.maxAutoRounds,
      syncSubagentDefaultModel: current.syncSubagentDefaultModel,
    }
    setSaveError(null)
    setSavedFlag(false)
    void store.saveConfig(payload).then((next) => {
      setDraft(toEditable(next.config))
      setDirty(false)
      setSavedFlag(true)
    }, (error: unknown) => {
      const code = error instanceof Error && error.message ? error.message : 'orchestrator_storage_error'
      setSaveError(code)
    })
  }

  const supportsRoute = (route: ModelRouteRef | null): boolean => {
    if (!route || !state) return false
    const entry = findCatalogModel(state.catalog, route)
    if (!entry) return false
    if (route.reasoningEffort === undefined) return true
    return entry.reasoningEfforts?.some(item => item.id === route.reasoningEffort) ?? false
  }

  const unreadyReason = !current.planner
    ? 'reasonPlannerMissing'
    : !current.executor
      ? 'reasonExecutorMissing'
      : !supportsRoute(current.planner) || !supportsRoute(current.executor)
        ? 'reasonModelUnavailable'
        : null

  const syncTone = state?.subagentSyncStatus === 'synced'
    ? 'ok'
    : state?.subagentSyncStatus === 'unavailable'
      ? 'warn'
      : 'neutral'
  const syncText = state?.subagentSyncStatus === 'synced'
    ? t('syncStatusSynced')
    : state?.subagentSyncStatus === 'unavailable'
      ? t('syncStatusUnavailable')
      : t('syncStatusDisabled')

  if (!state && snapshot.status !== 'error') {
    return (
      <div className="sdshOrchSettings" data-superdsh-orchestrator-settings="">
        <p className="sdshOrchSubtitle" role="status">{t('loading')}</p>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="sdshOrchSettings" data-superdsh-orchestrator-settings="">
        <div className="sdshOrchNotice" role="alert">
          <span>{errorLabel(snapshot.error ?? 'orchestrator_storage_error', t)}</span>
          <button type="button" className="sdshOrchBtn" data-size="sm" onClick={refresh}>{t('retry')}</button>
        </div>
      </div>
    )
  }

  const busy = snapshot.savingConfig

  return (
    <div className="sdshOrchSettings" data-superdsh-orchestrator-settings="">
      <div className="sdshOrchHeader">
        <div className="sdshOrchHeaderCopy">
          <h2 className="sdshOrchTitle">{t('title')}</h2>
          <p className="sdshOrchSubtitle">{t('subtitle')}</p>
        </div>
        <button type="button" className="sdshOrchBtn" disabled={refreshing || busy} onClick={refresh}>
          {refreshing ? t('refreshing') : t('refresh')}
        </button>
      </div>

      <div className="sdshOrchStatusStrip">
        <span className="sdshOrchPill" data-tone={current.enabled ? 'info' : undefined}>
          {current.enabled ? t('statusEnabled') : t('statusDisabled')}
        </span>
        <span className="sdshOrchPill" data-tone={unreadyReason === null ? 'ok' : 'warn'}>
          {unreadyReason === null ? t('statusReady') : `${t('statusUnready')} · ${t(unreadyReason)}`}
        </span>
        <span className="sdshOrchPill" data-tone={syncTone}>{syncText}</span>
      </div>

      {saveError !== null && (
        <div className="sdshOrchNotice" role="alert">
          <span>{errorLabel(saveError, t)}</span>
        </div>
      )}
      {savedFlag && !hasChanges && (
        <div className="sdshOrchNotice" data-tone="ok" role="status">
          <span>{t('saved')}</span>
        </div>
      )}

      <div className="sdshOrchRow">
        <div className="sdshOrchRowCopy">
          <span className="sdshOrchRowTitle">{t('enabledLabel')}</span>
          <span className="sdshOrchHint">{t('enabledDesc')}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={current.enabled}
          aria-label={t('enabledLabel')}
          className="sdshOrchSwitch"
          disabled={busy}
          onClick={() => { updateDraft({ enabled: !current.enabled }) }}
        >
          <span className="sdshOrchSwitchThumb" />
        </button>
      </div>

      <div className="sdshOrchSection">
        <div className="sdshOrchSectionHead">
          <h3 className="sdshOrchSectionTitle">{t('rolesHeading')}</h3>
          <button
            type="button"
            className="sdshOrchBtn"
            data-size="sm"
            disabled={busy || (current.planner === null && current.executor === null)}
            onClick={() => { updateDraft({ planner: current.executor, executor: current.planner }) }}
          >
            {t('swapModels')}
          </button>
        </div>

        <div className="sdshOrchRoleGrid">
          <RoleCard
            role="planner"
            title={t('plannerTitle')}
            description={t('plannerDesc')}
            value={current.planner}
            providers={providers}
            catalog={state.catalog}
            defaultModel={state.defaultModel}
            disabled={busy}
            onChange={(planner) => { updateDraft({ planner }) }}
            t={t}
          />
          <RoleCard
            role="executor"
            title={t('executorTitle')}
            description={t('executorDesc')}
            value={current.executor}
            providers={providers}
            catalog={state.catalog}
            defaultModel={state.defaultModel}
            disabled={busy}
            onChange={(executor) => { updateDraft({ executor }) }}
            t={t}
          />
        </div>
      </div>

      <div className="sdshOrchSection">
        <h3 className="sdshOrchSectionTitle">{t('collaborationHeading')}</h3>

        <div className="sdshOrchRow">
          <div className="sdshOrchRowCopy">
            <span className="sdshOrchRowTitle">{t('handoffLabel')}</span>
            <span className="sdshOrchHint">
              {current.handoffMode === 'auto' ? t('handoffAutoDesc') : t('handoffConfirmDesc')}
            </span>
          </div>
          <div className="sdshOrchRowControls">
            <div className="sdshOrchSeg" role="group" aria-label={t('handoffLabel')}>
              <button
                type="button"
                className="sdshOrchSegBtn"
                aria-pressed={current.handoffMode === 'auto'}
                disabled={busy}
                onClick={() => { updateDraft({ handoffMode: 'auto' }) }}
              >
                {t('handoffAuto')}
              </button>
              <button
                type="button"
                className="sdshOrchSegBtn"
                aria-pressed={current.handoffMode === 'manual_confirm'}
                disabled={busy}
                onClick={() => { updateDraft({ handoffMode: 'manual_confirm' }) }}
              >
                {t('handoffConfirm')}
              </button>
            </div>
          </div>
        </div>

        <div className="sdshOrchRow">
          <div className="sdshOrchRowCopy">
            <span className="sdshOrchRowTitle">{t('autoReviewLabel')}</span>
            <span className="sdshOrchHint">{t('autoReviewDesc')}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={current.autoReview}
            aria-label={t('autoReviewLabel')}
            className="sdshOrchSwitch"
            disabled={busy}
            onClick={() => { updateDraft({ autoReview: !current.autoReview }) }}
          >
            <span className="sdshOrchSwitchThumb" />
          </button>
        </div>

        <div className="sdshOrchRow">
          <div className="sdshOrchRowCopy">
            <label htmlFor="sdsh-orch-max-rounds" className="sdshOrchRowTitle">{t('maxRoundsLabel')}</label>
            <span className="sdshOrchHint">{t('maxRoundsDesc')}</span>
          </div>
          <div className="sdshOrchStepper">
            <button
              type="button"
              className="sdshOrchBtn"
              data-size="sm"
              aria-label={t('roundDecrement')}
              disabled={busy || current.maxAutoRounds <= 1}
              onClick={() => { updateDraft({ maxAutoRounds: Math.max(1, current.maxAutoRounds - 1) }) }}
            >
              −
            </button>
            <input
              id="sdsh-orch-max-rounds"
              type="number"
              min={1}
              max={10}
              step={1}
              className="sdshOrchInput"
              disabled={busy}
              value={current.maxAutoRounds}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10)
                if (Number.isNaN(parsed)) return
                updateDraft({ maxAutoRounds: Math.min(10, Math.max(1, parsed)) })
              }}
            />
            <button
              type="button"
              className="sdshOrchBtn"
              data-size="sm"
              aria-label={t('roundIncrement')}
              disabled={busy || current.maxAutoRounds >= 10}
              onClick={() => { updateDraft({ maxAutoRounds: Math.min(10, current.maxAutoRounds + 1) }) }}
            >
              +
            </button>
          </div>
        </div>

        <div className="sdshOrchRow">
          <div className="sdshOrchRowCopy">
            <span className="sdshOrchRowTitle">{t('syncSubagentLabel')}</span>
            <span className="sdshOrchHint">{t('syncSubagentDesc')}</span>
          </div>
          <div className="sdshOrchRowControls">
            <span className="sdshOrchPill" data-tone={syncTone}>{syncText}</span>
            <button
              type="button"
              role="switch"
              aria-checked={current.syncSubagentDefaultModel}
              aria-label={t('syncSubagentLabel')}
              className="sdshOrchSwitch"
              disabled={busy}
              onClick={() => { updateDraft({ syncSubagentDefaultModel: !current.syncSubagentDefaultModel }) }}
            >
              <span className="sdshOrchSwitchThumb" />
            </button>
          </div>
        </div>
      </div>

      <div className="sdshOrchFooter">
        <span className="sdshOrchHint">{hasChanges ? t('unsavedChanges') : ''}</span>
        <div className="sdshOrchFooterActions">
          <button
            type="button"
            className="sdshOrchBtn"
            data-variant="ghost"
            disabled={busy}
            onClick={() => {
              setDraft({ ...DEFAULT_EDITABLE })
              setDirty(true)
              setSavedFlag(false)
              setSaveError(null)
            }}
          >
            {t('resetDefaults')}
          </button>
          {hasChanges && (
            <button
              type="button"
              className="sdshOrchBtn"
              disabled={busy}
              onClick={() => {
                setDraft(toEditable(state.config))
                setDirty(false)
                setSaveError(null)
              }}
            >
              {t('discard')}
            </button>
          )}
          <button
            type="button"
            className="sdshOrchBtn"
            data-variant="primary"
            disabled={busy || !hasChanges}
            onClick={save}
          >
            {busy ? t('saving') : t('save')}
          </button>
        </div>
      </div>
    </div>
  )
}
