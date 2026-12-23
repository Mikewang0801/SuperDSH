import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { orchestratorCommand } from '../src/command.ts'
import { workflowMutationAllowed, workflowReadAllowed } from '../src/request-authority.ts'
import type { IncomingMessage } from 'node:http'
import { OrchestratorService } from '../src/service.ts'
import { DEFAULT_CONFIG, OrchestratorStore, SESSION_LIMIT } from '../src/store.ts'
import { HANDOFF, REVIEW, OrchestratorTurns } from '../src/state-machine.ts'
import { syncSubagentDefault } from '../src/subagent-sync.ts'
import type { SubagentSettings } from '../src/subagent-sync.ts'
import type { SubagentSyncRecord } from '../src/store.ts'
import type { ModelRouteRef, OrchestratorConfig } from '../src/types.ts'
import { registerOrchestratorRoutes } from '../src/routes.ts'

const planner = { provider: 'p', model: 'planner', reasoningEffort: 'high' }
const executor = { provider: 'e', model: 'executor' }
const id = 'session-unit'
const defaults = { ...DEFAULT_CONFIG, enabled: true, planner, executor }
function fixtureTurn(config: OrchestratorConfig = defaults) {
  const events: string[] = []
  const selections: ModelRouteRef[] = []
  let offered: readonly string[] = []
  const turns = new OrchestratorTurns(session => events.push(session))
  const driver = { select: (route: ModelRouteRef) => selections.push(route), offer: (names: readonly string[]) => { offered = names } }
  turns.start(id, driver, config)
  return { turns, driver, selections, events, offered: () => offered }
}

test('planning and review use the planner, batches remain read-only through handoff, and review stops at the limit', async () => {
  const { turns, selections, offered } = fixtureTurn({ ...defaults, maxAutoRounds: 1 })
  assert.deepEqual(selections, [planner])
  assert.deepEqual(offered(), [HANDOFF])
  for (const name of ['bash', 'pwsh', 'write', 'edit', 'schedule_create', 'unknown_writer', 'execute_code']) assert.ok(turns.deny(id, name))
  for (const name of ['read', 'grep', 'subagent', 'list_agents', HANDOFF]) assert.equal(turns.deny(id, name), undefined)
  assert.equal(turns.observeStep(id, executor), false)
  assert.deepEqual(await turns.handoff(id, 'Implement'), { handedOff: true })
  assert.deepEqual(offered(), [REVIEW])
  assert.ok(turns.deny(id, 'write'))
  assert.ok(turns.deny(id, REVIEW))
  assert.equal(turns.observeStep(id, executor), true)
  assert.equal(turns.deny(id, 'write'), undefined)
  assert.deepEqual(turns.review(id), { handedBack: true, round: 1, maxAutoRounds: 1, roundLimitReached: true })
  assert.deepEqual(selections, [planner, executor, planner])
  assert.equal(turns.view(id).phase, 'reviewing')
  assert.ok(turns.deny(id, HANDOFF))
  await assert.rejects(turns.handoff(id, 'Repeat'), /handoff_unavailable/u)
  assert.deepEqual(offered(), [])
  turns.stop(id)
  assert.equal(turns.prompt(id), '')
  assert.equal(turns.deny(id, 'write'), undefined)
})

test('automatic review runs once per execution and obeys the auto-review switch', async () => {
  for (const autoReview of [true, false]) {
    const { turns } = fixtureTurn({ ...defaults, autoReview })
    await turns.handoff(id, 'Execute')
    assert.ok(turns.observeStep(id, executor))
    assert.equal(turns.stopping(id), autoReview)
    assert.equal(turns.stopping(id), false)
    assert.equal(turns.view(id).phase, autoReview ? 'reviewing' : 'executing')
  }
})

test('manual confirmation rejects missing channels, retains feedback, and discards stale approvals', async () => {
  const config = { ...defaults, handoffMode: 'manual_confirm' } as const
  const { turns, driver, selections } = fixtureTurn(config)
  assert.ok(turns.deny(id, 'subagent'))
  await assert.rejects(turns.handoff(id, 'Plan'), /approval_unavailable/u)
  const declined = await turns.handoff(id, 'Plan', async () => {
    assert.equal(turns.view(id).phase, 'awaiting_approval')
    assert.ok(turns.deny(id, 'bash'))
    return { approved: false, feedback: 'Narrow scope' }
  })
  assert.deepEqual(declined, { handedOff: false, feedback: 'Narrow scope' })
  assert.deepEqual(selections, [planner])
  await assert.rejects(turns.handoff(id, 'Plan', async () => { throw new Error('cancelled') }), /cancelled/u)
  assert.equal(turns.view(id).phase, 'planning')
  await assert.rejects(turns.handoff(id, 'Plan', async signal => {
    turns.start(id, driver, config)
    assert.equal(signal.aborted, true)
    return { approved: true }
  }), /handoff_interrupted/u)
  assert.deepEqual(selections, [planner, planner])
  assert.deepEqual(await turns.handoff(id, 'Plan', async () => ({ approved: true })), { handedOff: true })
  assert.equal(turns.view(id).phase, 'executing')
})

test('an enabled turn with a missing model fails closed while other sessions remain untouched', () => {
  const { turns, selections, offered } = fixtureTurn({ ...defaults, executor: null })
  assert.deepEqual(selections, [planner])
  assert.deepEqual(offered(), [])
  assert.equal(turns.observeStep(id, planner), false)
  assert.equal(turns.observeStep('other', executor), true)
  assert.ok(turns.deny(id, 'edit'))
  assert.equal(turns.deny('other', 'edit'), undefined)
})

test('mode C retries revision conflicts, restores the prior route and leaves manual changes alone', async () => {
  let original: ModelRouteRef | undefined = { provider: 'x', model: 'prior' }
  let saved: SubagentSyncRecord | undefined
  let attempts = 0
  let conflict = true
  const settings: SubagentSettings = {
    describe: () => [{ ns: 'subagent-model-selection-settings', value: { defaultModel: original }, revision: attempts }],
    async mutate(_, [op], revision) {
      assert.equal(revision, attempts++)
      if (conflict) { conflict = false; throw Object.assign(new Error(), { code: 'SETTINGS_CONFLICT' }) }
      assert.ok(op)
      original = op.op === 'set' ? op.value : undefined
    },
  }
  const record = async (value?: SubagentSyncRecord) => { saved = value }
  assert.equal(await syncSubagentDefault(settings, executor, saved, record), 'synced')
  assert.equal(attempts, 2)
  assert.deepEqual(original, executor)
  assert.deepEqual(saved?.previous, { provider: 'x', model: 'prior' })
  assert.equal(await syncSubagentDefault(settings, null, saved, record), 'disabled')
  assert.deepEqual(original, { provider: 'x', model: 'prior' })
  await syncSubagentDefault(settings, executor, saved, record)
  original = { provider: 'y', model: 'manual' }
  assert.equal(await syncSubagentDefault(settings, null, saved, record), 'disabled')
  assert.equal(saved, undefined)
  assert.deepEqual(original, { provider: 'y', model: 'manual' })
  assert.equal(await syncSubagentDefault(undefined, executor, saved, record), 'unavailable')
})

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'superdsh-orchestration-test-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  const store = new OrchestratorStore(root)
  const options = {
    store, catalog: async () => [
      { ...planner, providerName: 'Planner', name: 'Planner', reasoningEfforts: [{ name: 'High', id: 'high' }] },
      { ...executor, providerName: 'Executor', name: 'Executor' },
    ],
    defaultModel: () => executor, settings: () => undefined, onError: () => {},
  }
  const service = new OrchestratorService(options)
  await service.init()
  return { root, store, service, options }
}

test('config and session overrides are validated, atomic and restored with the most recent 200 overrides', async t => {
  const { root, service, options } = await fixture(t)
  assert.equal(service.getConfig().enabled, false)
  await assert.rejects(service.updateConfig({ maxAutoRounds: 0 }), /invalid_round_limit/u)
  await assert.rejects(service.updateConfig({ planner: { ...planner, reasoningEffort: 'bad' } }), /model_unavailable/u)
  await assert.rejects(service.setSessionOverride('__proto__', {}), /invalid_session_id/u)
  await Promise.all([service.updateConfig({ enabled: true, planner, executor }), service.updateConfig({ autoReview: false })])
  assert.deepEqual(service.getEffectiveRoles(), { enabled: true, planner, executor, syncSubagentDefaultModel: true })
  await service.setSessionOverride('keep', { executor: null, enabled: false })
  for (let n = 0; n < SESSION_LIMIT; n++) await service.setSessionOverride('test-' + n, { enabled: false })
  const restored = new OrchestratorService(options)
  await restored.init()
  assert.equal(restored.getConfig().autoReview, false)
  const state = await restored.getState()
  assert.equal(Object.keys(state.sessions).length, SESSION_LIMIT)
  assert.equal(state.sessions.keep, undefined)
  assert.deepEqual((await readdir(root)).sort(), ['config.json', 'sessions.json'])
  if (process.platform !== 'win32') assert.equal((await stat(join(root, 'config.json'))).mode & 0o777, 0o600)
  await writeFile(join(root, 'config.json'), '{')
  assert.equal((await options.store.readConfig()).config.enabled, false)
})

test('/orchestrator commands enforce root sessions and persist explicit session preferences', async t => {
  const { service } = await fixture(t)
  const run = (input: string, root = true) => orchestratorCommand(service, id, input, root, () => assert.fail('command failed'))
  assert.match((await run('')).text, /disabled/u)
  assert.equal((await run('on')).kind, 'error')
  await service.updateConfig({ planner, executor })
  assert.equal((await run('on', false)).kind, 'error')
  assert.equal((await run('on')).kind, 'success')
  assert.equal(service.getSessionState(id).effectiveEnabled, true)
  assert.equal((await run('confirm')).kind, 'success')
  assert.equal(service.getSessionState(id).handoffMode, 'manual_confirm')
  assert.equal((await run('auto')).kind, 'success')
  assert.equal(service.getSessionState(id).handoffMode, 'auto')
  assert.equal((await run('off')).kind, 'success')
  assert.equal(service.getSessionState(id).effectiveEnabled, false)
  assert.equal((await run('reset')).kind, 'success')
  assert.deepEqual(service.getSessionState(id).override, {})
  assert.equal((await run('unexpected')).kind, 'error')
})

test('authority rejects external addresses, unknown peers, incorrect Host, and ambiguous cookie transport', () => {
  const port = 42424
  const headers = { host: '127.0.0.1:' + port }
  const req = (remoteAddress: string, overrides: Record<string, string> = {}) =>
    ({ headers: { ...headers, ...overrides }, socket: { remoteAddress } }) as unknown as IncomingMessage
  const owner = { principal: { kind: 'owner' } }
  assert.equal(workflowReadAllowed(req('198.51.100.1'), port, owner), false)
  assert.equal(workflowReadAllowed(req('127.0.0.1', { host: 'wrong.invalid' }), port, owner), false)
  assert.equal(workflowReadAllowed(req('127.0.0.1'), port), false)
  assert.equal(workflowReadAllowed(req('127.0.0.1'), port, { ...owner, signal: AbortSignal.abort() }), false)
  assert.equal(workflowReadAllowed(req('::1'), port, owner), true)
  const cookie = 'dsh-desktop-session=' + 'x'.repeat(43)
  assert.equal(workflowMutationAllowed(req('127.0.0.1', { cookie: cookie + '; ' + cookie }), port, owner), false)
})

type Route = Parameters<Parameters<typeof registerOrchestratorRoutes>[0]['register']>[0]
async function address(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const info = server.address()
  assert.ok(info && typeof info !== 'string')
  return info.port
}
test('HTTP and SSE are owner-local, JSON writes check origin or desktop transport, and payloads are bounded', async t => {
  const { service, root } = await fixture(t)
  const routes = new Map<string, Route>()
  let principal = 'owner'
  const server = createServer((req, res) => {
    const route = routes.get(req.url?.split('?')[0] ?? '')
    if (!route) { res.writeHead(404).end(); return }
    void route.handler(req, res, { principal: { kind: principal } })
  })
  const port = await address(server)
  const origin = 'http://127.0.0.1:' + port
  const base = origin + '/api/superdsh-orchestrator/'
  const stop = registerOrchestratorRoutes({ port, register(route) {
    assert.equal(route.auth, 'required')
    routes.set(route.path, route)
    return () => { routes.delete(route.path) }
  } }, service, () => assert.fail('Unexpected server failure'))
  t.after(() => { stop(); server.closeAllConnections(); server.close() })
  principal = 'viewer'
  assert.equal((await fetch(base + 'events')).status, 403)
  principal = 'owner'
  assert.equal((await fetch(base + 'state', { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal((await fetch(base + 'session?id=%2f')).status, 400)
  const post = (body: string, headers: Record<string, string> = {}) => fetch(base + 'config', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body,
  })
  assert.equal((await post('{}')).status, 403)
  assert.equal((await post('{}', { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await post(' '.repeat(128 * 1024 + 1), { origin })).status, 413)
  assert.equal((await post(JSON.stringify({ planner, executor }), { cookie: 'dsh-desktop-session=' + 'x'.repeat(43) })).status, 200)
  const abort = new AbortController()
  const stream = await fetch(base + 'events', { signal: abort.signal })
  assert.match(stream.headers.get('content-type') ?? '', /text\/event-stream/u)
  const reader = stream.body!.getReader()
  assert.match(Buffer.from((await reader.read()).value!).toString(), /connected/u)
  assert.equal((await post('{"enabled":true}', { origin })).status, 200)
  assert.match(Buffer.from((await reader.read()).value!).toString(), /"kind":"config"/u)
  assert.equal(JSON.parse(await readFile(join(root, 'config.json'), 'utf8')).enabled, true)
  abort.abort()
})
