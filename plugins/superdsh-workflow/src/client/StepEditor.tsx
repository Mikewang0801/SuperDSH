import { useEffect, useState } from 'react'
import type {
  AgentPolicy,
  NativeRoute,
  RunnerId,
  RunnerProbeInfo,
  WorkflowOrchestratorRoles,
  WorkflowStepDef,
  WorkflowTemplate,
} from '../types.ts'
import type { Translate } from './locales.ts'

const TEMPLATE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u
const POLICIES: readonly AgentPolicy[] = [
  'orchestrator_planner',
  'orchestrator_executor',
  'pick_at_start',
  'follow_task',
  'pinned',
  'human',
]

export interface StepEditorProps {
  readonly template: WorkflowTemplate
  readonly step: WorkflowStepDef
  readonly dirty: boolean
  readonly readOnly: boolean
  readonly busy: boolean
  readonly orchestratorRoles: WorkflowOrchestratorRoles
  readonly runners: readonly RunnerProbeInfo[]
  readonly nativeDefaultModel?: NativeRoute
  readonly saveMessage?: string
  readonly onChangeStep: (next: WorkflowStepDef) => void
  readonly onSaveExisting: () => void
  readonly onSaveAs: (id: string, name: string) => void
  readonly onDiscard: () => void
  readonly onDeleteTemplate: () => void
  readonly onSwitchToEditor: () => void
  readonly t: Translate
}

function defaultPinnedSelection(
  runners: readonly RunnerProbeInfo[],
  nativeDefaultModel: NativeRoute | undefined,
): { runnerId: RunnerId; provider?: string; model?: string } {
  if (nativeDefaultModel) {
    return { runnerId: 'spawn', provider: nativeDefaultModel.provider, model: nativeDefaultModel.model }
  }
  const fallback = runners.find(item => item.enabled) ?? runners[0]
  return { runnerId: fallback?.id ?? 'dsh' }
}

export function StepEditor({
  template,
  step,
  dirty,
  readOnly,
  busy,
  orchestratorRoles,
  runners,
  nativeDefaultModel,
  saveMessage,
  onChangeStep,
  onSaveExisting,
  onSaveAs,
  onDiscard,
  onDeleteTemplate,
  onSwitchToEditor,
  t,
}: StepEditorProps) {
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const [newId, setNewId] = useState(`${template.id}-custom`)
  const [newName, setNewName] = useState(`${template.name} (Custom)`)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  useEffect(() => {
    setSaveAsOpen(false)
    setConfirmingDelete(false)
    setNewId(`${template.id}-custom`.slice(0, 64))
    setNewName(`${template.name} (Custom)`.slice(0, 150))
  }, [template.id, template.name])

  const fieldsDisabled = readOnly || busy
  const returnEdges = step.transitions.filter(edge => edge.isReturn)
  const validSaveAs = TEMPLATE_ID_PATTERN.test(newId.trim()) && newName.trim().length > 0 && newName.trim().length <= 150
  const selectedRunner = runners.find(item => item.id === step.pinned?.runnerId)
  const roleRoute = step.agentPolicy === 'orchestrator_planner'
    ? orchestratorRoles.planner
    : step.agentPolicy === 'orchestrator_executor'
      ? orchestratorRoles.executor
      : undefined

  const updatePolicy = (policy: AgentPolicy) => {
    const next: WorkflowStepDef = { ...step, agentPolicy: policy }
    if (policy === 'human') {
      delete next.reviewGate
      delete next.differentFromStep
      delete next.pinned
    } else if (policy === 'pinned') {
      next.pinned = step.pinned ?? defaultPinnedSelection(runners, nativeDefaultModel)
    } else {
      delete next.pinned
    }
    onChangeStep(next)
  }

  return (
    <div className="sdshWfEditor">
      <div className="sdshWfEditorHead">
        <h3>{t('editStep')}</h3>
        {dirty && !readOnly && <span className="sdshWfChip" data-tone="warn">{t('unsavedNotice')}</span>}
      </div>

      {readOnly && (
        <div className="sdshWfNotice">
          <span>{t('runningEditHint')}</span>
          <button type="button" disabled={busy} onClick={onSwitchToEditor}>{t('switchToEditor')}</button>
        </div>
      )}

      <label>
        {t('stepPrompt')}
        <textarea
          rows={4}
          maxLength={8000}
          disabled={fieldsDisabled}
          value={step.prompt}
          onChange={event => onChangeStep({ ...step, prompt: event.target.value })}
        />
      </label>

      <label>
        {t('agentPolicyLabel')}
        <select
          disabled={fieldsDisabled}
          value={step.agentPolicy}
          onChange={event => updatePolicy(event.target.value as AgentPolicy)}
        >
          {POLICIES.map(policy => (
            <option key={policy} value={policy}>{t(policy)}</option>
          ))}
        </select>
      </label>

      {(step.agentPolicy === 'orchestrator_planner' || step.agentPolicy === 'orchestrator_executor') && (
        <small className="sdshWfRoleHint" data-ok={roleRoute ? 'true' : 'false'}>
          {roleRoute
            ? `${t('orchestratorRoleConfigured')}: ${roleRoute.provider} / ${roleRoute.model}`
            : t('orchestratorRoleMissing')}
        </small>
      )}

      {step.agentPolicy === 'pinned' && (
        <div className="sdshWfEditorRow">
          <label>
            {t('pinnedRunner')}
            <select
              disabled={fieldsDisabled}
              value={step.pinned?.runnerId ?? ''}
              onChange={(event) => {
                const runnerId = event.target.value as RunnerId
                onChangeStep({
                  ...step,
                  pinned: runnerId === 'spawn' && nativeDefaultModel
                    ? { runnerId, provider: nativeDefaultModel.provider, model: nativeDefaultModel.model }
                    : { runnerId },
                })
              }}
            >
              {runners.map(runner => (
                <option key={runner.id} value={runner.id}>{runner.name}</option>
              ))}
            </select>
          </label>
          <label>
            {t('pinnedModel')}
            {step.pinned?.runnerId === 'spawn' && (selectedRunner?.models?.length ?? 0) > 0 ? (
              <select
                disabled={fieldsDisabled}
                value={step.pinned.provider && step.pinned.model ? `${step.pinned.provider}::${step.pinned.model}` : ''}
                onChange={(event) => {
                  const value = event.target.value
                  if (!value) {
                    onChangeStep({ ...step, pinned: { runnerId: 'spawn' } })
                    return
                  }
                  const sep = value.indexOf('::')
                  if (sep > 0) {
                    onChangeStep({
                      ...step,
                      pinned: { runnerId: 'spawn', provider: value.slice(0, sep), model: value.slice(sep + 2) },
                    })
                  }
                }}
              >
                <option value="">{t('defaultModel')}</option>
                {(selectedRunner?.models ?? []).map(route => (
                  <option key={`${route.provider}::${route.model}`} value={`${route.provider}::${route.model}`}>
                    {route.provider} / {route.model}
                  </option>
                ))}
              </select>
            ) : (
              <input
                disabled={fieldsDisabled}
                maxLength={128}
                placeholder={selectedRunner?.defaultModel ?? t('defaultModel')}
                value={step.pinned?.model ?? ''}
                onChange={(event) => {
                  const value = event.target.value.trim()
                  onChangeStep({
                    ...step,
                    pinned: {
                      runnerId: step.pinned?.runnerId ?? 'dsh',
                      ...(value ? { model: value } : {}),
                    },
                  })
                }}
              />
            )}
          </label>
        </div>
      )}

      <label>
        {t('reviewGateLabel')}
        <select
          disabled={fieldsDisabled || step.agentPolicy === 'human'}
          value={step.reviewGate === 'human_review' ? 'human_review' : 'none'}
          onChange={(event) => {
            const value = event.target.value === 'human_review' ? 'human_review' : 'none'
            onChangeStep({ ...step, reviewGate: value })
          }}
        >
          <option value="none">{t('reviewGateNone')}</option>
          <option value="human_review">{t('reviewGateHuman')}</option>
        </select>
      </label>

      <div className="sdshWfEditorSection">
        <span className="sdshWfSubLabel">{t('returnLimits')}</span>
        {returnEdges.length === 0 ? (
          <small>{t('noReturnEdges')}</small>
        ) : returnEdges.map((edge) => {
          const targetTitle = template.steps.find(item => item.id === edge.targetStepId)?.title ?? edge.targetStepId
          return (
            <div key={`${edge.outcome}:${edge.targetStepId}`} className="sdshWfRetryRow">
              <span className="sdshWfRetryLabel" title={`${edge.label} → ${targetTitle}`}>
                {edge.label} → {targetTitle}
              </span>
              <input
                type="number"
                min={1}
                max={20}
                step={1}
                aria-label={`${edge.label} ${t('maxRetriesLabel')}`}
                disabled={fieldsDisabled}
                value={edge.maxRetries ?? 1}
                onChange={(event) => {
                  const parsed = Number.parseInt(event.target.value, 10)
                  if (Number.isNaN(parsed)) return
                  const maxRetries = Math.min(20, Math.max(1, parsed))
                  const transitions = step.transitions.map(item =>
                    item.outcome === edge.outcome && item.targetStepId === edge.targetStepId
                      ? { ...item, maxRetries }
                      : item,
                  )
                  onChangeStep({ ...step, transitions })
                }}
              />
            </div>
          )
        })}
      </div>

      {saveMessage && <small className="sdshWfSaveMsg" role="status">{saveMessage}</small>}

      {!readOnly && (
        <div className="sdshWfEditorFooter">
          {template.builtin && <small>{t('builtinProtectedHint')}</small>}
          <div className="sdshWfBar">
            {!template.builtin && (
              <button type="button" data-variant="primary" disabled={busy || !dirty} onClick={onSaveExisting}>
                {t('saveChanges')}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setSaveAsOpen(open => !open)}>
              {t('saveAsCustom')}
            </button>
            {dirty && (
              <button type="button" disabled={busy} onClick={onDiscard}>
                {t('discardChanges')}
              </button>
            )}
            {!template.builtin && !confirmingDelete && (
              <button type="button" data-variant="danger" disabled={busy} onClick={() => setConfirmingDelete(true)}>
                {t('deleteTemplate')}
              </button>
            )}
            {!template.builtin && confirmingDelete && (
              <>
                <button type="button" data-variant="danger" disabled={busy} onClick={onDeleteTemplate}>
                  {t('confirmDelete')}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirmingDelete(false)}>
                  {t('cancelDelete')}
                </button>
              </>
            )}
          </div>

          {saveAsOpen && (
            <form
              className="sdshWfSaveAsForm"
              onSubmit={(event) => {
                event.preventDefault()
                if (!validSaveAs) return
                onSaveAs(newId.trim(), newName.trim())
                setSaveAsOpen(false)
              }}
            >
              <label>
                {t('templateIdLabel')}
                <input
                  required
                  maxLength={64}
                  disabled={busy}
                  value={newId}
                  onChange={event => setNewId(event.target.value)}
                />
                <small>{t('templateIdHint')}</small>
              </label>
              <label>
                {t('templateNameLabel')}
                <input
                  required
                  maxLength={150}
                  disabled={busy}
                  value={newName}
                  onChange={event => setNewName(event.target.value)}
                />
              </label>
              <div className="sdshWfBar">
                <button type="submit" data-variant="primary" disabled={busy || !validSaveAs}>{t('saveAsCustom')}</button>
                <button type="button" disabled={busy} onClick={() => setSaveAsOpen(false)}>{t('close')}</button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
