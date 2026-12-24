import { useState } from 'react'
import type { WorkflowRun, WorkflowStatePayload, WorkflowStepDef, WorkflowTemplate } from '../types.ts'
import { errorLabel, formatElapsed } from './locales.ts'
import type { Translate } from './locales.ts'
import { StepDecisionForm } from './StepDecisionForm.tsx'
import { isAttentionRunStatus } from './store.ts'
import type { StartingDraft } from './store.ts'

export interface StepInspectorProps {
  readonly template: WorkflowTemplate
  readonly run?: WorkflowRun
  readonly startingDraft?: StartingDraft | null
  readonly selectedStep?: WorkflowStepDef
  readonly state: WorkflowStatePayload
  readonly busy: boolean
  readonly nowMs: number
  readonly onAction: (method: 'pick' | 'review' | 'input' | 'cancel' | 'retry', data?: object) => void
  readonly onOpenChildSession: (childSessionId: string, parentSessionId?: string) => void
  readonly t: Translate
}

export function StepInspector({
  template,
  run,
  startingDraft,
  selectedStep,
  state,
  busy,
  nowMs,
  onAction,
  onOpenChildSession,
  t,
}: StepInspectorProps) {
  const [selectedTurnIdx, setSelectedTurnIdx] = useState<Record<string, number>>({})

  if (startingDraft) {
    return (
      <section className="sdshWfInspectorCard" aria-label={t('inspector')}>
        <div className="sdshWfInspectorStarting">
          <div className="sdshWfInspectorStartingHead">
            <span className="sdshWfStatusDot" data-status="running" aria-hidden="true" />
            <strong>{t('startingRun')}</strong>
          </div>
          <p className="sdshWfMuted">{t('startingHint')}</p>
          <div className="sdshWfInspectorKv">
            <span>{t('template')}</span>
            <strong>{startingDraft.template.name}</strong>
          </div>
          <div className="sdshWfInspectorKv">
            <span>{t('mode')}</span>
            <span>{t(startingDraft.mode)}</span>
          </div>
        </div>
      </section>
    )
  }

  const currentStep = run?.template.steps.find(step => step.id === run.stepId)
  const step = selectedStep ?? currentStep ?? template.steps[0]
  const stepIndex = step ? template.steps.findIndex(item => item.id === step.id) : -1
  const history = run && step ? run.turns.filter(turn => turn.stepId === step.id) : []
  const turnKey = `${run?.id ?? ''}:${step?.id ?? ''}`
  const activeTurnIndex = history.length > 0
    ? Math.min(selectedTurnIdx[turnKey] ?? (history.length - 1), history.length - 1)
    : -1
  const viewedTurn = activeTurnIndex >= 0 ? history[activeTurnIndex] : undefined
  const needsDecision = run !== undefined && currentStep !== undefined && isAttentionRunStatus(run.status)

  return (
    <section className="sdshWfInspectorCard" aria-label={t('inspector')}>
      {needsDecision && run && currentStep && (
        <div className="sdshWfDecisionPanel" data-status={run.status}>
          <div className="sdshWfDecisionPanelHead">
            <span className="sdshWfPill" data-tone="warn">{t('actionRequired')}</span>
            <strong>{currentStep.title} — {t(run.status)}</strong>
          </div>
          {run.error && <p className="sdshWfAlert" role="alert">{errorLabel(run.error, t)}</p>}
          {run.feedback && <p className="sdshWfMuted">{t('feedback')}: {run.feedback}</p>}
          <StepDecisionForm
            key={`${run.id}:${run.stepId}:${run.status}:${run.revision}`}
            run={run}
            step={currentStep}
            state={state}
            t={t}
            busy={busy}
            onSubmit={(action, data) => onAction(action, data)}
          />
        </div>
      )}

      {!needsDecision && run?.error && (
        <p className="sdshWfAlert" role="alert">{errorLabel(run.error, t)}</p>
      )}

      {step ? (
        <div className="sdshWfInspectorBody">
          <div className="sdshWfInspectorHead">
            <div className="sdshWfInspectorTitleRow">
              {stepIndex >= 0 && <span className="sdshWfNodeIndex">{String(stepIndex + 1).padStart(2, '0')}</span>}
              <h2>{step.title}</h2>
            </div>
            <span className="sdshWfPill">{t(step.agentPolicy)}</span>
          </div>

          {step.description && <p className="sdshWfInspectorDesc">{step.description}</p>}

          {(step.differentFromStep || step.reviewGate === 'human_review') && (
            <div className="sdshWfInspectorTags">
              {step.differentFromStep && (
                <span className="sdshWfPill">{t('crossReview')}: {step.differentFromStep}</span>
              )}
              {step.reviewGate === 'human_review' && (
                <span className="sdshWfPill" data-tone="warn">{t('reviewGate')}</span>
              )}
            </div>
          )}

          {history.length > 0 && viewedTurn ? (
            <div className="sdshWfTurnSection">
              <div className="sdshWfTurnHeader">
                <h3>{t('turns')}</h3>
                {history.length > 1 && (
                  <div className="sdshWfTurnTabs" role="tablist">
                    {history.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        role="tab"
                        aria-selected={idx === activeTurnIndex}
                        className="sdshWfTurnTab"
                        onClick={() => setSelectedTurnIdx(prev => ({ ...prev, [turnKey]: idx }))}
                      >
                        #{idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="sdshWfTurnMeta">
                {viewedTurn.selection && (
                  <span className="sdshWfPill">
                    {viewedTurn.selection.provider ? `${viewedTurn.selection.provider}/` : ''}
                    {viewedTurn.selection.model ?? viewedTurn.selection.runnerId}
                  </span>
                )}
                <span className="sdshWfMuted">
                  {t('duration')}:{' '}
                  {formatElapsed((viewedTurn.finishedAt ?? nowMs) - viewedTurn.startedAt)}
                </span>
                {viewedTurn.childSessionId && (
                  <button
                    type="button"
                    className="sdshWfLinkBtn"
                    title={viewedTurn.childSessionId}
                    onClick={() => onOpenChildSession(viewedTurn.childSessionId!, viewedTurn.parentSessionId)}
                  >
                    {t('openChildSession')} →
                  </button>
                )}
              </div>

              {viewedTurn.error ? (
                <p className="sdshWfAlert" role="alert">{errorLabel(viewedTurn.error, t)}</p>
              ) : (
                <p className="sdshWfTurnSummary">
                  {viewedTurn.report?.summary ?? viewedTurn.decision?.outcome ?? (viewedTurn.finishedAt === undefined ? t('running') : t('noResult'))}
                </p>
              )}

              {viewedTurn.report?.deliverables && viewedTurn.report.deliverables.length > 0 && (
                <div className="sdshWfDeliverables">
                  <span className="sdshWfSubLabel">{t('deliverables')}</span>
                  <ul>
                    {viewedTurn.report.deliverables.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </div>
              )}

              {viewedTurn.report?.notes && (
                <p className="sdshWfMuted">{viewedTurn.report.notes}</p>
              )}
              {viewedTurn.decision?.feedback && (
                <p className="sdshWfMuted">{t('feedback')}: {viewedTurn.decision.feedback}</p>
              )}

              {viewedTurn.logTail && (
                <details className="sdshWfLogFold">
                  <summary>{t('rawLog')}</summary>
                  <pre className="sdshWfPre scrollable">{viewedTurn.logTail}</pre>
                </details>
              )}
            </div>
          ) : (
            <div className="sdshWfTransitionsList">
              {step.transitions.map(edge => (
                <div key={`${edge.outcome}:${edge.targetStepId}`} className="sdshWfTransitionItem">
                  <span>{edge.label}</span>
                  <span className="sdshWfMuted">
                    → {template.steps.find(item => item.id === edge.targetStepId)?.title ?? t('finish')}
                    {edge.isReturn ? ` (${run?.retries[`${step.id}:${edge.outcome}:${edge.targetStepId}`] ?? 0}/${edge.maxRetries})` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="sdshWfMuted">{t('inspectorEmpty')}</p>
      )}
    </section>
  )
}
