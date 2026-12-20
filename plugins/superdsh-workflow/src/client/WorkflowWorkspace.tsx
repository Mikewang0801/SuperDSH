import { useEffect, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ExecutionMode, RunnerId, WorkflowRun, WorkflowStatePayload, WorkflowStepDef } from '../types.ts'
import { serializeWorkflowYaml } from '../yaml.ts'
import { api } from './api.ts'
import { DagCanvas } from './DagCanvas.tsx'
import { errorLabel } from './locales.ts'
import type { Translate } from './locales.ts'

type Work = (signal: AbortSignal) => Promise<void>
const active = (run: WorkflowRun) => ['running', 'waiting_pick', 'waiting_review', 'waiting_input'].includes(run.status)
const canRetry = (run: WorkflowRun) => run.status === 'interrupted' || (run.status === 'failed' && ['invalid_report', 'executor_failed', 'step_timeout', 'provider_step_failed', 'step_aborted', 'step_max_tokens', 'step_refusal', 'output_too_large'].includes(run.error ?? ''))

function RunAction({ run, step, state, t, busy, perform }: {
  run: WorkflowRun; step: WorkflowStepDef; state: WorkflowStatePayload; t: Translate; busy: boolean;
  perform: (action: 'pick' | 'review' | 'input', data: object) => void
}) {
  const native = run.executionMode === 'provider'
  const available = state.runners.filter(runner => runner.enabled && (native ? runner.executionSupport === 'native_subagent' : runner.id !== 'spawn'))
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
  if (run.status === 'waiting_pick') return <form className="sdshWfForm" onSubmit={event => {
    event.preventDefault()
    if (runner && (!native || route)) perform('pick', { selection: { runnerId: runner,
      ...(native && route ? { provider: route.provider, model: route.model } : model.trim() ? { model } : {}),
      ...(override && { overrideDifferentConstraint: true }) } })
  }}>
    {native ? <><p>{models?.name ?? t('providerUnavailable')}</p>
      <label>{t('nativeModel')}<select value={routeIndex} onChange={event => { setRouteIndex(event.target.value); setOverride(false) }}>
        <option value="" disabled={!defaultRoute}>{defaultRoute ? `${t('defaultModel')}: ${defaultRoute.provider} / ${defaultRoute.model}` : t('nativePick')}</option>
        {routes.map((item, i) => <option key={JSON.stringify([item.provider, item.model])} value={String(i)}>{item.provider} / {item.model}</option>)}
      </select></label></> : <>
    <label>{t('runner')}<select value={runner} onChange={event => { setRunner(event.target.value as RunnerId); setModel(''); setOverride(false) }}>
      {available.length === 0 && <option value="">—</option>}
      {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <label>{t('model')}<input value={model} placeholder={models?.defaultModel ?? t('defaultModel')} list="sdshWorkflowModels" maxLength={128} onChange={event => { setModel(event.target.value); setOverride(false) }} /></label>
    <datalist id="sdshWorkflowModels">{models?.suggestedModels.map(item => <option key={item} value={item} />)}</datalist></>}
    {step.differentFromStep && <label className="sdshWfCheck"><input type="checkbox" checked={override} onChange={event => setOverride(event.target.checked)} />{t('override')}</label>}
    <button disabled={busy || !runner || (native && (!route || !state.nativeExecution.available))}>{t('submitPick')}</button>
  </form>
  if (reviewing || run.status === 'waiting_input') return <form className="sdshWfForm" onSubmit={event => {
    event.preventDefault()
    if (outcome) perform(reviewing ? 'review' : 'input', { outcome, ...(feedback.trim() && { feedback }) })
  }}>
    {reviewing && report && <p>{report.summary}</p>}
    <label>{t('outcome')}<select value={outcome} onChange={event => setChosen(event.target.value)}>{edges.map(edge => <option key={edge.outcome} value={edge.outcome}>{edge.label}</option>)}</select></label>
    <label>{t('feedback')}<textarea value={feedback} rows={2} maxLength={2000} onChange={event => setFeedback(event.target.value)} /></label>
    <button disabled={busy || !outcome}>{t('sendDecision')}</button>
  </form>
  return null
}

export function WorkflowWorkspace({ t }: PropsRuntime<'main'> & PropsLocale<'superdsh-workflow'>) {
  const [state, setState] = useState<WorkflowStatePayload>()
  const [run, setRun] = useState<WorkflowRun>()
  const [templateId, setTemplateId] = useState('')
  const [selected, setSelected] = useState<string>()
  const [task, setTask] = useState('')
  const [mode, setMode] = useState<ExecutionMode>('simulated')
  const [cwd, setCwd] = useState('')
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ code: string; detail?: string }>()
  const [showProbe, setShowProbe] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const sequence = useRef(0)
  const action = useRef<AbortController | null>(null)
  const polling = useRef<AbortController | null>(null)
  const message = (cause: unknown) => ({ code: cause instanceof Error ? cause.message : 'unknown', detail: cause instanceof Error && typeof cause.cause === 'string' ? cause.cause : undefined })
  useEffect(() => {
    const controller = new AbortController()
    const version = sequence.current
    void api.state(controller.signal).then(result => {
      if (!controller.signal.aborted && version === sequence.current) setState(result)
    }).catch(cause => { if (!controller.signal.aborted && version === sequence.current) setError(message(cause)) })
    return () => { controller.abort(); action.current?.abort(); polling.current?.abort(); action.current = null }
  }, [])
  const runId = run?.id
  const isRunning = run?.status === 'running'
  useEffect(() => {
    if (!isRunning || !runId || busy) return
    const controller = new AbortController()
    polling.current = controller
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      const version = sequence.current
      try {
        const next = await api.run(runId, controller.signal)
        if (controller.signal.aborted || version !== sequence.current) return
        setRun(current => current?.id === runId && current.revision <= next.revision ? next : current)
        if (next.status !== 'running') return
      } catch (cause) {
        if (controller.signal.aborted || version !== sequence.current) return
        setError(message(cause))
      }
      timer = setTimeout(() => { void tick() }, 1500)
    }
    timer = setTimeout(() => { void tick() }, 1500)
    return () => { clearTimeout(timer); controller.abort(); if (polling.current === controller) polling.current = null }
  }, [runId, isRunning, busy])

  const perform = (work: Work) => {
    if (action.current) return
    const controller = new AbortController()
    action.current = controller
    polling.current?.abort()
    const version = ++sequence.current
    setBusy(true); setError(undefined)
    void work(controller.signal).catch(cause => {
      if (!controller.signal.aborted && version === sequence.current) setError(message(cause))
    }).finally(() => {
      if (action.current === controller) { action.current = null; setBusy(false) }
    })
  }
  const updateRun = (next: WorkflowRun) => {
    setRun(next)
    setState(current => current && { ...current, runs: [{ id: next.id, status: next.status, updatedAt: next.updatedAt, templateName: next.template.name, executionMode: next.executionMode }, ...current.runs.filter(item => item.id !== next.id)].slice(0, 100) })
  }
  const changeRun = (method: 'pick' | 'review' | 'input' | 'cancel' | 'retry', data?: object) => {
    if (!run) return
    perform(async signal => {
      try {
        const next = await api.action(method, run, signal, data)
        if (!signal.aborted) { updateRun(next); setSelected(undefined) }
      } catch (cause) {
        if (!signal.aborted && cause instanceof Error && cause.message === 'stale_run_revision') {
          const next = await api.run(run.id, signal)
          if (!signal.aborted) updateRun(next)
        }
        throw cause
      }
    })
  }
  const template = run?.template ?? state?.templates.find(item => item.id === templateId) ?? state?.templates[0]
  const pickedStep = template?.steps.find(step => step.id === (selected ?? run?.stepId ?? template.entryStepId)) ?? template?.steps[0]
  const currentStep = run?.template.steps.find(step => step.id === run.stepId)
  const workspace = state?.workspaces.find(item => item.path === cwd)?.path ?? state?.workspaces[0]?.path ?? ''
  const history = run && pickedStep ? run.turns.filter(turn => turn.stepId === pickedStep.id) : []

  const displayedMode = run?.executionMode ?? mode
  const modeWarning = t(displayedMode === 'provider' ? 'providerWarning' : 'preview')
  return <main className="sdshWfRoot" data-superdsh-workflow=""><div className="sdshWfShell">
    <h1>{t('title')}</h1><p className="sdshWfBanner" data-mode={displayedMode}>{modeWarning}</p>
    {error && <p className="sdshWfAlert" role="alert">{errorLabel(error.code, t)}{error.detail ? ` — ${error.detail}` : ''}</p>}
    {!state && (error ? <div><button disabled={busy} onClick={() => perform(async signal => { const result = await api.state(signal); if (!signal.aborted) setState(result) })}>{t('retry')}</button></div> : <p role="status">{t('loading')}</p>)}
    {state && <>
      <div className="sdshWfBar">
        <label>{t('template')}<select disabled={busy} value={template?.id ?? ''} onChange={event => { setRun(undefined); setMode('simulated'); setSelected(undefined); setTemplateId(event.target.value) }}>
          {run && !state.templates.some(item => item.id === run.template.id) && <option value={run.template.id}>{run.template.name}</option>}
          {state.templates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>{t('history')}<select disabled={busy} value={run?.id ?? ''} onChange={event => {
          const id = event.target.value
          if (!id) { setRun(undefined); setMode('simulated'); setSelected(undefined); return }
          perform(async signal => { const result = await api.run(id, signal); if (!signal.aborted) { updateRun(result); setSelected(undefined) } })
        }}><option value="">{t('newRun')}</option>{state.runs.map(item => <option key={item.id} value={item.id}>{item.templateName} — {t(item.executionMode)} — {t(item.id === runId && run ? run.status : item.status)} — {new Date(item.updatedAt).toLocaleString()}</option>)}</select></label>
        <button disabled={busy} onClick={() => dialog.current?.showModal()}>{t('importFlow')}</button>
        <button disabled={busy || !template} onClick={() => template && perform(async signal => {
          const yaml = run ? serializeWorkflowYaml(run.template) : (await api.exportFlow(template.id, signal)).document
          if (signal.aborted) return
          const url = URL.createObjectURL(new Blob([yaml], { type: 'text/yaml;charset=utf-8' }))
          const link = window.document.createElement('a'); link.href = url; link.download = `${template.id}.yaml`; link.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
        })}>{t('exportFlow')}</button>
        <button disabled={busy} onClick={() => perform(async signal => { const next = await api.state(signal); if (!signal.aborted) { setState(next); setShowProbe(true) } })}>{t('probe')}</button>
      </div>
      <dialog ref={dialog} onClose={() => setSource('')}><form className="sdshWfForm" onSubmit={event => { event.preventDefault(); perform(async signal => {
        const item = await api.importFlow(source, signal)
        if (signal.aborted) return
        setState(previous => previous && { ...previous, templates: [...previous.templates.filter(entry => entry.id !== item.id), item] })
        setRun(undefined); setMode('simulated'); setTemplateId(item.id); setSelected(undefined); dialog.current?.close()
      }) }}>
        <label>{t('document')}<textarea required rows={10} value={source} maxLength={500_000} onChange={event => setSource(event.target.value)} /></label>
        {error && <p role="alert">{errorLabel(error.code, t)}{error.detail ? ` — ${error.detail}` : ''}</p>}
        <div className="sdshWfBar"><button disabled={busy || !source.trim()}>{t('importFlow')}</button><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t('close')}</button></div>
      </form></dialog>
      {showProbe && <section className="sdshWfCard"><p>{t('probeHint')}</p>{state.runners.map(item => <small key={item.id}>{item.name}: {item.id === 'spawn'
        ? t(state.nativeExecution.available ? 'nativeAvailable' : item.nativeRegistered ? 'nativeRegistered' : 'nativeMissing')
        : `${t(item.executableFound ? 'available' : 'missing')} / ${t('previewOnly')}`}</small>)}</section>}
      {!run && template && <form className="sdshWfCard" onSubmit={event => { event.preventDefault(); perform(async signal => {
        const next = await api.start({ templateId: template.id, cwd: workspace, task, executionMode: mode }, signal)
        if (!signal.aborted) { updateRun(next); setSelected(undefined) }
      }) }}>
        <label>{t('task')}<textarea required rows={2} value={task} maxLength={6000} onChange={event => setTask(event.target.value)} /></label>
        <div className="sdshWfBar"><label>{t('mode')}<select value={mode} onChange={event => setMode(event.target.value === 'provider' ? 'provider' : 'simulated')}>
          <option value="simulated">{t('simulated')}</option><option value="provider" disabled={!state.nativeExecution.available}>{t('provider')}</option>
        </select></label><label>{t('workspace')}<select value={workspace} onChange={event => setCwd(event.target.value)}>
          {!workspace && <option value="">—</option>}{state.workspaces.map(item => <option key={item.id} value={item.path}>{item.title}</option>)}
        </select></label><button disabled={busy || !task.trim() || !workspace || (mode === 'provider' && !state.nativeExecution.available)}>{t(mode === 'provider' ? 'startProvider' : 'start')}</button></div>
        {!state.nativeExecution.available && <small>{errorLabel(state.nativeExecution.reason ?? 'provider_unavailable', t)}</small>}
        {!workspace && <small>{t('workspaceHint')}</small>}
      </form>}
      {template ? <div className="sdshWfGrid">
        <DagCanvas key={template.id} template={template} run={run} selected={pickedStep?.id} onSelect={setSelected} t={t} />
        <section className="sdshWfCard" aria-label={t('inspector')}>
          <h2>{t('inspector')}</h2>
          {run && currentStep && <>
            <strong role="status">{currentStep.title} — {t(run.status)}</strong><small>{t(run.executionMode)}: {modeWarning}</small>
            {run.error && <p role="alert">{errorLabel(run.error, t)}</p>}
            {run.feedback && <p>{t('feedback')}: {run.feedback}</p>}
            <RunAction key={`${run.id}:${run.stepId}:${run.status}:${run.revision}`} run={run} step={currentStep} state={state} t={t} busy={busy} perform={changeRun} />
            {active(run) && <button disabled={busy} onClick={() => changeRun('cancel')}>{t('cancel')}</button>}
            {canRetry(run) && <button disabled={busy} onClick={() => changeRun('retry')}>{t('retry')}</button>}
          </>}
          {pickedStep && <><h3>{pickedStep.title}</h3><p>{pickedStep.description}</p>
            <small>{t(pickedStep.agentPolicy)}{pickedStep.differentFromStep ? ` / ${t('crossReview')}: ${pickedStep.differentFromStep}` : ''}</small>
            {pickedStep.transitions.map(edge => <small key={edge.outcome}>{edge.label} → {template.steps.find(step => step.id === edge.targetStepId)?.title ?? t('finish')}</small>)}
          </>}
          {history.length > 0 && <><h3>{t('turns')}</h3>{history.map((turn, i) => <details key={i} open={i === history.length - 1}>
            <summary>#{i + 1}{turn.selection ? ` — ${turn.selection.runnerId} / ${turn.selection.provider ? `${turn.selection.provider} / ` : ''}${turn.selection.model ?? t('defaultModel')}` : ''}{turn.selection?.overrideDifferentConstraint ? ` — ${t('override')}` : ''}</summary>
            {turn.providerName && <small>{t('providerName')}: {turn.providerName}</small>}
            {turn.childSessionId && <small>{t('childSession')}: {turn.childSessionId}</small>}
            <p>{turn.error ? errorLabel(turn.error, t) : turn.report?.summary ?? turn.decision?.outcome ?? t('noResult')}</p>
            {turn.report?.deliverables?.map((item, index) => <p key={index}>{item}</p>)}
            {turn.report?.notes && <p>{turn.report.notes}</p>}
            {turn.decision?.feedback && <p>{turn.decision.feedback}</p>}
            {turn.logTail && <details><summary>{t('log')}</summary><pre className="sdshWfPre">{turn.logTail}</pre></details>}
          </details>)}</>}
        </section>
      </div> : <p>{t('empty')}</p>}
    </>}
  </div></main>
}
