import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_TEMPLATES } from '../src/templates.ts'
import type {
  RunSummary,
  WorkflowRun,
  WorkflowStatePayload,
  WorkflowSuggestion,
  WorkflowTemplate,
} from '../src/types.ts'
import type { WorkflowApiClient } from '../src/client/api.ts'
import { computeDagLayout, PILL_H, shouldShowRoutedEdge } from '../src/client/dag-layout.ts'
import { en, errorLabel, formatElapsed, formatRunModeSummary, zh } from '../src/client/locales.ts'
import {
  getNavBadgeState,
  getSidebarRowView,
  isRunDetailStale,
  resolveChatRunCardState,
  resolveRunViewPresentation,
  selectCommandSuggestion,
  selectDockState,
  selectTurnTailItems,
} from '../src/client/selectors.ts'
import { summarizeRun, WorkflowClientStore } from '../src/client/store.ts'
import type { EventSourceLike, MessageEventLike } from '../src/client/store.ts'

const tZh = (key: keyof typeof zh) => zh[key]
const tEn = (key: keyof typeof en) => en[key]

function makeRun(overrides: Partial<WorkflowRun> = {}): WorkflowRun {
  const template = structuredClone(BUILTIN_TEMPLATES[0]!)
  return {
    id: 'run-1',
    template,
    cwd: 'D:\\repo',
    task: 'Implement v3 frontend',
    executionMode: 'simulated',
    status: 'running',
    stepId: template.steps[0]!.id,
    revision: 1,
    createdAt: 1_000,
    updatedAt: 5_000,
    turns: [{ stepId: template.steps[0]!.id, executionMode: 'simulated', startedAt: 1_000 }],
    retries: {},
    sessionId: 'sess-1',
    origin: 'workspace_panel',
    summaryTitle: '工作流 · Implement v3 frontend',
    ...overrides,
  }
}

function makeSuggestion(overrides: Partial<WorkflowSuggestion> = {}): WorkflowSuggestion {
  const template = BUILTIN_TEMPLATES[0]!
  return {
    id: 'sug-1',
    sessionId: 'sess-chat',
    cwd: 'D:\\repo',
    templateId: template.id,
    templateName: template.name,
    title: 'Implement v3 frontend',
    task: 'Implement v3 frontend',
    executionMode: 'simulated',
    status: 'pending',
    source: 'agent_tool',
    turn: 2,
    createdAt: 2_000,
    updatedAt: 2_000,
    stepsPreview: template.steps.map(step => ({
      id: step.id,
      title: step.title,
      agentPolicy: step.agentPolicy,
      reviewGate: step.reviewGate,
    })),
    ...overrides,
  }
}

function makeState(overrides: Partial<WorkflowStatePayload> = {}): WorkflowStatePayload {
  return {
    orchestratorRoles: { available: false },
    templates: [...structuredClone(BUILTIN_TEMPLATES)],
    runs: [],
    suggestions: [],
    workspaces: [{ id: 'ws-1', title: 'SuperDSH', path: 'D:\\repo' }],
    runners: [],
    nativeExecution: { available: true, defaultModel: { provider: 'deepseek', model: 'deepseek-chat' } },
    ...overrides,
  }
}

class FakeEventSource implements EventSourceLike {
  onopen: ((event: unknown) => void) | null = null
  onmessage: ((event: MessageEventLike) => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  readonly listeners = new Map<string, Set<(event: MessageEventLike) => void>>()
  closed = false

  addEventListener(type: string, listener: (event: MessageEventLike) => void): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
  }

  emitNamed(type: string, payload: unknown): void {
    const event: MessageEventLike = { data: JSON.stringify(payload) }
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }

  close(): void {
    this.closed = true
  }
}

function createFakeClient(overrides: Partial<WorkflowApiClient> = {}): WorkflowApiClient {
  const notImplemented = () => Promise.reject(new Error('not_implemented'))
  return {
    state: overrides.state ?? (async () => makeState()),
    run: overrides.run ?? notImplemented,
    sessionStatus: overrides.sessionStatus ?? notImplemented,
    probe: overrides.probe ?? (async () => []),
    exportFlow: overrides.exportFlow ?? notImplemented,
    importFlow: overrides.importFlow ?? notImplemented,
    saveTemplate: overrides.saveTemplate ?? notImplemented,
    deleteTemplate: overrides.deleteTemplate ?? notImplemented,
    start: overrides.start ?? notImplemented,
    startSuggestion: overrides.startSuggestion ?? notImplemented,
    dismissSuggestion: overrides.dismissSuggestion ?? notImplemented,
    action: overrides.action ?? notImplemented,
  }
}

test('shouldShowRoutedEdge hides untriggered return edges by default and reveals on hover, selection, retry, or toggle', () => {
  const template = BUILTIN_TEMPLATES[0]!
  const layout = computeDagLayout(template)
  const returnEdge = layout.routedEdges.find(edge => edge.edge.isReturn)
  assert.ok(returnEdge, 'builtin template should have a return edge')

  assert.equal(shouldShowRoutedEdge(returnEdge, {}), false)
  assert.equal(shouldShowRoutedEdge(returnEdge, { selectedStepId: 'unrelated-step' }), false)
  assert.equal(shouldShowRoutedEdge(returnEdge, { hoveredStepId: returnEdge.step.id }), true)
  assert.equal(shouldShowRoutedEdge(returnEdge, { hoveredStepId: returnEdge.edge.targetStepId }), true)
  assert.equal(shouldShowRoutedEdge(returnEdge, { selectedStepId: returnEdge.step.id }), true)
  assert.equal(shouldShowRoutedEdge(returnEdge, { showAllReturnEdges: true }), true)
  assert.equal(shouldShowRoutedEdge({ ...returnEdge, usedRetries: 1 }, {}), true)
})

test('computeDagLayout keeps compact v3 node layout free of pill overlaps and crossings', () => {
  for (const template of BUILTIN_TEMPLATES) {
    const layout = computeDagLayout(template)
    for (let i = 0; i < layout.routedEdges.length; i++) {
      const a = layout.routedEdges[i]!
      const aLeft = a.laneX - a.pillWidth / 2
      const aRight = a.laneX + a.pillWidth / 2
      const aTop = a.labelY - PILL_H / 2
      const aBottom = a.labelY + PILL_H / 2
      assert.ok(aLeft >= 0 && aRight <= layout.width && aTop >= 0 && aBottom <= layout.height)
      for (let j = i + 1; j < layout.routedEdges.length; j++) {
        const b = layout.routedEdges[j]!
        const bLeft = b.laneX - b.pillWidth / 2
        const bRight = b.laneX + b.pillWidth / 2
        const bTop = b.labelY - PILL_H / 2
        const bBottom = b.labelY + PILL_H / 2
        assert.equal(aLeft < bRight && aRight > bLeft && aTop < bBottom && aBottom > bTop, false)
      }
    }
  }
})

test('locales cover all zh/en keys, deduplicate simulated summary, and format v3 errors', () => {
  const enKeys = Object.keys(en).sort()
  const zhKeys = Object.keys(zh).sort()
  assert.deepEqual(zhKeys, enKeys)
  assert.equal(formatRunModeSummary('simulated', tZh), zh.preview)
  assert.equal(formatRunModeSummary('simulated', tEn), en.preview)
  assert.equal(errorLabel('suggestion_not_pending', tZh), zh.suggestionNotPendingError)
  assert.equal(errorLabel('suggestion_not_found', tEn), en.suggestionNotFoundError)
  assert.equal(errorLabel('suggestion_template_changed', tZh), zh.suggestionTemplateChangedError)
  assert.equal(errorLabel('suggestion_template_changed', tEn), en.suggestionTemplateChangedError)
  assert.equal(errorLabel('start_in_progress', tEn), en.startInProgressError)
  assert.equal(errorLabel('session_not_found', tEn), en.sessionNotFoundError)
  assert.equal(errorLabel('event_stream_limit', tZh), zh.eventStreamLimitError)
  assert.equal(formatElapsed(65_000), '01:05')
  assert.equal(formatElapsed(3_661_000), '01:01:01')
})

test('WorkflowClientStore indexes sessions, handles named SSE workflow events, and focuses runs', async () => {
  const run1 = makeRun({ id: 'run-a', status: 'waiting_review', sessionId: 'sess-a' })
  const run2 = makeRun({ id: 'run-b', status: 'running', sessionId: 'sess-b' })
  const sug1 = makeSuggestion({ id: 'sug-a', sessionId: 'sess-chat', status: 'pending' })
  let stateCalls = 0
  let runCalls = 0
  const sse = new FakeEventSource()

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => {
        stateCalls += 1
        return makeState({ runs: [summarizeRun(run1), summarizeRun(run2)], suggestions: [sug1] })
      },
      run: async (id) => {
        runCalls += 1
        return id === 'run-a' ? { ...run1, revision: 2 } : run2
      },
    }),
    createEventSource: () => sse,
    pollIntervalMs: 60_000,
  })

  const unsubscribe = store.subscribe(() => {})
  await store.refreshState()

  const snap = store.getSnapshot()
  assert.equal(snap.status, 'ready')
  assert.equal(snap.activeCount, 2)
  assert.equal(snap.attentionCount, 1)
  assert.equal(snap.runsBySession['sess-a']?.length, 1)
  assert.equal(snap.suggestionsBySession['sess-chat']?.length, 1)

  store.focusRun('run-a')
  assert.equal(store.getSnapshot().activeTab, 'runs')
  assert.equal(store.getSnapshot().focusedRunId, 'run-a')

  // Emit named SSE event 'workflow' (matching backend routes.ts)
  const beforeStateCalls = stateCalls
  const beforeRunCalls = runCalls
  sse.emitNamed('workflow', { kind: 'run', runId: 'run-a', sessionId: 'sess-a' })
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(stateCalls > beforeStateCalls)
  assert.ok(runCalls > beforeRunCalls)

  unsubscribe()
  assert.equal(sse.closed, true)
  store.dispose()
})

test('startRunOptimistic switches immediately to Run view before API resolves and rolls back on failure', async () => {
  const template: WorkflowTemplate = structuredClone(BUILTIN_TEMPLATES[0]!)
  let resolveStart!: (run: WorkflowRun) => void
  let rejectStart!: (error: Error) => void

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState(),
      start: () => new Promise<WorkflowRun>((resolve, reject) => {
        resolveStart = resolve
        rejectStart = reject
      }),
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })
  await store.refreshState()
  store.setActiveTab('templates')

  const pending = store.startRunOptimistic(template, {
    templateId: template.id,
    cwd: 'D:\\repo',
    task: 'Instant transition test',
    executionMode: 'simulated',
    origin: 'workspace_panel',
  })

  // Immediately before server resolves, activeTab is 'runs' and startingDraft is populated
  const mid = store.getSnapshot()
  assert.equal(mid.activeTab, 'runs')
  assert.equal(mid.startingDraft?.task, 'Instant transition test')
  assert.equal(mid.startingDraft?.template.id, template.id)

  const created = makeRun({ id: 'run-new', task: 'Instant transition test' })
  resolveStart(created)
  await pending

  const after = store.getSnapshot()
  assert.equal(after.startingDraft, null)
  assert.equal(after.focusedRunId, 'run-new')
  assert.equal(after.runsById['run-new']?.id, 'run-new')

  // Failure path clears startingDraft cleanly
  const failing = store.startRunOptimistic(template, {
    templateId: template.id,
    cwd: 'D:\\repo',
    task: 'Will fail',
    executionMode: 'simulated',
  })
  assert.equal(store.getSnapshot().startingDraft?.task, 'Will fail')
  rejectStart(new Error('workspace_not_authorized'))
  await assert.rejects(failing, /workspace_not_authorized/u)
  assert.equal(store.getSnapshot().startingDraft, null)
  store.dispose()
})

test('suggestions never auto-start on load, evolve in-place on explicit start, and handle stale_run_revision', async () => {
  const suggestion = makeSuggestion({ id: 'sug-manual', status: 'pending' })
  const startedRun = makeRun({ id: 'run-from-sug', status: 'waiting_review', sessionId: suggestion.sessionId, origin: 'chat', suggestionId: suggestion.id, revision: 1 })
  const freshRun = { ...startedRun, revision: 3, status: 'completed' as const }
  let startCalls = 0
  let startSuggestionCalls = 0
  let fetchRunCalls = 0

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState({ suggestions: [suggestion] }),
      start: async () => { startCalls += 1; return startedRun },
      startSuggestion: async (id) => {
        startSuggestionCalls += 1
        assert.equal(id, suggestion.id)
        return {
          suggestion: { ...suggestion, status: 'started', runId: startedRun.id },
          run: startedRun,
        }
      },
      dismissSuggestion: async (id) => ({ ...suggestion, id, status: 'dismissed' }),
      action: async () => { throw new Error('stale_run_revision') },
      run: async () => { fetchRunCalls += 1; return freshRun },
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })

  await store.refreshState()
  // Zero auto-execution on load
  assert.equal(startCalls, 0)
  assert.equal(startSuggestionCalls, 0)
  assert.equal(store.getSnapshot().suggestionsBySession[suggestion.sessionId]?.[0]?.status, 'pending')

  // Explicit start evolves suggestion and inserts run
  await store.startSuggestion(suggestion.id, 'simulated')
  assert.equal(startSuggestionCalls, 1)
  assert.equal(store.getSnapshot().suggestionsBySession[suggestion.sessionId]?.[0]?.status, 'started')
  assert.equal(store.getSnapshot().suggestionsBySession[suggestion.sessionId]?.[0]?.runId, startedRun.id)
  assert.equal(store.getSnapshot().runsById[startedRun.id]?.status, 'waiting_review')

  // Stale revision action triggers automatic refresh of latest run
  await assert.rejects(store.performRunAction(startedRun, 'review', { outcome: 'pass' }), /stale_run_revision/u)
  assert.equal(fetchRunCalls, 1)
  assert.equal(store.getSnapshot().runsById[startedRun.id]?.revision, 3)
  assert.equal(store.getSnapshot().runsById[startedRun.id]?.status, 'completed')

  store.dispose()
})

test('chat card selectors enforce anti-duplication across commandview, turnTail, and dock', () => {
  const cmdSuggestion = makeSuggestion({ id: 'sug-cmd', sessionId: 's1', commandId: 'cmd-1', turn: 2, source: 'slash_command' })
  const turnSuggestion = makeSuggestion({ id: 'sug-turn', sessionId: 's1', commandId: undefined, turn: 2, source: 'agent_tool' })
  const unanchoredSuggestion = makeSuggestion({ id: 'sug-loose', sessionId: 's2', commandId: undefined, turn: undefined, source: 'agent_tool' })
  const summaryRun: RunSummary = summarizeRun(makeRun({ id: 'run-sum', sessionId: 's-sum', origin: 'workspace_panel', status: 'running' }))

  const snapshot = {
    runsBySession: { 's-sum': [summaryRun] },
    suggestionsBySession: {
      s1: [cmdSuggestion, turnSuggestion],
      s2: [unanchoredSuggestion],
    },
  }

  // Slash-command suggestion mounts ONLY in commandview, NOT turnTail
  assert.equal(selectCommandSuggestion(snapshot, 's1', 'cmd-1')?.id, 'sug-cmd')
  const turn2 = selectTurnTailItems(snapshot, 's1', 2)
  assert.deepEqual(turn2.suggestions.map(item => item.id), ['sug-turn'])
  assert.equal(selectDockState(snapshot, 's1').unanchoredSuggestion, undefined)

  // Unanchored pending suggestion falls back to dock
  assert.equal(selectDockState(snapshot, 's2').unanchoredSuggestion?.id, 'sug-loose')

  // Workspace-panel summary session mounts its live run card on turn 1 and active dock bar
  const sumTurn1 = selectTurnTailItems(snapshot, 's-sum', 1)
  assert.deepEqual(sumTurn1.runs.map(item => item.id), ['run-sum'])
  assert.equal(selectDockState(snapshot, 's-sum').activeRun?.id, 'run-sum')
})

test('sidebar selectors compute leading/trailing/hover views and nav badge tones accurately', () => {
  const runningSummary = summarizeRun(makeRun({ id: 'r1', sessionId: 's-run', status: 'running', createdAt: 1_000, updatedAt: 5_000 }))
  const reviewSummary = summarizeRun(makeRun({ id: 'r2', sessionId: 's-rev', status: 'waiting_review', createdAt: 1_000, updatedAt: 9_000 }))
  const doneSummary = summarizeRun(makeRun({ id: 'r3', sessionId: 's-done', status: 'completed', createdAt: 1_000, updatedAt: 11_000 }))

  const snapshot = {
    runsBySession: {
      's-run': [runningSummary],
      's-rev': [reviewSummary],
      's-done': [doneSummary],
    },
    suggestionsBySession: {},
  }

  const runRow = getSidebarRowView(snapshot, 's-run', tZh, 7_000)
  assert.equal(runRow?.tone, 'running')
  assert.equal(runRow?.badgeText, `1/${runningSummary.totalSteps}`)
  assert.ok(runRow?.stepLine.startsWith('01/'))

  const revRow = getSidebarRowView(snapshot, 's-rev', tZh, 9_000)
  assert.equal(revRow?.tone, 'warn')
  assert.equal(revRow?.badgeText, zh.sidebarBadgeReview)

  const doneRow = getSidebarRowView(snapshot, 's-done', tEn, 11_000)
  assert.equal(doneRow?.tone, 'done')
  assert.equal(doneRow?.badgeText, en.sidebarBadgeDone)

  assert.equal(getSidebarRowView(snapshot, 's-none', tZh, 11_000), null)

  assert.deepEqual(getNavBadgeState({ activeCount: 0, attentionCount: 0 }), {
    visible: false, count: 0, label: '', tone: 'running',
  })
  assert.deepEqual(getNavBadgeState({ activeCount: 2, attentionCount: 0 }), {
    visible: true, count: 2, label: '2', tone: 'running',
  })
  assert.deepEqual(getNavBadgeState({ activeCount: 3, attentionCount: 1 }), {
    visible: true, count: 3, label: '3', tone: 'warn',
  })
  assert.equal(getNavBadgeState({ activeCount: 120, attentionCount: 0 }).label, '99+')
})

test('SSE reconnect while idle resyncs global state, watched sessions, and watched runs', async () => {
  const sources: FakeEventSource[] = []
  let serverSuggestions: WorkflowSuggestion[] = []
  let serverRun = makeRun({ id: 'run-idle', status: 'waiting_review', sessionId: 'sess-watch', revision: 1, updatedAt: 2_000 })
  let stateCalls = 0
  let sessionCalls = 0
  let runCalls = 0

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => {
        stateCalls += 1
        return makeState({ runs: [summarizeRun(serverRun)], suggestions: [...serverSuggestions] })
      },
      sessionStatus: async (sessionId) => {
        sessionCalls += 1
        assert.equal(sessionId, 'sess-watch')
        return { runs: [summarizeRun(serverRun)], suggestions: [...serverSuggestions] }
      },
      run: async () => {
        runCalls += 1
        return structuredClone(serverRun)
      },
    }),
    createEventSource: () => {
      const es = new FakeEventSource()
      sources.push(es)
      return es
    },
    reconnectDelaysMs: [5],
    pollIntervalMs: 60_000,
  })

  const unsub = store.subscribe(() => {})
  const unwatchSess = store.watchSession('sess-watch')
  const unwatchRun = store.watchRun('run-idle')
  await new Promise(resolve => setTimeout(resolve, 15))

  assert.equal(sources.length, 1)
  sources[0]!.onopen?.({} as Event)
  await new Promise(resolve => setTimeout(resolve, 10))
  const stateBefore = stateCalls
  const sessionBefore = sessionCalls
  const runBefore = runCalls

  // Disconnect while completely idle (0 running runs, no fallback polling)
  sources[0]!.onerror?.({} as Event)
  assert.equal(sources[0]!.closed, true)

  // Changes occur while disconnected
  const missedSuggestion = makeSuggestion({ id: 'sug-missed', sessionId: 'sess-watch', updatedAt: 9_000 })
  serverSuggestions = [missedSuggestion]
  serverRun = { ...serverRun, status: 'completed', revision: 2, updatedAt: 9_500 }

  // Wait for reconnect timer to open a second EventSource
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(sources.length, 2)

  // Reconnect onopen triggers full resync
  sources[1]!.onopen?.({} as Event)
  await new Promise(resolve => setTimeout(resolve, 20))

  assert.ok(stateCalls > stateBefore, 'reconnect should resync global state')
  assert.ok(sessionCalls > sessionBefore, 'reconnect should resync watched session')
  assert.ok(runCalls > runBefore, 'reconnect should resync watched run')
  assert.equal(store.getSnapshot().suggestionsBySession['sess-watch']?.[0]?.id, 'sug-missed')
  assert.equal(store.getSnapshot().runsById['run-idle']?.status, 'completed')

  unwatchRun()
  unwatchSess()
  unsub()
  store.dispose()
})

test('watchSession fetches GET /session/status independently so old sessions outside global cap keep cards live', async () => {
  const oldSuggestion = makeSuggestion({ id: 'sug-old-sess', sessionId: 'sess-old', status: 'pending', updatedAt: 1_500 })
  const oldRun = makeRun({ id: 'run-old-sess', sessionId: 'sess-old', status: 'waiting_input', origin: 'chat', updatedAt: 1_600 })
  let sessionStatusCalls = 0

  const store = new WorkflowClientStore({
    client: createFakeClient({
      // Global state omits sess-old (simulating global 100-run / 200-suggestion truncation)
      state: async () => makeState({ runs: [], suggestions: [] }),
      sessionStatus: async (sessionId) => {
        sessionStatusCalls += 1
        assert.equal(sessionId, 'sess-old')
        return { runs: [summarizeRun(oldRun)], suggestions: [oldSuggestion] }
      },
      dismissSuggestion: async (id) => ({ ...oldSuggestion, id, status: 'dismissed', updatedAt: 2_000 }),
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })

  await store.refreshState()
  assert.equal(store.getSnapshot().suggestionsBySession['sess-old'], undefined)

  // Multiple chat slots watching the same session coalesce to a single GET /session/status
  const w1 = store.watchSession('sess-old')
  const w2 = store.watchSession('sess-old')
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(sessionStatusCalls, 1)
  assert.equal(store.getSnapshot().suggestionsBySession['sess-old']?.[0]?.id, 'sug-old-sess')
  assert.equal(store.getSnapshot().runsBySession['sess-old']?.[0]?.id, 'run-old-sess')
  assert.equal(store.getSnapshot().activeCount, 1)
  assert.equal(store.getSnapshot().attentionCount, 1)

  // Local mutation updates session overlay immediately even though global state didn't contain it
  await store.dismissSuggestion('sug-old-sess')
  assert.equal(store.getSnapshot().suggestionsBySession['sess-old']?.[0]?.status, 'dismissed')

  w1()
  w2()
  store.dispose()
})

test('starting a new run while an old run is focused isolates old run display/actions and blocks concurrent second start', async () => {
  const oldTemplate: WorkflowTemplate = structuredClone(BUILTIN_TEMPLATES[0]!)
  const newTemplate: WorkflowTemplate = structuredClone(BUILTIN_TEMPLATES[1]!)
  const oldRun = makeRun({
    id: 'run-old',
    template: oldTemplate,
    status: 'waiting_review',
    sessionId: 'sess-old',
    task: 'Existing task',
    summaryTitle: '工作流 · Existing task',
  })
  let resolveStart!: (run: WorkflowRun) => void
  let rejectStart!: (error: Error) => void

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState({ runs: [summarizeRun(oldRun)] }),
      run: async () => oldRun,
      start: () => new Promise<WorkflowRun>((resolve, reject) => {
        resolveStart = resolve
        rejectStart = reject
      }),
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })

  await store.refreshState()
  store.focusRun('run-old')
  await new Promise(resolve => setTimeout(resolve, 15))

  const beforeView = resolveRunViewPresentation(store.getSnapshot(), store.getSnapshot().focusedRunId)
  assert.equal(beforeView.isStarting, false)
  assert.equal(beforeView.displayedRun?.id, 'run-old')
  assert.equal(beforeView.canOperateOnRun, true)

  // Start a new run with a different template while run-old is still focused
  const firstStart = store.startRunOptimistic(newTemplate, {
    templateId: newTemplate.id,
    cwd: 'D:\\repo',
    task: 'Brand new task',
    executionMode: 'simulated',
    origin: 'workspace_panel',
  })

  // While POST /runs/start is pending, old run is completely isolated from canvas/inspector/actions
  const duringView = resolveRunViewPresentation(store.getSnapshot(), store.getSnapshot().focusedRunId)
  assert.equal(duringView.isStarting, true)
  assert.equal(duringView.template?.id, newTemplate.id)
  assert.equal(duringView.title, 'Brand new task')
  assert.equal(duringView.displayedRun, undefined)
  assert.equal(duringView.canOperateOnRun, false)

  // Second concurrent start is rejected and does NOT clobber startingDraft
  await assert.rejects(
    store.startRunOptimistic(oldTemplate, {
      templateId: oldTemplate.id,
      cwd: 'D:\\repo',
      task: 'Conflicting second start',
      executionMode: 'simulated',
    }),
    /start_in_progress/u,
  )
  assert.equal(store.getSnapshot().startingDraft?.task, 'Brand new task')

  // focusRun during startingDraft is ignored so it cannot leak the old run back in
  store.focusRun('run-old')
  assert.equal(store.getSnapshot().startingDraft?.task, 'Brand new task')

  // Failure cleanly clears startingDraft and restores ability to recover old run or retry
  rejectStart(new Error('workspace_busy'))
  await assert.rejects(firstStart, /workspace_busy/u)
  const afterFailView = resolveRunViewPresentation(store.getSnapshot(), store.getSnapshot().focusedRunId)
  assert.equal(afterFailView.isStarting, false)
  assert.equal(afterFailView.displayedRun?.id, 'run-old')
  assert.equal(afterFailView.canOperateOnRun, true)

  // Retry succeeds and atomically transitions to the newly created run
  const retryStart = store.startRunOptimistic(newTemplate, {
    templateId: newTemplate.id,
    cwd: 'D:\\repo',
    task: 'Brand new task',
    executionMode: 'simulated',
    origin: 'workspace_panel',
  })
  const created = makeRun({
    id: 'run-brand-new',
    template: newTemplate,
    task: 'Brand new task',
    summaryTitle: '工作流 · Brand new task',
    status: 'waiting_pick',
    sessionId: 'sess-new',
  })
  resolveStart(created)
  await retryStart

  const afterSuccessView = resolveRunViewPresentation(store.getSnapshot(), store.getSnapshot().focusedRunId)
  assert.equal(afterSuccessView.isStarting, false)
  assert.equal(afterSuccessView.displayedRun?.id, 'run-brand-new')
  assert.equal(afterSuccessView.template?.id, newTemplate.id)
  assert.equal(afterSuccessView.canOperateOnRun, true)
  store.dispose()
})

test('returning to a session left before SSE disconnect revalidates run detail, pauses stale form while loading, and submits current revision without 409', async () => {
  const sources: FakeEventSource[] = []
  const template = structuredClone(BUILTIN_TEMPLATES[0]!)
  const reviewStepId = template.steps[0]!.id
  const acceptStepId = template.steps.at(-1)!.id
  let serverRun = makeRun({
    id: 'run-reenter',
    template,
    sessionId: 'sess-reenter',
    status: 'waiting_review',
    stepId: reviewStepId,
    revision: 10,
    updatedAt: 5_000,
  })
  let runFetchCount = 0
  let holdNextRunFetch = false
  let releaseHeldRunFetch!: (run: WorkflowRun) => void
  const submittedRevisions: number[] = []

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState({ runs: [] }),
      sessionStatus: async () => ({ runs: [summarizeRun(serverRun)], suggestions: [] }),
      run: async () => {
        runFetchCount += 1
        if (holdNextRunFetch) {
          holdNextRunFetch = false
          return new Promise<WorkflowRun>((resolve) => {
            releaseHeldRunFetch = resolve
          })
        }
        return structuredClone(serverRun)
      },
      action: async (method, run, _signal, _data) => {
        assert.equal(method, 'input')
        submittedRevisions.push(run.revision)
        if (run.revision !== serverRun.revision) throw new Error('stale_run_revision')
        serverRun = { ...serverRun, status: 'completed', revision: serverRun.revision + 1, updatedAt: 9_000 }
        return structuredClone(serverRun)
      },
    }),
    createEventSource: () => {
      const es = new FakeEventSource()
      sources.push(es)
      return es
    },
    reconnectDelaysMs: [5],
    pollIntervalMs: 60_000,
  })

  const unsub = store.subscribe(() => {})
  sources[0]!.onopen?.({} as Event)

  // First visit: multiple co-mounted slots dedupe GET /run to 1 call
  const unwatchSess1 = store.watchSession('sess-reenter')
  const unwatchRun1a = store.watchRun('run-reenter')
  const unwatchRun1b = store.watchRun('run-reenter')
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(runFetchCount, 1)
  assert.equal(store.getSnapshot().runsById['run-reenter']?.revision, 10)
  assert.equal(store.getSnapshot().runsById['run-reenter']?.status, 'waiting_review')

  // Leave session completely before SSE disconnects
  unwatchRun1a()
  unwatchRun1b()
  unwatchSess1()

  // Disconnect and advance server run while away
  sources[0]!.onerror?.({} as Event)
  serverRun = {
    ...serverRun,
    status: 'waiting_input',
    stepId: acceptStepId,
    revision: 11,
    updatedAt: 8_000,
  }

  // Wait for SSE reconnect while still away from the session
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(sources.length, 2)
  sources[1]!.onopen?.({} as Event)
  await new Promise(resolve => setTimeout(resolve, 15))

  // Re-enter session after reconnect; hold GET /run briefly to verify stale-form pause
  holdNextRunFetch = true
  const unwatchSess2 = store.watchSession('sess-reenter')
  const unwatchRun2a = store.watchRun('run-reenter')
  const unwatchRun2b = store.watchRun('run-reenter')
  await new Promise(resolve => setTimeout(resolve, 15))

  // First subscriber triggered revalidation; second co-mounted slot stayed deduplicated
  assert.equal(runFetchCount, 2)

  // Fresh summary is waiting_input while cached detail is still revision 10 / waiting_review:
  // stale form MUST be paused and card displays summary's waiting_input status
  const midSnap = store.getSnapshot()
  const midSummary = midSnap.runsBySession['sess-reenter']?.[0]
  const midDetail = midSnap.runsById['run-reenter']
  assert.equal(midSummary?.status, 'waiting_input')
  assert.equal(isRunDetailStale(midDetail, midSummary), true)
  const pausedState = resolveChatRunCardState(midDetail, midSummary)
  assert.equal(pausedState.detailStale, true)
  assert.equal(pausedState.status, 'waiting_input')
  assert.equal(pausedState.canRenderDecisionForm, false)
  assert.equal(pausedState.canActOnRun, false)

  // Release fresh GET /run (revision 11, waiting_input)
  releaseHeldRunFetch(structuredClone(serverRun))
  await new Promise(resolve => setTimeout(resolve, 15))

  const freshSnap = store.getSnapshot()
  const freshSummary = freshSnap.runsBySession['sess-reenter']?.[0]
  const freshDetail = freshSnap.runsById['run-reenter']
  assert.equal(freshDetail?.revision, 11)
  assert.equal(freshDetail?.status, 'waiting_input')
  const readyState = resolveChatRunCardState(freshDetail, freshSummary)
  assert.equal(readyState.detailStale, false)
  assert.equal(readyState.canRenderDecisionForm, true)
  assert.equal(readyState.canActOnRun, true)

  // Revision anti-regression: an older revision cannot overwrite revision 11
  store.upsertRun({ ...freshDetail!, revision: 10, status: 'waiting_review' })
  assert.equal(store.getSnapshot().runsById['run-reenter']?.revision, 11)

  // Submitting human decision succeeds immediately at revision 11 without hitting 409
  const completed = await store.performRunAction(freshDetail!, 'input', { outcome: 'pass' })
  assert.deepEqual(submittedRevisions, [11])
  assert.equal(completed.status, 'completed')

  unwatchRun2a()
  unwatchRun2b()
  unwatchSess2()
  unsub()
  store.dispose()
})

test('fallback polling stops once an unmounted session run completes even while other UI subscribers remain active', async () => {
  let runStatus: 'running' | 'completed' = 'running'
  let stateCalls = 0
  let updatedAt = 2_000
  const currentRun = () => makeRun({
    id: 'run-poll-stop',
    sessionId: 'sess-poll-stop',
    status: runStatus,
    updatedAt,
  })

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => {
        stateCalls += 1
        return makeState({ runs: [summarizeRun(currentRun())] })
      },
      sessionStatus: async () => ({
        runs: [summarizeRun(currentRun())],
        suggestions: [],
      }),
    }),
    createEventSource: () => null,
    pollIntervalMs: 15,
  })

  // Persistent UI subscriber (e.g. sidebar badge) stays mounted throughout
  const unsubSidebar = store.subscribe(() => {})
  const unwatchSess = store.watchSession('sess-poll-stop')
  await new Promise(resolve => setTimeout(resolve, 45))
  assert.ok(stateCalls >= 2, 'polling should run while session run is running')

  // User leaves session, then run finishes on server
  unwatchSess()
  runStatus = 'completed'
  updatedAt = 5_000

  // Trigger state refresh showing completed (activeCount === 0)
  await store.refreshState()
  assert.equal(store.getSnapshot().activeCount, 0)
  const callsAfterComplete = stateCalls

  // Wait several poll intervals: polling must have stopped completely
  await new Promise(resolve => setTimeout(resolve, 75))
  assert.equal(stateCalls, callsAfterComplete, 'polling must stop after unmounted session completes')

  unsubSidebar()
  store.dispose()
})

test('delayed stale GET /run cannot roll back a fresher waiting_input summary, keeps old form paused, and coalesces a follow-up fetch', async () => {
  const template = structuredClone(BUILTIN_TEMPLATES[0]!)
  const reviewStepId = template.steps[0]!.id
  const acceptStepId = template.steps.at(-1)!.id
  const rev10 = makeRun({
    id: 'run-ooo',
    template,
    sessionId: 'sess-ooo',
    status: 'waiting_review',
    stepId: reviewStepId,
    revision: 10,
    updatedAt: 5_000,
  })
  const rev11 = makeRun({
    id: 'run-ooo',
    template,
    sessionId: 'sess-ooo',
    status: 'waiting_input',
    stepId: acceptStepId,
    revision: 11,
    updatedAt: 8_000,
  })

  let summarySource: WorkflowRun = rev10
  let runCallIndex = 0
  let releaseDelayedRev10!: (run: WorkflowRun) => void
  let releaseFollowUpRev11!: (run: WorkflowRun) => void
  const submittedRevisions: number[] = []

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState({ runs: [summarizeRun(summarySource)] }),
      sessionStatus: async () => ({ runs: [summarizeRun(summarySource)], suggestions: [] }),
      run: async () => {
        runCallIndex += 1
        if (runCallIndex === 1) return structuredClone(rev10)
        if (runCallIndex === 2) {
          // Simulates server snapshotting rev 10 before commit, delayed in transit
          return new Promise<WorkflowRun>((resolve) => { releaseDelayedRev10 = resolve })
        }
        return new Promise<WorkflowRun>((resolve) => { releaseFollowUpRev11 = resolve })
      },
      action: async (method, run) => {
        assert.equal(method, 'input')
        submittedRevisions.push(run.revision)
        if (run.revision !== 11) throw new Error('stale_run_revision')
        return { ...rev11, status: 'completed', revision: 12, updatedAt: 9_000 }
      },
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })

  // Step 1: initial visit caches waiting_review / rev 10, then user leaves
  const uSess1 = store.watchSession('sess-ooo')
  const uRun1 = store.watchRun('run-ooo')
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(runCallIndex, 1)
  assert.equal(store.getSnapshot().runsById['run-ooo']?.revision, 10)
  uRun1()
  uSess1()

  // Step 2: user re-subscribes; GET /run #2 captures rev 10 and is delayed in flight
  const uRun2 = store.watchRun('run-ooo')
  assert.equal(runCallIndex, 2)

  // Step 3: server advances to waiting_input / rev 11, delivered via GET /state & GET /session/status
  summarySource = rev11
  const uSess2 = store.watchSession('sess-ooo')
  await store.refreshState()
  await new Promise(resolve => setTimeout(resolve, 15))

  // Card shows waiting_input and pauses the stale waiting_review form while #2 is in flight
  const beforeRelease = store.getSnapshot()
  const summaryBefore = beforeRelease.runsBySession['sess-ooo']?.[0]
  assert.equal(summaryBefore?.status, 'waiting_input')
  assert.equal(summaryBefore?.revision, 11)
  const pausedBefore = resolveChatRunCardState(beforeRelease.runsById['run-ooo'], summaryBefore)
  assert.equal(pausedBefore.detailStale, true)
  assert.equal(pausedBefore.status, 'waiting_input')
  assert.equal(pausedBefore.canRenderDecisionForm, false)

  // Step 4: delayed GET /run #2 arrives with stale rev 10 (no second state/SSE event!)
  releaseDelayedRev10(structuredClone(rev10))
  await new Promise(resolve => setTimeout(resolve, 15))

  // Summary MUST NOT roll back to waiting_review, old form stays paused, and follow-up GET /run #3 is triggered
  const afterStale = store.getSnapshot()
  const summaryAfterStale = afterStale.runsBySession['sess-ooo']?.[0]
  assert.equal(summaryAfterStale?.status, 'waiting_input')
  assert.equal(summaryAfterStale?.revision, 11)
  assert.equal(afterStale.state?.runs[0]?.status, 'waiting_input')
  assert.equal(afterStale.state?.runs[0]?.revision, 11)
  const pausedAfterStale = resolveChatRunCardState(afterStale.runsById['run-ooo'], summaryAfterStale)
  assert.equal(pausedAfterStale.detailStale, true)
  assert.equal(pausedAfterStale.status, 'waiting_input')
  assert.equal(pausedAfterStale.canRenderDecisionForm, false)
  assert.equal(runCallIndex, 3, 'stale in-flight detail must trigger a coalesced follow-up GET /run')

  // Step 5: follow-up GET /run #3 resolves with rev 11; card enables waiting_input form and submits cleanly
  releaseFollowUpRev11(structuredClone(rev11))
  await new Promise(resolve => setTimeout(resolve, 15))

  const afterFresh = store.getSnapshot()
  const freshDetail = afterFresh.runsById['run-ooo']
  assert.equal(freshDetail?.revision, 11)
  assert.equal(freshDetail?.status, 'waiting_input')
  const readyCard = resolveChatRunCardState(freshDetail, afterFresh.runsBySession['sess-ooo']?.[0])
  assert.equal(readyCard.detailStale, false)
  assert.equal(readyCard.canRenderDecisionForm, true)

  const done = await store.performRunAction(freshDetail!, 'input', { outcome: 'pass' })
  assert.deepEqual(submittedRevisions, [11])
  assert.equal(done.status, 'completed')

  uRun2()
  uSess2()
  store.dispose()
})

test('coalesced stale follow-up fetch does not loop infinitely if server repeatedly serves the same stale revision', async () => {
  const template = structuredClone(BUILTIN_TEMPLATES[0]!)
  const rev10 = makeRun({
    id: 'run-loop-guard',
    template,
    sessionId: 'sess-loop',
    status: 'waiting_review',
    stepId: template.steps[0]!.id,
    revision: 10,
    updatedAt: 5_000,
  })
  const rev11Summary = summarizeRun(makeRun({
    id: 'run-loop-guard',
    template,
    sessionId: 'sess-loop',
    status: 'waiting_input',
    stepId: template.steps.at(-1)!.id,
    revision: 11,
    updatedAt: 8_000,
  }))

  let runCalls = 0
  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState({ runs: [rev11Summary] }),
      sessionStatus: async () => ({ runs: [rev11Summary], suggestions: [] }),
      run: async () => {
        runCalls += 1
        return structuredClone(rev10)
      },
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })

  const uSess = store.watchSession('sess-loop')
  const uRun = store.watchRun('run-loop-guard')
  await new Promise(resolve => setTimeout(resolve, 50))

  // Initial fetch + at most 1 coalesced follow-up for the same (rev11|rev10) signature
  assert.ok(runCalls <= 2, `expected bounded follow-up fetches, got ${runCalls}`)
  const snap = store.getSnapshot()
  assert.equal(snap.runsBySession['sess-loop']?.[0]?.revision, 11)
  assert.equal(resolveChatRunCardState(snap.runsById['run-loop-guard'], snap.runsBySession['sess-loop']?.[0]).canRenderDecisionForm, false)

  uRun()
  uSess()
  store.dispose()
})

test('blank Hero session renders /workflow run pending suggestion, active run, concurrent second suggestion, and terminal run in dock fallback, then yields cleanly when transcript mounts', async () => {
  const heroSuggestion1 = makeSuggestion({
    id: 'sug-hero-cmd-1',
    sessionId: 'sess-hero',
    commandId: 'cmd-hero-1',
    turn: 0,
    source: 'slash_command',
    status: 'pending',
    updatedAt: 2_000,
  })
  const heroSuggestion2 = makeSuggestion({
    id: 'sug-hero-cmd-2',
    sessionId: 'sess-hero',
    commandId: 'cmd-hero-2',
    turn: 0,
    source: 'slash_command',
    status: 'pending',
    title: 'Second Hero Task',
    task: 'Second Hero Task',
    updatedAt: 4_000,
  })
  const heroRun1 = makeRun({
    id: 'run-hero-1',
    sessionId: 'sess-hero',
    origin: 'chat',
    suggestionId: 'sug-hero-cmd-1',
    status: 'waiting_review',
    revision: 2,
    updatedAt: 3_000,
  })

  let suggestions: WorkflowSuggestion[] = [heroSuggestion1]
  let runs: RunSummary[] = []

  const store = new WorkflowClientStore({
    client: createFakeClient({
      state: async () => makeState({ runs, suggestions }),
      sessionStatus: async () => ({ runs, suggestions }),
      startSuggestion: async () => {
        const started: WorkflowSuggestion = { ...heroSuggestion1, status: 'started', runId: heroRun1.id, updatedAt: 3_000 }
        suggestions = [started]
        runs = [summarizeRun(heroRun1)]
        return { suggestion: started, run: heroRun1 }
      },
    }),
    createEventSource: () => null,
    pollIntervalMs: 60_000,
  })

  await store.refreshState()

  // 1. Blank Hero before start: commandview not mounted -> dock shows pending suggestion card
  assert.equal(store.getSnapshot().mountedSuggestionIds.has('sug-hero-cmd-1'), false)
  assert.equal(store.getSnapshot().mountedRunIds.has('run-hero-1'), false)
  const beforeStart = selectDockState(store.getSnapshot(), 'sess-hero')
  assert.equal(beforeStart.unanchoredSuggestion?.id, 'sug-hero-cmd-1')
  assert.deepEqual(beforeStart.fallbackRuns, [])
  assert.equal(beforeStart.activeRun, undefined)

  // 2. Start first suggestion without sending a regular message: dock keeps full fallbackRun bound to same runId + suggestion
  await store.startSuggestion('sug-hero-cmd-1', 'simulated')
  const afterStart = selectDockState(store.getSnapshot(), 'sess-hero')
  assert.equal(afterStart.fallbackRuns[0]?.run.id, 'run-hero-1')
  assert.equal(afterStart.fallbackRuns[0]?.suggestion?.id, 'sug-hero-cmd-1')
  assert.equal(afterStart.activeRun, undefined)
  assert.equal(afterStart.unanchoredSuggestion, undefined)

  // 3. Second /workflow run while run-hero-1 is still active: BOTH fallbackRun AND unanchoredSuggestion are selected
  suggestions = [heroSuggestion2, { ...heroSuggestion1, status: 'started', runId: heroRun1.id, updatedAt: 3_000 }]
  await store.refreshState()
  const withSecond = selectDockState(store.getSnapshot(), 'sess-hero')
  assert.equal(withSecond.fallbackRuns[0]?.run.id, 'run-hero-1')
  assert.equal(withSecond.unanchoredSuggestion?.id, 'sug-hero-cmd-2')

  // 4. Transcript mounts inline cards (e.g. after turn/start): dock yields full cards with ref-counted dedupe
  const unregSug1 = store.registerInlineSuggestion('sug-hero-cmd-1')
  const unregRun1a = store.registerInlineRun('run-hero-1')
  const unregRun1b = store.registerInlineRun('run-hero-1')
  const unregSug2 = store.registerInlineSuggestion('sug-hero-cmd-2')
  const handedOffActive = selectDockState(store.getSnapshot(), 'sess-hero')
  assert.deepEqual(handedOffActive.fallbackRuns, [])
  assert.equal(handedOffActive.activeRun?.id, 'run-hero-1')
  assert.equal(handedOffActive.unanchoredSuggestion, undefined)

  // Removing one run mount keeps inline flag active until last mount unmounts
  unregRun1a()
  assert.equal(store.getSnapshot().mountedRunIds.has('run-hero-1'), true)
  unregRun1b()
  unregSug1()
  unregSug2()

  // 5. Terminal state in blank Hero (still unmounted inline): dock retains fallbackRun for final result + Open in Canvas
  const completedRun1: WorkflowRun = { ...heroRun1, status: 'completed', revision: 3, updatedAt: 5_000 }
  runs = [summarizeRun(completedRun1)]
  suggestions = [{ ...heroSuggestion1, status: 'started', runId: heroRun1.id, updatedAt: 3_000 }]
  await store.refreshState()
  const terminalBlank = selectDockState(store.getSnapshot(), 'sess-hero')
  assert.equal(terminalBlank.fallbackRuns[0]?.run.id, 'run-hero-1')
  assert.equal(terminalBlank.fallbackRuns[0]?.run.status, 'completed')
  assert.equal(terminalBlank.activeRun, undefined)

  // Once transcript mounts the completed run card, terminal dock yields completely
  const unregDone = store.registerInlineRun('run-hero-1')
  const terminalHandedOff = selectDockState(store.getSnapshot(), 'sess-hero')
  assert.deepEqual(terminalHandedOff.fallbackRuns, [])
  assert.equal(terminalHandedOff.activeRun, undefined)
  assert.equal(terminalHandedOff.unanchoredSuggestion, undefined)
  unregDone()

  store.dispose()
})
