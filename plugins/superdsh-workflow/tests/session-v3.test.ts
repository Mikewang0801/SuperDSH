import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { buildSessionHeader, checkSessionLog, SessionSeq } from '@deepseek-ai/dsh-session'
import type { Session, SessionEvent, SessionId, UserMessage } from '@deepseek-ai/dsh-session'
import { PREFIX, registerWorkflowRoutes } from '../src/routes.ts'
import { createSessionBridge } from '../src/session-bridge.ts'
import { createSimulatedStepExecutor } from '../src/adapters.ts'
import { WorkflowEngine, WorkflowError } from '../src/engine.ts'
import { WorkflowStore } from '../src/store.ts'
import type { StepExecutor, StepSelection, WorkflowRun, WorkflowSessionBridge } from '../src/types.ts'

const pass = '```superdsh-step-report\n{"outcome":"pass","summary":"Test result"}\n```'
const pickA: StepSelection = { runnerId: 'codex', model: 'a' }
const hasCode = (code: string) => (error: unknown) => error instanceof Error && (error as WorkflowError).code === code

const ONE_STEP = {
  schemaVersion: 1, id: 'one-step', name: 'One step', description: 'Single step flow',
  entryStepId: 'only', maxTotalTurns: 5,
  steps: [{
    id: 'only', title: 'Only step', description: 'Do it', prompt: 'Do the thing',
    agentPolicy: 'pick_at_start', transitions: [{ outcome: 'pass', targetStepId: '__complete__', label: 'Done' }],
  }],
}

async function fixture(t: TestContext, options: {
  session?: WorkflowSessionBridge
  validateChatSession?: (id: string) => Promise<boolean>
  executor?: StepExecutor
  receiptRetryDelayMs?: number
  receiptTimeoutMs?: number
  onError?: (error: unknown) => void
} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'superdsh-workflow-v3-'))
  const cwd = join(root, 'workspace')
  await mkdir(cwd)
  const store = new WorkflowStore(join(root, 'data'))
  const engine = new WorkflowEngine({
    store, executor: options.executor ?? createSimulatedStepExecutor({ delayMs: 0 }), allowedRoots: [cwd],
    prober: async () => false, session: options.session, validateChatSession: options.validateChatSession,
    receiptRetryDelayMs: options.receiptRetryDelayMs, receiptTimeoutMs: options.receiptTimeoutMs, onError: options.onError,
  })
  t.after(async () => { await engine.dispose(); await rm(root, { recursive: true, force: true }) })
  await engine.init()
  await engine.saveTemplate(ONE_STEP)
  return { engine, cwd, store }
}
async function waitFor(engine: WorkflowEngine, run: WorkflowRun, predicate: (run: WorkflowRun) => boolean) {
  const end = Date.now() + 3000
  let latest = engine.getRun(run.id)
  while (!predicate(latest) && Date.now() < end) { await delay(5); latest = engine.getRun(run.id) }
  return latest
}

test('suggestWorkflow publishes a pending card, supersedes siblings and never executes', async t => {
  const { engine, cwd } = await fixture(t)
  const first = await engine.suggestWorkflow({ sessionId: 'sess-1', cwd, templateId: 'one-step', task: 'First task', source: 'agent_tool' })
  assert.equal(first.status, 'pending')
  assert.equal(first.templateName, 'One step')
  assert.equal(first.stepsPreview.length, 1)
  assert.equal(first.stepsPreview[0]?.title, 'Only step')
  const second = await engine.suggestWorkflow({ sessionId: 'sess-1', cwd, templateId: 'one-step', task: 'Second task', source: 'slash_command', commandId: 'cmd-1', turn: 3 })
  const state = await engine.getState()
  assert.equal(state.suggestions.find(item => item.id === first.id)?.status, 'superseded')
  assert.equal(second.status, 'pending')
  assert.equal(second.turn, 3)
  assert.equal(second.commandId, 'cmd-1')
  assert.ok(state.suggestions.some(item => item.id === second.id))
  assert.equal(state.runs.length, 0)
})

test('suggestWorkflow validates session, template, cwd and source', async t => {
  const { engine, cwd } = await fixture(t, { validateChatSession: async id => id === 'sess-ok' })
  await assert.rejects(engine.suggestWorkflow({ sessionId: 'sess-bad', cwd, templateId: 'one-step', task: 'x' }), hasCode('session_not_found'))
  await assert.rejects(engine.suggestWorkflow({ sessionId: 'sess-ok', cwd, templateId: 'missing', task: 'x' }), hasCode('template_not_found'))
  await assert.rejects(engine.suggestWorkflow({ sessionId: 'sess-ok', cwd: '/definitely/not/here', templateId: 'one-step', task: 'x' }), hasCode('workspace_not_authorized'))
  await assert.rejects(engine.suggestWorkflow({ sessionId: 'sess-ok', cwd, templateId: 'one-step', task: 'x', source: 'bogus' }), hasCode('invalid_suggestion_source'))
  await assert.rejects(engine.suggestWorkflow({ sessionId: 'sess-ok', cwd, templateId: 'one-step', task: 'x', turn: -1 }), hasCode('invalid_turn'))
})

test('startSuggestion binds the chat session and only runs after the explicit start', async t => {
  const { engine, cwd } = await fixture(t)
  const suggestion = await engine.suggestWorkflow({ sessionId: 'sess-chat', cwd, templateId: 'one-step', task: 'Ship it', title: 'Ship it now' })
  const { suggestion: started, run } = await engine.startSuggestion({ id: suggestion.id })
  assert.equal(started.status, 'started')
  assert.equal(started.runId, run.id)
  assert.equal(run.origin, 'chat')
  assert.equal(run.sessionId, 'sess-chat')
  assert.equal(run.suggestionId, suggestion.id)
  assert.equal(run.summaryTitle, 'Ship it now')
  assert.equal(run.status, 'waiting_pick')
  await assert.rejects(engine.startSuggestion({ id: suggestion.id }), hasCode('suggestion_not_pending'))
  await assert.rejects(engine.dismissSuggestion({ id: suggestion.id }), hasCode('suggestion_not_pending'))
  await assert.rejects(engine.dismissSuggestion({ id: 'sug-nope' }), hasCode('suggestion_not_found'))
})

test('dismissSuggestion marks the card dismissed and startSuggestion rejects it', async t => {
  const { engine, cwd } = await fixture(t)
  const suggestion = await engine.suggestWorkflow({ sessionId: 'sess-chat', cwd, templateId: 'one-step', task: 'Maybe later' })
  const dismissed = await engine.dismissSuggestion({ id: suggestion.id })
  assert.equal(dismissed.status, 'dismissed')
  await assert.rejects(engine.startSuggestion({ id: suggestion.id }), hasCode('suggestion_not_pending'))
})

test('workspace panel runs attach a summary session and inject a completion receipt', async t => {
  const receipts: string[] = []
  const ensured: { cwd: string; title: string; task: string }[] = []
  const session: WorkflowSessionBridge = {
    ensureSummarySession: async info => { ensured.push(info); return { sessionId: 'sum-session-1', discard: async () => {} } },
    injectReceipt: async run => { receipts.push(run.id); return true },
  }
  const { engine, cwd } = await fixture(t, { session })
  const run = await engine.startRun({ cwd, templateId: 'one-step', task: 'Panel task' })
  assert.equal(run.origin, 'workspace_panel')
  assert.equal(run.sessionId, 'sum-session-1')
  assert.equal(run.summaryTitle, '工作流 · Panel task')
  assert.equal(ensured.length, 1)
  assert.equal(ensured[0]?.cwd, cwd)
  const picked = await engine.submitPick(run.id, { revision: run.revision, selection: pickA })
  const done = await waitFor(engine, picked, item => item.status === 'completed')
  assert.equal(done.status, 'completed')
  const settled = await waitFor(engine, done, item => item.receiptInjectedAt !== undefined)
  assert.ok(settled.receiptInjectedAt !== undefined)
  assert.deepEqual(receipts, [run.id])
})

test('summary session failure falls back to an unbound run without blocking', async t => {
  const warnings: string[] = []
  const session: WorkflowSessionBridge = {
    ensureSummarySession: async () => { throw new Error('sessionData unavailable') },
    injectReceipt: async () => true,
  }
  const root = await mkdtemp(join(tmpdir(), 'superdsh-workflow-v3-'))
  const cwd = join(root, 'workspace')
  await mkdir(cwd)
  const engine = new WorkflowEngine({
    store: new WorkflowStore(join(root, 'data')), executor: createSimulatedStepExecutor({ delayMs: 0 }),
    allowedRoots: [cwd], prober: async () => false, session, onError: error => warnings.push(String(error)),
  })
  t.after(async () => { await engine.dispose(); await rm(root, { recursive: true, force: true }) })
  await engine.init()
  await engine.saveTemplate(ONE_STEP)
  const run = await engine.startRun({ cwd, templateId: 'one-step', task: 'No session' })
  assert.equal(run.sessionId, undefined)
  assert.equal(run.status, 'waiting_pick')
  assert.equal(warnings.length, 1)
})

test('receipt injection retries after a transient failure', async t => {
  let attempts = 0
  const session: WorkflowSessionBridge = {
    ensureSummarySession: async () => ({ sessionId: 'sum-session-2', discard: async () => {} }),
    injectReceipt: async () => { attempts++; return attempts > 1 },
  }
  const { engine, cwd } = await fixture(t, { session, receiptRetryDelayMs: 10 })
  const run = await engine.startRun({ cwd, templateId: 'one-step', task: 'Retry receipt' })
  const picked = await engine.submitPick(run.id, { revision: run.revision, selection: pickA })
  const done = await waitFor(engine, picked, item => item.status === 'completed')
  const settled = await waitFor(engine, done, item => item.receiptInjectedAt !== undefined)
  assert.ok(attempts >= 2)
  assert.ok(settled.receiptInjectedAt !== undefined)
})

test('chat origin runs require a valid session and bind without a summary session', async t => {
  const ensured: string[] = []
  const session: WorkflowSessionBridge = {
    ensureSummarySession: async () => { ensured.push('called'); return undefined },
    injectReceipt: async () => true,
  }
  const { engine, cwd } = await fixture(t, { session, validateChatSession: async id => id === 'sess-real' })
  await assert.rejects(engine.startRun({ cwd, templateId: 'one-step', task: 'x', origin: 'chat', sessionId: 'sess-fake' }), hasCode('session_not_found'))
  const run = await engine.startRun({ cwd, templateId: 'one-step', task: 'Chat task', origin: 'chat', sessionId: 'sess-real' })
  assert.equal(run.origin, 'chat')
  assert.equal(run.sessionId, 'sess-real')
  assert.equal(run.summaryTitle, undefined)
  assert.deepEqual(ensured, [])
  await assert.rejects(engine.startRun({ cwd, templateId: 'one-step', task: 'x', origin: 'chat' }), /Invalid session id/u)
})

test('getSessionStatus scopes runs and suggestions to one session', async t => {
  const { engine, cwd } = await fixture(t)
  const suggestion = await engine.suggestWorkflow({ sessionId: 'sess-a', cwd, templateId: 'one-step', task: 'Scoped' })
  const other = await engine.suggestWorkflow({ sessionId: 'sess-b', cwd, templateId: 'one-step', task: 'Other' })
  const { run } = await engine.startSuggestion({ id: suggestion.id })
  const statusA = engine.getSessionStatus('sess-a')
  assert.deepEqual(statusA.runs.map(item => item.id), [run.id])
  assert.equal(statusA.suggestions.length, 1)
  assert.equal(statusA.suggestions[0]?.id, suggestion.id)
  const statusB = engine.getSessionStatus('sess-b')
  assert.equal(statusB.runs.length, 0)
  assert.equal(statusB.suggestions.length, 1)
  assert.equal(statusB.suggestions[0]?.id, other.id)
  const single = engine.getSessionStatus('sess-a', run.id)
  assert.equal(single.runs.length, 1)
  assert.throws(() => engine.getSessionStatus('sess-b', run.id), hasCode('run_not_found'))
})

test('cancelSessionRuns cancels only active runs bound to the session', async t => {
  let release!: (value: string) => void
  const hanging: StepExecutor = () => new Promise<string>(resolve => { release = resolve })
  const { engine, cwd } = await fixture(t, { executor: hanging })
  const suggestion = await engine.suggestWorkflow({ sessionId: 'sess-cancel', cwd, templateId: 'one-step', task: 'Cancel me' })
  const { run } = await engine.startSuggestion({ id: suggestion.id })
  const picked = await engine.submitPick(run.id, { revision: run.revision, selection: pickA })
  assert.equal(picked.status, 'running')
  const cancelled = await engine.cancelSessionRuns('sess-cancel')
  assert.equal(cancelled, 1)
  assert.equal(engine.getRun(run.id).status, 'cancelled')
  release(pass)
  await delay(20)
  assert.equal(engine.getRun(run.id).status, 'cancelled')
})

test('engine events notify subscribers on run and suggestion changes', async t => {
  const { engine, cwd } = await fixture(t)
  const events: { kind: string; runId?: string; suggestionId?: string; sessionId?: string }[] = []
  const unsubscribe = engine.subscribe(event => events.push(event))
  t.after(unsubscribe)
  const suggestion = await engine.suggestWorkflow({ sessionId: 'sess-events', cwd, templateId: 'one-step', task: 'Events' })
  assert.ok(events.some(event => event.kind === 'suggestion' && event.suggestionId === suggestion.id))
  const { run } = await engine.startSuggestion({ id: suggestion.id })
  assert.ok(events.some(event => event.kind === 'run' && event.runId === run.id))
  const picked = await engine.submitPick(run.id, { revision: run.revision, selection: pickA })
  await waitFor(engine, picked, item => item.status === 'completed')
  assert.ok(events.filter(event => event.kind === 'run' && event.runId === run.id).length >= 3)
})

test('stored suggestions reload and invalid records are skipped', async t => {
  const { engine, cwd, store } = await fixture(t)
  const suggestion = await engine.suggestWorkflow({ sessionId: 'sess-persist', cwd, templateId: 'one-step', task: 'Persisted' })
  await engine.dispose()
  const reopened = new WorkflowEngine({ store, executor: createSimulatedStepExecutor({ delayMs: 0 }), allowedRoots: [cwd], prober: async () => false })
  t.after(() => reopened.dispose())
  await reopened.init()
  const status = reopened.getSessionStatus('sess-persist')
  assert.equal(status.suggestions.length, 1)
  assert.equal(status.suggestions[0]?.id, suggestion.id)
  assert.equal(status.suggestions[0]?.status, 'pending')
})

test('a started suggestion is recovered from the run record without a second write', async t => {
  const { engine, cwd, store } = await fixture(t)
  const pending = await engine.suggestWorkflow({ sessionId: 'chat', cwd, templateId: 'one-step', task: 'Atomic start' })
  const storedPending = await store.readSuggestions()
  const writes = t.mock.method(store, 'writeSuggestions', async () => { throw new Error('Second write unavailable') })
  const attempts = await Promise.allSettled([engine.startSuggestion({ id: pending.id }), engine.startSuggestion({ id: pending.id })])
  const [started, duplicate] = attempts
  assert.ok(started?.status === 'fulfilled')
  assert.ok(duplicate?.status === 'rejected' && hasCode('suggestion_not_pending')(duplicate.reason))
  assert.equal(writes.mock.callCount(), 0)
  assert.deepEqual(await store.readSuggestions(), storedPending)
  await engine.dispose()

  const reopened = new WorkflowEngine({ store, allowedRoots: [cwd] })
  t.after(() => reopened.dispose())
  await reopened.init()
  assert.equal(reopened.getSessionStatus('chat').suggestions[0]?.runId, started.value.run.id)
  await assert.rejects(reopened.startSuggestion({ id: pending.id }), hasCode('suggestion_not_pending'))
  assert.equal((await store.readRuns()).length, 1)
})

test('failed suggestion writes preserve the old card and a failed run write remains retryable', async t => {
  const { engine, cwd, store } = await fixture(t)
  const input = { sessionId: 'chat', cwd, templateId: 'one-step' }
  const pending = await engine.suggestWorkflow({ ...input, task: 'First' })
  await assert.rejects(engine.suggestWorkflow({ ...input, task: '' }), /Invalid task/u)
  const suggestionsWrite = t.mock.method(store, 'writeSuggestions', async () => { throw new Error('Suggestion write failed') })
  await assert.rejects(engine.suggestWorkflow({ ...input, task: 'Second' }), /Suggestion write failed/u)
  await assert.rejects(engine.dismissSuggestion({ id: pending.id }), /Suggestion write failed/u)
  assert.deepEqual(engine.getSessionStatus('chat').suggestions, [pending])
  suggestionsWrite.mock.restore()

  const runWrite = t.mock.method(store, 'writeRun', async () => { throw new Error('Run write failed') })
  await assert.rejects(engine.startSuggestion({ id: pending.id }), /Run write failed/u)
  assert.deepEqual(engine.getSessionStatus('chat'), { runs: [], suggestions: [pending] })
  runWrite.mock.restore()
  assert.equal((await engine.startSuggestion({ id: pending.id })).suggestion.status, 'started')
})

test('suggestion start requires the template version the card previewed', async t => {
  const { engine, cwd } = await fixture(t)
  const suggestion = await engine.suggestWorkflow({ sessionId: 'chat', cwd, templateId: 'one-step', task: 'Versioned' })
  await engine.saveTemplate({ ...ONE_STEP, steps: ONE_STEP.steps.map(step => ({ ...step, prompt: 'Different instructions' })) })
  await assert.rejects(engine.startSuggestion({ id: suggestion.id }), hasCode('suggestion_template_changed'))
  assert.deepEqual(engine.getSessionStatus('chat').runs, [])
})

test('a stuck receipt times out without blocking workflow commands and disposal aborts its retry', async t => {
  const first = Promise.withResolvers<AbortSignal>()
  const second = Promise.withResolvers<AbortSignal>()
  let attempts = 0
  const session: WorkflowSessionBridge = {
    ensureSummarySession: async () => undefined,
    injectReceipt: async (_, signal) => {
      (attempts++ === 0 ? first : second).resolve(signal)
      return new Promise(() => {})
    },
  }
  const { engine, cwd } = await fixture(t, { session, receiptTimeoutMs: 250, receiptRetryDelayMs: 5 })
  const bound = await engine.startRun({ cwd, templateId: 'one-step', task: 'Receipt', origin: 'chat', sessionId: 'chat' })
  await engine.cancelRun(bound.id, bound.revision)
  const firstSignal = await first.promise
  const other = await engine.startRun({ cwd, templateId: 'one-step', task: 'Independent' })
  await engine.cancelRun(other.id, other.revision)
  assert.equal(firstSignal.aborted, false)
  const secondSignal = await Promise.race([second.promise, delay(1000).then(() => assert.fail('Receipt was not retried'))])
  assert.equal(firstSignal.aborted, true)
  await engine.dispose()
  assert.equal(secondSignal.aborted, true)
  await delay(270)
  assert.equal(attempts, 2)
})

function bridgeFixture() {
  const events: SessionEvent[] = []
  const linked = new Set<SessionId>()
  const data = new Map<SessionId, Session>()
  const idle = Promise.withResolvers<void>()
  idle.resolve()
  let bindingFailure: 'resolve' | 'attach' | undefined
  let flushFailures = 0
  let creations = 0
  let closes = 0
  const bridge = createSessionBridge({
    getSessionData: () => ({
      create: async (id, meta, { seed }) => {
        creations++
        const { header, inheritedEventCount, events: accepted } = checkSessionLog(id, buildSessionHeader(id, meta), seed, undefined, 'snapshot')
        events.push(...accepted)
        const session: Pick<Session, 'id' | 'header' | 'inheritedEventCount' | 'readEvents' | 'append'> = {
          id, header, inheritedEventCount,
          readEvents: async () => [...events],
          append: ((type: 'user/message', message: UserMessage, options: { surfaceOp: 'append' }): SessionEvent<'user/message'> => {
            assert.equal(type, 'user/message')
            assert.equal(options?.surfaceOp, 'append')
            const event = { type, data: message, surfaceOp: 'append', seq: SessionSeq(events.length), time: Date.now() } as const
            events.push(event)
            return event
          }) as Session['append'],
        }
        data.set(id, session as Session)
        return { flush: async () => {}, close: async () => { closes++ } }
      },
    }),
    getWorkspaceRegistry: () => ({
      resolveByPath: async () => ({
        attachSession: async id => {
          assert.equal(closes, creations)
          linked.add(id)
          if (bindingFailure === 'attach') throw new Error('Attach failed after writing membership')
        },
        detachSession: async id => { linked.delete(id) },
      }),
    }),
    getSessionController: () => ({
      resolveAgent: async id => {
        const session = data.get(id)
        return session && bindingFailure !== 'resolve'
          ? { agent: { session, status: 'idle', whenIdle: () => idle.promise } }
          : { error: new Error('Resume failed') }
      },
      delete: async ({ sessionId }) => ({ deletedSessionIds: data.delete(sessionId) ? [sessionId] : [] }),
    }),
    getSessions: () => ({ flush: async () => {
      if (flushFailures > 0) { flushFailures--; throw new Error('Receipt flush failed') }
      return true
    } }),
    getAgents: () => ({ turnBoundaryOf: () => ({ openTurnStartSeq: null }) }),
  })
  return {
    bridge, events, linked, data,
    failBinding: (failure: typeof bindingFailure) => { bindingFailure = failure },
    failFlushes: (count: number) => { flushFailures = count },
    creations: () => creations,
  }
}

test('invalid starts, failed summary attachment or resolve and failed run writes leave no orphan session', async t => {
  const host = bridgeFixture()
  const { engine, cwd, store } = await fixture(t, { session: host.bridge })
  const input = { cwd, templateId: 'one-step', task: 'Summary' }
  await assert.rejects(engine.startRun({ ...input, taskSelection: { runnerId: 'invalid' } }))
  assert.equal(host.creations(), 0)
  for (const failure of ['resolve', 'attach'] as const) {
    host.failBinding(failure)
    const run = await engine.startRun(input)
    assert.equal(run.sessionId, undefined)
    assert.equal(host.data.size, 0)
    assert.equal(host.linked.size, 0)
  }
  host.failBinding(undefined)
  t.mock.method(store, 'writeRun', async () => { throw new Error('Run write failed') })
  await assert.rejects(engine.startRun(input), /Run write failed/u)
  assert.equal(host.data.size, 0)
  assert.equal(host.linked.size, 0)
  assert.deepEqual(host.events.slice(0, 4).map(event => event.type), ['turn/start', 'user/message', 'turn/end', 'session/title'])
  const seed = host.events[1]
  assert.ok(seed?.type === 'user/message' && seed.data.content.some(part => part.type === 'text' && part.text.includes(input.task)))
})

test('receipt append is idempotent across a flush failure, a run write failure and restart', async t => {
  const host = bridgeFixture()
  host.failFlushes(1)
  const { engine, cwd, store } = await fixture(t, { session: host.bridge, receiptRetryDelayMs: 5 })
  const originalWrite = store.writeRun.bind(store)
  const stampFailed = Promise.withResolvers<void>()
  const write = t.mock.method(store, 'writeRun', async (run: WorkflowRun) => {
    if (run.receiptInjectedAt !== undefined) {
      stampFailed.resolve()
      throw new Error('Run stamp failed')
    }
    await originalWrite(run)
  })
  const run = await engine.startRun({ cwd, templateId: 'one-step', task: 'Persist receipt' })
  assert.ok(run.sessionId && host.linked.has(run.sessionId as SessionId))
  await engine.cancelRun(run.id, run.revision)
  await Promise.race([stampFailed.promise, delay(1000).then(() => assert.fail('Receipt stamp was not attempted'))])
  await engine.dispose()
  write.mock.restore()

  const reopened = new WorkflowEngine({ store, allowedRoots: [cwd], session: host.bridge })
  t.after(() => reopened.dispose())
  await reopened.init()
  const settled = await waitFor(reopened, run, item => item.receiptInjectedAt !== undefined)
  assert.ok(settled.receiptInjectedAt !== undefined)
  assert.equal(host.events.filter(event => event.type === 'user/message' && event.data.source?.kind === 'superdsh-workflow'
    && event.data.source.runId === run.id).length, 1)
})

test('SSE guards owner access, caps connections and releases listeners on disconnect, revocation and unload', async t => {
  const { engine } = await fixture(t)
  const routes = new Map<string, Parameters<Parameters<typeof registerWorkflowRoutes>[0]['register']>[0]>()
  const signals = new Map<string, AbortController>()
  let listeners = 0
  const subscribe = engine.subscribe.bind(engine)
  t.mock.method(engine, 'subscribe', (listener: Parameters<typeof engine.subscribe>[0]) => {
    listeners++
    const unsubscribe = subscribe(listener)
    return () => { listeners--; unsubscribe() }
  })
  const server = createServer((req, res) => {
    const route = routes.get(req.url ?? '')
    if (!route) { res.writeHead(404).end(); return }
    const controller = new AbortController()
    const streamId = req.headers['x-test-stream']
    if (typeof streamId === 'string') signals.set(streamId, controller)
    void route.handler(req, res, { principal: { kind: req.headers['x-test-role'] === 'viewer' ? 'viewer' : 'owner' }, signal: controller.signal })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const unregister = registerWorkflowRoutes({
    port: address.port,
    register: route => {
      assert.equal(route.auth, 'required')
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  }, engine)
  t.after(() => { unregister(); server.closeAllConnections(); server.close() })
  const url = 'http://127.0.0.1:' + address.port + PREFIX + 'events'
  const forbidden = await fetch(url, { headers: { 'x-test-role': 'viewer' } })
  assert.equal(forbidden.status, 403)
  await forbidden.json()
  const connections = await Promise.all(Array.from({ length: 16 }, (_, index) => fetch(url, { headers: { 'x-test-stream': String(index) } })))
  assert.ok(connections.every(response => response.status === 200))
  assert.equal(listeners, 16)
  const limited = await fetch(url)
  assert.equal(limited.status, 429)
  assert.deepEqual(await limited.json(), { code: 'event_stream_limit' })
  await connections[0]?.body?.cancel()
  for (let attempt = 0; listeners === 16 && attempt < 100; attempt++) await delay(5)
  assert.equal(listeners, 15)
  signals.get('1')?.abort()
  assert.equal(listeners, 14)
  const replacement = await fetch(url)
  assert.equal(replacement.status, 200)
  assert.equal(listeners, 15)
  unregister()
  assert.equal(listeners, 0)
  assert.equal(routes.size, 0)
  assert.equal(await replacement.text(), 'retry: 1000\n\n')
})
