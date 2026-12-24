import { useId, useState } from 'react'
import type { RunnerId, WorkflowRun, WorkflowStatePayload, WorkflowStepDef } from '../types.ts'
import type { Translate } from './locales.ts'

export interface StepDecisionFormProps {
  readonly run: WorkflowRun
  readonly step: WorkflowStepDef
  readonly state: WorkflowStatePayload
  readonly t: Translate
  readonly busy: boolean
  readonly compact?: boolean
  readonly onSubmit: (action: 'pick' | 'review' | 'input', data: object) => void
}

export function StepDecisionForm({
  run,
  step,
  state,
  t,
  busy,
  compact = false,
  onSubmit,
}: StepDecisionFormProps) {
  const datalistId = useId()
  const native = run.executionMode === 'provider'
  const available = state.runners.filter(
    runner => runner.enabled && (native ? runner.executionSupport === 'native_subagent' : runner.id !== 'spawn'),
  )
  const [runner, setRunner] = useState<RunnerId | ''>(available[0]?.id ?? '')
  const [model, setModel] = useState('')
  const [routeIndex, setRouteIndex] = useState('')
  const [override, setOverride] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [chosen, setChosen] = useState('')

  const report = run.turns.at(-1)?.report
  const reviewing = run.status === 'waiting_review'
  const edges = step.transitions.filter(edge => !reviewing || edge.isReturn || edge.outcome === report?.outcome)
  const outcome = chosen || edges[0]?.outcome || ''
  const models = available.find(item => item.id === runner)
  const routes = models?.models ?? []
  const defaultRoute = state.nativeExecution.defaultModel
  const route = routeIndex === '' ? defaultRoute : routes[Number(routeIndex)]

  if (run.status === 'waiting_pick') {
    return (
      <form
        className={compact ? 'sdshWfDecisionCompact' : 'sdshWfForm'}
        onSubmit={(event) => {
          event.preventDefault()
          if (runner && (!native || route)) {
            onSubmit('pick', {
              selection: {
                runnerId: runner,
                ...(native && route
                  ? { provider: route.provider, model: route.model }
                  : model.trim()
                    ? { model: model.trim() }
                    : {}),
                ...(override && { overrideDifferentConstraint: true }),
              },
            })
          }
        }}
      >
        <div className={compact ? 'sdshWfCompactFields' : 'sdshWfForm'}>
          {native ? (
            <label>
              <span>{t('nativeModel')}</span>
              <select
                disabled={busy}
                value={routeIndex}
                onChange={(event) => { setRouteIndex(event.target.value); setOverride(false) }}
              >
                <option value="" disabled={!defaultRoute}>
                  {defaultRoute ? `${t('defaultModel')}: ${defaultRoute.provider} / ${defaultRoute.model}` : t('nativePick')}
                </option>
                {routes.map((item, i) => (
                  <option key={JSON.stringify([item.provider, item.model])} value={String(i)}>
                    {item.provider} / {item.model}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                <span>{t('runner')}</span>
                <select
                  disabled={busy}
                  value={runner}
                  onChange={(event) => { setRunner(event.target.value as RunnerId); setModel(''); setOverride(false) }}
                >
                  {available.length === 0 && <option value="">—</option>}
                  {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label>
                <span>{t('model')}</span>
                <input
                  disabled={busy}
                  value={model}
                  placeholder={models?.defaultModel ?? t('defaultModel')}
                  list={datalistId}
                  maxLength={128}
                  onChange={(event) => { setModel(event.target.value); setOverride(false) }}
                />
              </label>
              <datalist id={datalistId}>
                {models?.suggestedModels.map(item => <option key={item} value={item} />)}
              </datalist>
            </>
          )}
        </div>

        {step.differentFromStep && (
          <label className="sdshWfCheck">
            <input type="checkbox" disabled={busy} checked={override} onChange={event => setOverride(event.target.checked)} />
            <span>{t('override')}</span>
          </label>
        )}

        <div className="sdshWfActionRow">
          <button
            type="submit"
            data-variant="primary"
            disabled={busy || !runner || (native && (!route || !state.nativeExecution.available))}
          >
            {t('submitPick')}
          </button>
        </div>
      </form>
    )
  }

  if (reviewing || run.status === 'waiting_input') {
    const forwardEdge = edges.find(edge => !edge.isReturn)
    const returnEdges = edges.filter(edge => edge.isReturn)
    const canQuickPair = edges.length === 2 && forwardEdge !== undefined && returnEdges.length === 1

    if (compact && canQuickPair) {
      const returnEdge = returnEdges[0]!
      return (
        <div className="sdshWfDecisionCompact">
          {reviewing && report && <p className="sdshWfDecisionSummary">{report.summary}</p>}
          <textarea
            disabled={busy}
            value={feedback}
            rows={2}
            maxLength={2000}
            placeholder={t('feedback')}
            onChange={event => setFeedback(event.target.value)}
          />
          <div className="sdshWfActionRow">
            <button
              type="button"
              disabled={busy}
              onClick={() => onSubmit(reviewing ? 'review' : 'input', {
                outcome: returnEdge.outcome,
                ...(feedback.trim() ? { feedback: feedback.trim() } : {}),
              })}
            >
              {returnEdge.label || t('reviseAction')}
            </button>
            <button
              type="button"
              data-variant="primary"
              disabled={busy}
              onClick={() => onSubmit(reviewing ? 'review' : 'input', {
                outcome: forwardEdge.outcome,
                ...(feedback.trim() ? { feedback: feedback.trim() } : {}),
              })}
            >
              {forwardEdge.label || t('approveAction')}
            </button>
          </div>
        </div>
      )
    }

    return (
      <form
        className={compact ? 'sdshWfDecisionCompact' : 'sdshWfForm'}
        onSubmit={(event) => {
          event.preventDefault()
          if (outcome) {
            onSubmit(reviewing ? 'review' : 'input', {
              outcome,
              ...(feedback.trim() ? { feedback: feedback.trim() } : {}),
            })
          }
        }}
      >
        {reviewing && report && <p className="sdshWfDecisionSummary">{report.summary}</p>}
        <label>
          <span>{t('outcome')}</span>
          <select disabled={busy} value={outcome} onChange={event => setChosen(event.target.value)}>
            {edges.map(edge => <option key={edge.outcome} value={edge.outcome}>{edge.label}</option>)}
          </select>
        </label>
        <label>
          <span>{t('feedback')}</span>
          <textarea
            disabled={busy}
            value={feedback}
            rows={2}
            maxLength={2000}
            onChange={event => setFeedback(event.target.value)}
          />
        </label>
        <div className="sdshWfActionRow">
          <button type="submit" data-variant="primary" disabled={busy || !outcome}>
            {t('sendDecision')}
          </button>
        </div>
      </form>
    )
  }

  return null
}
