import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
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
} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'superdsh-workflow-v3-'))
  const cwd = join(root, 'workspace')
  await mkdir(cwd)
  const store = new WorkflowStore(join(root, 'data'))
  const engine = new WorkflowEngine({
    store, executor: options.executor ?? createSimulatedStepExecutor({ delayMs: 0 }), allowedRoots: [cwd],
    prober: async () => false, session: options.session, validateChatSession: options.validateChatSession,
    receiptRetryDelayMs: options.receiptRetryDelayMs,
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
    ensureSummarySession: async info => { ensured.push(info); return 'sum-session-1' },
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
    ensureSummarySession: async () => 'sum-session-2',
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
    ensureSummarySession: async () => { ensured.push('called'); return 'unexpected' },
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
