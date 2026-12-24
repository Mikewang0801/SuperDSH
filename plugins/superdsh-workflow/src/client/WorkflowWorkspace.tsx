import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ExecutionMode, WorkflowStepDef, WorkflowTemplate } from '../types.ts'
import { serializeWorkflowYaml } from '../yaml.ts'
import { DagCanvas } from './DagCanvas.tsx'
import { errorLabel, formatElapsed, formatRunModeSummary } from './locales.ts'
import { resolveRunViewPresentation } from './selectors.ts'
import { StepEditor } from './StepEditor.tsx'
import { StepInspector } from './StepInspector.tsx'
import { isActiveRunStatus, isRetryableRun, toClientError } from './store.ts'
import type { WorkflowClientError, WorkflowClientStore } from './store.ts'

const EXECUTION_MODE_KEY = 'superdsh-workflow:execution-mode'

function readStoredMode(): ExecutionMode | null {
  try {
    const value = window.localStorage.getItem(EXECUTION_MODE_KEY)
    return value === 'provider' || value === 'simulated' ? value : null
  } catch {
    return null
  }
}

function writeStoredMode(mode: ExecutionMode): void {
  try {
    window.localStorage.setItem(EXECUTION_MODE_KEY, mode)
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
}

function resolvePreferredMode(nativeAvailable: boolean): ExecutionMode {
  if (!nativeAvailable) return 'simulated'
  return readStoredMode() === 'simulated' ? 'simulated' : 'provider'
}

function workspaceDisplayName(cwd: string, workspaces: readonly { path: string; title: string }[]): string {
  const match = workspaces.find(item => item.path === cwd)
  if (match) return match.title
  const trimmed = cwd.replace(/[\\/]+$/u, '')
  const parts = trimmed.split(/[\\/]/u)
  return parts.at(-1) || cwd
}

/** Props injected into the Workflow workspace main panel. */
export interface WorkflowWorkspaceInjected {
  readonly store: WorkflowClientStore
  readonly openChildSession: (childSessionId: string, parentSessionId?: string) => boolean
  readonly openSession: (sessionId: string) => boolean
}

export function WorkflowWorkspace({
  t,
  store,
  openChildSession,
  openSession,
}: PropsRuntime<'main'> & PropsLocale<'superdsh-workflow'> & WorkflowWorkspaceInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const state = snapshot.state
  const activeTab = snapshot.activeTab
  const startingDraft = snapshot.startingDraft

  const [creatingRun, setCreatingRun] = useState(false)
  const [templateId, setTemplateId] = useState('')
  const [draftTemplate, setDraftTemplate] = useState<WorkflowTemplate | null>(null)
  const [saveMessage, setSaveMessage] = useState<string>()
  const [selectedStepId, setSelectedStepId] = useState<string>()
  const [task, setTask] = useState('')
  const [mode, setMode] = useState<ExecutionMode>('simulated')
  const [modeInitialized, setModeInitialized] = useState(false)
  const [cwd, setCwd] = useState('')
  const [importDoc, setImportDoc] = useState('')
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<WorkflowClientError | null>(null)
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const dialogRef = useRef<HTMLDialogElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  // Initialize default mode once state loads
  useEffect(() => {
    if (!state || modeInitialized) return
    setMode(resolvePreferredMode(state.nativeExecution.available))
    setModeInitialized(true)
  }, [state, modeInitialized])

  // Auto-select latest run if none focused and not creating; isolate old run while startingDraft is in flight
  const effectiveRunId = snapshot.focusedRunId ?? state?.runs[0]?.id ?? null
  const runView = resolveRunViewPresentation(snapshot, effectiveRunId)
  const displayedRun = runView.displayedRun

  useEffect(() => {
    if (!effectiveRunId || creatingRun || startingDraft !== null || activeTab !== 'runs') return
    return store.watchRun(effectiveRunId)
  }, [effectiveRunId, creatingRun, startingDraft, activeTab, store])

  // Clear creation screen if another view focuses a run via deep link
  useEffect(() => {
    if (snapshot.focusedRunId && creatingRun) {
      setCreatingRun(false)
    }
  }, [snapshot.focusedRunId])

  // Live clock for running workflow
  const isRunning = displayedRun?.status === 'running' || startingDraft !== null
  useEffect(() => {
    if (!isRunning) return
    setNowMs(Date.now())
    const timer = setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [isRunning])

  // Dismiss status popover on outside click / Escape
  useEffect(() => {
    if (!statusPopoverOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setStatusPopoverOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStatusPopoverOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [statusPopoverOpen])

  const withBusy = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setLocalError(null)
    try {
      await work()
    } catch (cause) {
      setLocalError(toClientError(cause))
    } finally {
      setBusy(false)
    }
  }

  const changeMode = (next: ExecutionMode) => {
    setMode(next)
    writeStoredMode(next)
  }

  const handleOpenChild = (childSessionId: string, parentSessionId?: string) => {
    if (!openChildSession(childSessionId, parentSessionId)) {
      setLocalError({ code: 'child_session_unavailable' })
    }
  }

  const handleOpenSummarySession = (sessionId: string) => {
    if (!openSession(sessionId)) {
      setLocalError({ code: 'child_session_unavailable' })
    }
  }

  const baseTemplate = state?.templates.find(item => item.id === templateId) ?? state?.templates[0]
  const editableTemplate = draftTemplate && baseTemplate && draftTemplate.id === baseTemplate.id
    ? draftTemplate
    : baseTemplate
  const dirty = draftTemplate !== null

  const workspace = state?.workspaces.find(item => item.path === cwd)?.path ?? state?.workspaces[0]?.path ?? ''
  const displayedError = localError ?? snapshot.error

  const runTemplate = runView.template
  const runPickedStep = runTemplate?.steps.find(
    step => step.id === (selectedStepId ?? displayedRun?.stepId ?? runTemplate.entryStepId),
  ) ?? runTemplate?.steps[0]

  const templatePickedStep = editableTemplate?.steps.find(
    step => step.id === (selectedStepId ?? editableTemplate.entryStepId),
  ) ?? editableTemplate?.steps[0]

  const showNewRunForm = activeTab === 'runs' && startingDraft === null && (creatingRun || (!displayedRun && !effectiveRunId))

  useEffect(() => {
    if (showNewRunForm) void store.refreshState()
  }, [showNewRunForm, store])

  const handleStartNewRun = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!baseTemplate || !workspace || !task.trim() || busy || startingDraft !== null) return
    const submittedTask = task.trim()
    const submittedMode = mode === 'provider' && !state?.nativeExecution.available ? 'simulated' : mode
    setLocalError(null)
    setCreatingRun(false)
    setSelectedStepId(undefined)
    try {
      await store.startRunOptimistic(baseTemplate, {
        templateId: baseTemplate.id,
        cwd: workspace,
        task: submittedTask,
        executionMode: submittedMode,
        origin: 'workspace_panel',
      })
      setTask('')
    } catch (cause) {
      setLocalError(toClientError(cause))
      setCreatingRun(true)
    }
  }

  const handleRunAction = (method: 'pick' | 'review' | 'input' | 'cancel' | 'retry', data?: object) => {
    if (!runView.canOperateOnRun || !displayedRun) return
    void withBusy(async () => {
      await store.performRunAction(displayedRun, method, data)
      setSelectedStepId(undefined)
    })
  }

  const updateStepDraft = (nextStep: WorkflowStepDef) => {
    if (!editableTemplate) return
    setSaveMessage(undefined)
    setLocalError(null)
    setDraftTemplate({
      ...editableTemplate,
      steps: editableTemplate.steps.map(item => item.id === nextStep.id ? nextStep : item),
    })
  }

  const persistTemplate = (candidate: WorkflowTemplate, selectSaved: boolean) => {
    void withBusy(async () => {
      const saved = await store.saveTemplate(candidate)
      if (selectSaved) setTemplateId(saved.id)
      setDraftTemplate(null)
      setSaveMessage(t('templateSaved'))
    })
  }

  const removeTemplate = (id: string) => {
    void withBusy(async () => {
      await store.deleteTemplate(id)
      if (templateId === id) {
        const next = state?.templates.find(item => item.id !== id)
        setTemplateId(next?.id ?? '')
      }
      setDraftTemplate(null)
      setSelectedStepId(undefined)
      setSaveMessage(t('templateDeleted'))
    })
  }

  const exportCurrentTemplate = () => {
    if (!editableTemplate) return
    void withBusy(async () => {
      const yaml = dirty
        ? serializeWorkflowYaml(editableTemplate)
        : (await store.exportTemplate(editableTemplate.id)).document
      const url = URL.createObjectURL(new Blob([yaml], { type: 'text/yaml;charset=utf-8' }))
      const link = window.document.createElement('a')
      link.href = url
      link.download = `${editableTemplate.id}.yaml`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  const builtinTemplates = state?.templates.filter(item => item.builtin) ?? []
  const customTemplates = state?.templates.filter(item => !item.builtin) ?? []

  return (
    <main className="sdshWfRoot" data-superdsh-workflow="">
      <header className="sdshWfTopbar">
        <div className="sdshWfTopbarLeft">
          <div className="sdshWfSegmented" role="tablist" aria-label={t('title')}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'runs'}
              className="sdshWfSegBtn"
              onClick={() => { store.setActiveTab('runs'); setLocalError(null) }}
            >
              {t('tabRuns')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'templates'}
              className="sdshWfSegBtn"
              onClick={() => { store.setActiveTab('templates'); setCreatingRun(false); setSelectedStepId(undefined); setLocalError(null) }}
            >
              {t('tabTemplates')}
            </button>
          </div>
        </div>

        <div className="sdshWfTopbarRight">
          {state && state.runs.length > 0 && (
            <select
              className="sdshWfHistorySelect"
              aria-label={t('history')}
              disabled={startingDraft !== null}
              value={creatingRun || startingDraft !== null ? '' : (effectiveRunId ?? '')}
              onChange={(event) => {
                const id = event.target.value
                setLocalError(null)
                if (!id) {
                  store.setActiveTab('runs')
                  setCreatingRun(true)
                  return
                }
                setCreatingRun(false)
                setSelectedStepId(undefined)
                store.focusRun(id)
              }}
            >
              {(creatingRun || startingDraft !== null) && <option value="">{startingDraft ? t('startingRun') : t('newRun')}</option>}
              {state.runs.map(item => (
                <option key={item.id} value={item.id}>
                  {(item.summaryTitle ?? item.templateName)} · {t(item.status)}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            data-variant="primary"
            className="sdshWfNewRunBtn"
            disabled={!state || busy || startingDraft !== null}
            onClick={() => {
              store.setActiveTab('runs')
              setCreatingRun(true)
              setLocalError(null)
            }}
          >
            {t('newRunBtn')}
          </button>

          {state && (
            <div className="sdshWfStatusAnchor" ref={popoverRef}>
              <button
                type="button"
                className="sdshWfStatusBtn"
                aria-expanded={statusPopoverOpen}
                aria-label={t('statusPopoverTitle')}
                title={state.nativeExecution.available ? t('nativeReady') : t('nativeLimited')}
                onClick={() => setStatusPopoverOpen(open => !open)}
              >
                <span
                  className="sdshWfEnvDot"
                  data-ready={state.nativeExecution.available ? 'true' : 'false'}
                  aria-hidden="true"
                />
              </button>

              {statusPopoverOpen && (
                <div className="sdshWfPopover" role="dialog" aria-label={t('statusPopoverTitle')}>
                  <div className="sdshWfPopoverHead">
                    <strong>{t('statusPopoverTitle')}</strong>
                    <button
                      type="button"
                      className="sdshWfGhostBtn"
                      disabled={busy}
                      onClick={() => { void withBusy(() => store.refreshState()) }}
                    >
                      {t('reprobe')}
                    </button>
                  </div>

                  <div className="sdshWfPopoverSection">
                    <div className="sdshWfPopoverRow">
                      <span className="sdshWfEnvDot" data-ready={state.nativeExecution.available ? 'true' : 'false'} />
                      <span>{state.nativeExecution.available ? t('nativeAvailable') : errorLabel(state.nativeExecution.reason ?? 'provider_unavailable', t)}</span>
                    </div>
                    {state.nativeExecution.defaultModel && (
                      <small className="sdshWfMuted">
                        {t('defaultModel')}: {state.nativeExecution.defaultModel.provider} / {state.nativeExecution.defaultModel.model}
                      </small>
                    )}
                  </div>

                  <div className="sdshWfPopoverSection">
                    <span className="sdshWfSubLabel">{t('orchestratorRolesTitle')}</span>
                    <small className="sdshWfMuted">
                      {t('plannerRole')}:{' '}
                      {state.orchestratorRoles.planner
                        ? `${state.orchestratorRoles.planner.provider} / ${state.orchestratorRoles.planner.model}`
                        : t('roleUnconfigured')}
                    </small>
                    <small className="sdshWfMuted">
                      {t('executorRole')}:{' '}
                      {state.orchestratorRoles.executor
                        ? `${state.orchestratorRoles.executor.provider} / ${state.orchestratorRoles.executor.model}`
                        : t('roleUnconfigured')}
                    </small>
                  </div>

                  <div className="sdshWfPopoverSection">
                    <span className="sdshWfSubLabel">{t('localClis')}</span>
                    <small className="sdshWfMuted">{t('probeHint')}</small>
                    <div className="sdshWfProbeList">
                      {state.runners.map(item => (
                        <div key={item.id} className="sdshWfProbeRow">
                          <span>{item.name}</span>
                          <small className="sdshWfMuted">
                            {item.id === 'spawn'
                              ? t(state.nativeExecution.available ? 'nativeAvailable' : item.nativeRegistered ? 'nativeRegistered' : 'nativeMissing')
                              : `${t(item.executableFound ? 'available' : 'missing')} · ${t('previewOnly')}`}
                          </small>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="sdshWfBody">
        {displayedError && (
          <p className="sdshWfAlert" role="alert">
            {errorLabel(displayedError.code, t)}{displayedError.detail ? ` — ${displayedError.detail}` : ''}
          </p>
        )}

        {!state && (
          snapshot.status === 'error' ? (
            <div className="sdshWfEmptyState">
              <button type="button" disabled={busy} onClick={() => { void store.refreshState() }}>
                {t('retry')}
              </button>
            </div>
          ) : (
            <p className="sdshWfEmptyState" role="status">{t('loading')}</p>
          )
        )}

        {state && activeTab === 'runs' && (
          showNewRunForm ? (
            <section className="sdshWfNewRunWrap">
              <form className="sdshWfNewRunCard" onSubmit={handleStartNewRun}>
                <div className="sdshWfNewRunHead">
                  <h2>{t('newRun')}</h2>
                  {(displayedRun || state.runs.length > 0) && (
                    <button type="button" className="sdshWfGhostBtn" onClick={() => setCreatingRun(false)}>
                      {t('backToRun')}
                    </button>
                  )}
                </div>

                <label>
                  <span>{t('template')}</span>
                  <select
                    disabled={busy}
                    value={baseTemplate?.id ?? ''}
                    onChange={event => setTemplateId(event.target.value)}
                  >
                    {state.templates.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.steps.length} {t('stepsCount')})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>{t('task')}</span>
                  <textarea
                    required
                    rows={3}
                    maxLength={6000}
                    value={task}
                    onChange={event => setTask(event.target.value)}
                  />
                </label>

                <div className="sdshWfFormRow2">
                  <label>
                    <span>{t('workspace')}</span>
                    <select disabled={busy} value={workspace} onChange={event => setCwd(event.target.value)}>
                      {!workspace && <option value="">—</option>}
                      {state.workspaces.map(item => <option key={item.id} value={item.path}>{item.title}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>{t('mode')}</span>
                    <select
                      disabled={busy}
                      value={mode}
                      onChange={event => changeMode(event.target.value === 'provider' ? 'provider' : 'simulated')}
                    >
                      <option value="provider" disabled={!state.nativeExecution.available}>{t('provider')}</option>
                      <option value="simulated">{t('simulated')}</option>
                    </select>
                  </label>
                </div>

                <small className="sdshWfModeHint">
                  {mode === 'provider' ? t('modeHintProvider') : t('modeHintSimulated')}
                </small>
                {!state.nativeExecution.available && (
                  <small className="sdshWfMuted">{errorLabel(state.nativeExecution.reason ?? 'provider_unavailable', t)}</small>
                )}
                {!workspace && <small className="sdshWfMuted">{t('workspaceHint')}</small>}

                <div className="sdshWfNewRunFoot">
                  <button
                    type="submit"
                    data-variant="primary"
                    disabled={busy || !baseTemplate || !task.trim() || !workspace || (mode === 'provider' && !state.nativeExecution.available)}
                  >
                    {t(mode === 'provider' ? 'startProvider' : 'start')}
                  </button>
                </div>
              </form>
            </section>
          ) : (
            runTemplate ? (
              <div className="sdshWfRunLayout">
                <div className="sdshWfRunHeader">
                  <div className="sdshWfRunHeaderMain">
                    <span
                      className="sdshWfStatusDot"
                      data-status={runView.status}
                      aria-hidden="true"
                    />
                    <strong className="sdshWfRunTitle" title={runView.title}>
                      {runView.title || runTemplate.name}
                    </strong>
                    <span className="sdshWfPill">
                      {workspaceDisplayName(runView.cwd, state.workspaces)}
                    </span>
                    <span
                      className="sdshWfPill"
                      title={formatRunModeSummary(runView.mode, t)}
                    >
                      {t(runView.mode)}
                    </span>
                    <span className="sdshWfRunClock">
                      {runView.clockStartMs !== undefined
                        ? formatElapsed((runView.clockEndMs ?? nowMs) - runView.clockStartMs)
                        : ''}
                    </span>
                  </div>

                  <div className="sdshWfRunHeaderActions">
                    {runView.canOperateOnRun && displayedRun?.sessionId && (
                      <button
                        type="button"
                        className="sdshWfGhostBtn"
                        onClick={() => handleOpenSummarySession(displayedRun.sessionId!)}
                      >
                        {t('openSummarySession')}
                      </button>
                    )}
                    {runView.canOperateOnRun && displayedRun && isRetryableRun(displayedRun) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRunAction('retry')}
                      >
                        {t('retry')}
                      </button>
                    )}
                    {runView.canOperateOnRun && displayedRun && isActiveRunStatus(displayedRun.status) && (
                      <button
                        type="button"
                        data-variant="danger"
                        disabled={busy}
                        onClick={() => handleRunAction('cancel')}
                      >
                        {t('cancel')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="sdshWfRunGrid">
                  <DagCanvas
                    key={runTemplate.id}
                    template={runTemplate}
                    run={displayedRun}
                    orchestratorRoles={state.orchestratorRoles}
                    selected={runPickedStep?.id}
                    onSelect={setSelectedStepId}
                    t={t}
                  />
                  <StepInspector
                    template={runTemplate}
                    run={displayedRun}
                    startingDraft={startingDraft}
                    selectedStep={runPickedStep}
                    state={state}
                    busy={busy}
                    nowMs={nowMs}
                    onAction={handleRunAction}
                    onOpenChildSession={handleOpenChild}
                    t={t}
                  />
                </div>
              </div>
            ) : (
              <p className="sdshWfEmptyState" role="status">{t('loading')}</p>
            )
          )
        )}

        {state && activeTab === 'templates' && (
          <div className="sdshWfTemplateGrid">
            <aside className="sdshWfTemplateRail" aria-label={t('tabTemplates')}>
              <div className="sdshWfTemplateRailActions">
                <button type="button" disabled={busy} onClick={() => dialogRef.current?.showModal()}>
                  {t('importFlow')}
                </button>
                <button type="button" disabled={busy || !editableTemplate} onClick={exportCurrentTemplate}>
                  {t('exportFlow')}
                </button>
              </div>

              {builtinTemplates.length > 0 && (
                <div className="sdshWfTemplateGroup">
                  <span className="sdshWfSubLabel">{t('builtinTemplates')}</span>
                  {builtinTemplates.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className="sdshWfTemplateItem"
                      aria-current={editableTemplate?.id === item.id ? 'true' : undefined}
                      onClick={() => {
                        setTemplateId(item.id)
                        setDraftTemplate(null)
                        setSaveMessage(undefined)
                        setSelectedStepId(undefined)
                      }}
                    >
                      <span className="sdshWfTemplateName">{item.name}</span>
                      <small className="sdshWfMuted">{item.steps.length} {t('stepsCount')}</small>
                    </button>
                  ))}
                </div>
              )}

              {customTemplates.length > 0 && (
                <div className="sdshWfTemplateGroup">
                  <span className="sdshWfSubLabel">{t('customTemplates')}</span>
                  {customTemplates.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className="sdshWfTemplateItem"
                      aria-current={editableTemplate?.id === item.id ? 'true' : undefined}
                      onClick={() => {
                        setTemplateId(item.id)
                        setDraftTemplate(null)
                        setSaveMessage(undefined)
                        setSelectedStepId(undefined)
                      }}
                    >
                      <span className="sdshWfTemplateName">{item.name}</span>
                      <small className="sdshWfMuted">{item.steps.length} {t('stepsCount')}</small>
                    </button>
                  ))}
                </div>
              )}
            </aside>

            {editableTemplate ? (
              <>
                <DagCanvas
                  key={`tpl:${editableTemplate.id}`}
                  template={editableTemplate}
                  orchestratorRoles={state.orchestratorRoles}
                  selected={templatePickedStep?.id}
                  allowShowAllReturns
                  onSelect={setSelectedStepId}
                  t={t}
                />

                <section className="sdshWfInspectorCard" aria-label={t('editStep')}>
                  {templatePickedStep && (
                    <StepEditor
                      template={editableTemplate}
                      step={templatePickedStep}
                      dirty={dirty}
                      readOnly={false}
                      busy={busy}
                      orchestratorRoles={state.orchestratorRoles}
                      runners={state.runners}
                      nativeDefaultModel={state.nativeExecution.defaultModel}
                      saveMessage={saveMessage}
                      onChangeStep={updateStepDraft}
                      onSaveExisting={() => persistTemplate(editableTemplate, false)}
                      onSaveAs={(id, name) => persistTemplate({ ...editableTemplate, id, name, builtin: false }, true)}
                      onDiscard={() => { setDraftTemplate(null); setSaveMessage(undefined); setLocalError(null) }}
                      onDeleteTemplate={() => removeTemplate(editableTemplate.id)}
                      onSwitchToEditor={() => {}}
                      t={t}
                    />
                  )}
                </section>
              </>
            ) : (
              <p className="sdshWfEmptyState">{t('empty')}</p>
            )}
          </div>
        )}
      </div>

      <dialog ref={dialogRef} onClose={() => setImportDoc('')}>
        <form
          className="sdshWfForm"
          onSubmit={(event) => {
            event.preventDefault()
            void withBusy(async () => {
              const saved = await store.importTemplate(importDoc)
              setTemplateId(saved.id)
              setDraftTemplate(null)
              setSaveMessage(t('templateSaved'))
              setSelectedStepId(undefined)
              dialogRef.current?.close()
            })
          }}
        >
          <label>
            <span>{t('document')}</span>
            <textarea
              required
              rows={10}
              maxLength={500_000}
              value={importDoc}
              onChange={event => setImportDoc(event.target.value)}
            />
          </label>
          {localError && (
            <p className="sdshWfAlert" role="alert">
              {errorLabel(localError.code, t)}{localError.detail ? ` — ${localError.detail}` : ''}
            </p>
          )}
          <div className="sdshWfActionRow">
            <button type="button" disabled={busy} onClick={() => dialogRef.current?.close()}>{t('close')}</button>
            <button type="submit" data-variant="primary" disabled={busy || !importDoc.trim()}>{t('importFlow')}</button>
          </div>
        </form>
      </dialog>
    </main>
  )
}
