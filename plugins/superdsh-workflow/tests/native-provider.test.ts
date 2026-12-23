import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises'
import { Readable, Writable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { WorkflowEngine } from '../src/engine.ts'
import { PREFIX, registerWorkflowRoutes } from '../src/routes.ts'
import type { WorkflowPeer } from '../src/request-authority.ts'
import { WorkflowStore } from '../src/store.ts'
import { createNativeSubagentBridge } from '../src/subagent-bridge.ts'
import type { NativeRuntimeHost } from '../src/subagent-bridge.ts'
import { BUILTIN_TEMPLATES } from '../src/templates.ts'
import type { WorkflowOrchestratorRoles, WorkflowRun } from '../src/types.ts'

type Service<K extends keyof NativeRuntimeHost> = NonNullable<ReturnType<Extract<NativeRuntimeHost[K], (...args: never[]) => unknown>>>
type Spec = Parameters<Service<'getSubagents'>['startActivation']>[0]
const report = '<superdsh-step-report>{"outcome":"pass","summary":"Checked"}</superdsh-step-report>'
const firstRoute = { runnerId: 'spawn', provider: 'primary', model: 'team/model-a' } as const
const secondRoute = { runnerId: 'spawn', provider: 'second', model: 'team/model-b' } as const
const hasCode = (code: string) => (error: unknown) => error instanceof Error && error.message === code
const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}
async function until<T>(read: () => T | undefined): Promise<T> {
  const end = Date.now() + 2000
  while (Date.now() < end) {
    const value = read()
    if (value !== undefined) return value
    await delay(5)
  }
  throw new Error('Timed out waiting for test condition')
}
function fake(options: {
  depth?: number; permission?: boolean; local?: boolean; rejectPreset?: boolean;
  reason?: string; output?: string; outputSchema?: boolean; structured?: unknown; omitDiagnostic?: boolean; failDispose?: boolean; blockDispose?: Promise<void>;
  blockStart?: Promise<void>; holdResult?: boolean; afterStart?: () => void;
  traceServices?: boolean; replaceDuringCreate?: 'agents' | 'subagents';
} = {}) {
  const calls: string[] = []
  const errors: string[] = []
  const specs: Spec[] = []
  const live = new Map<string, { id: string }>()
  const originals = new WeakMap<object, object>()
  const view = <T extends object>(service: T): T => {
    if (!options.traceServices) return service
    const proxy = new Proxy(service, {})
    originals.set(proxy, service)
    return proxy
  }
  let parentCreated = false
  const entries: Record<string, string[]> = { primary: ['team/model-a'], second: ['team/model-b', 'common'], third: ['common'] }
  const provider = { name: 'spawn', inheritsParentContext: false,
    capabilities: { agentOptions: true, depthLimit: true, outputSchema: options.outputSchema }, prepareContinuable: options.local === false ? undefined : () => ({}) }
  const agents: Service<'getAgents'> = {
    get: id => live.get(id),
    async create(input) {
      calls.push('create')
      assert.ok(!Object.hasOwn(input.meta, 'origin'))
      assert.equal(input.meta.agentPreset, 'default')
      await input.setup?.({})
      input.signal.throwIfAborted()
      const agent = { id: input.sessionId }; live.set(agent.id, agent)
      parentCreated = true
      return { agent, async dispose() { calls.push('parent.dispose'); live.delete(agent.id) } }
    },
  }
  const subagents: Service<'getSubagents'> = {
    getProvider: name => name === 'spawn' ? provider : undefined,
    resolveMaxDepth: () => options.depth ?? 3,
    async startActivation(spec) {
      calls.push('start'); specs.push(spec)
      assert.equal(spec.provider, 'spawn'); assert.equal(spec.delivery, 'caller'); assert.equal(spec.maxDepth, 1)
      assert.equal(live.get(spec.parent.id), spec.parent)
      if (options.blockStart) {
        let abort!: () => void
        try { await Promise.race([options.blockStart, new Promise<never>((_, reject) => {
          abort = () => reject(spec.signal.reason)
          spec.signal.addEventListener('abort', abort, { once: true })
          if (spec.signal.aborted) abort()
        })]) } finally { spec.signal.removeEventListener('abort', abort) }
      }
      options.afterStart?.()
      return {
        childId: `child-${specs.length}`,
        result: options.holdResult ? new Promise(() => {}) : Promise.resolve({ stopReason: options.reason ?? 'completed',
          output: [{ type: 'thinking', text: 'not returned' }, { type: 'text', text: options.output ?? report }], diagnostic: options.omitDiagnostic ? undefined : 'PRIVATE_DIAGNOSTIC', structured: options.structured }),
        async dispose() { calls.push('activation.dispose'); await options.blockDispose; if (options.failDispose) throw new Error('PRIVATE_ERROR') },
      }
    },
    async drainDescendants(parents) { assert.equal(parents.length, 1); assert.equal(live.get(parents[0]!.id), parents[0]); calls.push('drain') },
  }
  const host: NativeRuntimeHost = {
    getAgents: () => view(parentCreated && options.replaceDuringCreate === 'agents' ? { ...agents } : agents),
    getSubagents: () => view(parentCreated && options.replaceDuringCreate === 'subagents'
      ? { ...subagents, async drainDescendants() { calls.push('replacement.drain') } } : subagents),
    serviceIdentity: service => originals.get(service) ?? service,
    getLlm: () => ({ listProviders: () => Object.keys(entries).map(id => ({ id })),
      async listModels(id) { return (entries[id] ?? []).map(id => ({ id, name: id })) },
      async isModelInCatalog(provider, model) { return entries[provider]?.includes(model) === true },
    }),
    getDefaultModel: () => ({ currentSelection: () => firstRoute }),
    getPresets: () => ({
      async resolve(id) { assert.equal(id, undefined); calls.push('resolve'); return { id: 'default' } },
      assertNewConversationPreset(id) { assert.equal(id, 'default'); calls.push('admit'); if (options.rejectPreset) throw new Error('PRIVATE_PRESET') },
      async mount(_, id) { assert.equal(id, 'default'); calls.push('mount') },
    }),
    hasPermissionBoundary: () => options.permission !== false,
    onError: error => { errors.push(String(error)) },
  }
  return { bridge: createNativeSubagentBridge(host), calls, specs, errors }
}
async function fixture(t: TestContext, bridge?: ReturnType<typeof createNativeSubagentBridge>, getOrchestratorRoles?: () => WorkflowOrchestratorRoles) {
  const root = await mkdtemp(join(tmpdir(), 'superdsh-native-test-'))
  const cwd = join(root, 'work'); const outside = join(root, 'outside')
  await Promise.all([mkdir(cwd), mkdir(outside)])
  const store = new WorkflowStore(join(root, 'data'))
  const engine = new WorkflowEngine({ store, nativeBridge: bridge, getOrchestratorRoles, allowedRoots: [cwd], prober: async () => false })
  t.after(async () => { await engine.dispose(); await rm(root, { recursive: true, force: true }) })
  await engine.init()
  return { engine, cwd, outside, store }
}
const body = (cwd: string, templateId = 'bugfix-cross-review') => ({ cwd, templateId, task: 'Local unit test only', executionMode: 'provider' })
const pick = (engine: WorkflowEngine, run: WorkflowRun, selection: unknown = { runnerId: 'spawn' }) => engine.submitPick(run.id, { selection, revision: run.revision })
const wait = (engine: WorkflowEngine, run: WorkflowRun, status: WorkflowRun['status']) => until(() => {
  const latest = engine.getRun(run.id)
  if (latest.status === status && latest.revision > run.revision) return latest
})

test('native workflow persists exact routes, approvals and child IDs, retaining cleanup order', async t => {
  const { bridge, calls, specs } = fake()
  const { engine, cwd, store } = await fixture(t, bridge)
  const state = await engine.getState()
  assert.deepEqual(state.nativeExecution.defaultModel, { provider: firstRoute.provider, model: firstRoute.model })
  assert.deepEqual(state.runners.filter(r => r.executionSupport === 'native_subagent').map(r => r.id), ['spawn'])
  const run = await engine.startRun(body(cwd))
  assert.equal(run.executionMode, 'provider')
  await assert.rejects(pick(engine, run, { runnerId: 'codex' }), hasCode('provider_runner_unavailable'))
  await assert.rejects(pick(engine, run, { runnerId: 'dsh' }), hasCode('provider_runner_unavailable'))
  const review = await wait(engine, await pick(engine, run), 'waiting_pick')
  assert.equal(review.turns[0]?.childSessionId, 'child-1')
  assert.equal(review.turns[0]?.providerName, 'spawn')
  assert.equal(review.turns[0]?.logTail, report)
  assert.equal(review.turns[0]?.parentSessionId, specs[0]?.parent.id)
  await assert.rejects(pick(engine, review, firstRoute), hasCode('different_runner_required'))
  const approval = await wait(engine, await pick(engine, review, secondRoute), 'waiting_input')
  const done = await engine.submitHumanInput(approval.id, { revision: approval.revision, outcome: 'pass' })
  assert.equal(done.status, 'completed')
  assert.deepEqual(specs.map(s => s.agentOptions.model), [firstRoute.model, secondRoute.model])
  for (let index = 0; index < 2; index++) assert.deepEqual(calls.slice(index * 9, index * 9 + 9), ['resolve', 'admit', 'create', 'mount', 'admit', 'start', 'activation.dispose', 'drain', 'parent.dispose'])
  const reopened = new WorkflowEngine({ store, nativeBridge: bridge })
  await reopened.init()
  assert.deepEqual(reopened.getRun(done.id), JSON.parse(JSON.stringify(done)))
  await reopened.dispose()
})

test('native admission accepts fresh views of the same services', async t => {
  const { bridge, calls, specs } = fake({ traceServices: true, outputSchema: true, structured: { outcome: 'pass', summary: 'Checked' } })
  const { engine, cwd } = await fixture(t, bridge)
  const next = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'waiting_pick')
  assert.equal(next.turns[0]?.report?.summary, 'Checked')
  assert.equal(specs.length, 1)
  assert.deepEqual(calls.slice(-4), ['start', 'activation.dispose', 'drain', 'parent.dispose'])
})

for (const service of ['agents', 'subagents'] as const) {
  test(`native admission rejects a replaced ${service} service and cleans up the original parent`, async t => {
    const { bridge, calls, specs } = fake({ traceServices: true, replaceDuringCreate: service })
    const { engine, cwd } = await fixture(t, bridge)
    const failed = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'failed')
    assert.equal(failed.error, 'provider_runner_unavailable')
    assert.equal(specs.length, 0)
    assert.deepEqual(calls.slice(-2), ['drain', 'parent.dispose'])
  })
}

test('route validation supports slash IDs and rejects ambiguous or invalid choices', async () => {
  const { bridge } = fake()
  assert.deepEqual(await bridge.resolveSelection({ runnerId: 'spawn', model: secondRoute.model }), { providerName: 'spawn', provider: 'second', model: secondRoute.model })
  await assert.rejects(bridge.resolveSelection({ runnerId: 'spawn', model: 'common' }), hasCode('ambiguous_model'))
  await assert.rejects(bridge.resolveSelection({ runnerId: 'spawn', provider: 'primary', model: 'common' }), hasCode('model_unavailable'))
  await assert.rejects(bridge.resolveSelection({ runnerId: 'spawn', provider: 'primary' }), hasCode('invalid_model_selection'))
})

test('native admission fails closed for missing services, depth zero, absent permissions and external providers', async t => {
  for (const [bridge, code] of [[undefined, 'provider_unavailable'], [fake({ depth: 0 }).bridge, 'delegation_disabled'],
    [fake({ permission: false }).bridge, 'permission_boundary_unavailable'], [fake({ local: false }).bridge, 'provider_unavailable']] as const) {
    const { engine, cwd } = await fixture(t, bridge)
    assert.equal((await engine.getState()).nativeExecution.available, false)
    await assert.rejects(engine.startRun(body(cwd)), hasCode(code))
  }
})

test('native preset rejection never publishes a child', async t => {
  const { bridge, calls, specs } = fake({ rejectPreset: true })
  const { engine, cwd } = await fixture(t, bridge)
  const run = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'failed')
  assert.equal(run.error, 'preset_unavailable'); assert.equal(specs.length, 0)
  assert.deepEqual(calls, ['resolve', 'admit'])
})

test('native run rejects escaped workspace paths', async t => {
  const { bridge } = fake()
  const { engine, cwd, outside } = await fixture(t, bridge)
  const link = join(cwd, 'escape')
  await symlink(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(engine.startRun(body(link)), hasCode('workspace_not_authorized'))
})

test('cancel before publication rolls back the parent without disposing a nonexistent activation', async t => {
  const gate = deferred()
  const { bridge, calls, specs } = fake({ blockStart: gate.promise })
  const { engine, cwd } = await fixture(t, bridge)
  const run = await pick(engine, await engine.startRun(body(cwd)))
  await until(() => specs[0])
  await engine.cancelRun(run.id, run.revision)
  await until(() => calls.includes('parent.dispose') || undefined)
  assert.equal(specs[0]?.signal.aborted, true)
  assert.ok(!calls.includes('activation.dispose'))
  assert.equal(engine.getRun(run.id).status, 'cancelled')
})

test('abort exactly at native publication releases the returned activation once', async () => {
  const controller = new AbortController()
  const { bridge, calls } = fake({ afterStart: () => controller.abort(), holdResult: true })
  const step = BUILTIN_TEMPLATES[1]!.steps[0]!
  const result = await bridge.executeStep({ runId: 'test', cwd: '/test', step, signal: controller.signal, prompt: 'test', selection: firstRoute })
  assert.equal(result.errorCode, 'step_aborted'); assert.equal(result.childSessionId, 'child-1')
  assert.deepEqual(calls.slice(-3), ['activation.dispose', 'drain', 'parent.dispose'])
  assert.equal(calls.filter(call => call === 'activation.dispose').length, 1)
})

test('cancel after publication retains the overlapping workspace lock until drain finishes', async t => {
  const gate = deferred()
  const { bridge, calls, specs } = fake({ holdResult: true, blockDispose: gate.promise })
  const { engine, cwd } = await fixture(t, bridge)
  const nested = join(cwd, 'nested'); await mkdir(nested)
  const run = await pick(engine, await engine.startRun(body(cwd)))
  try {
    await until(() => specs[0])
    const cancelled = await engine.cancelRun(run.id, run.revision)
    assert.equal(cancelled.status, 'cancelled')
    await until(() => calls.includes('activation.dispose') || undefined)
    await assert.rejects(engine.startRun(body(cwd)), hasCode('workspace_busy'))
    await assert.rejects(engine.startRun(body(nested)), hasCode('workspace_busy'))
  } finally { gate.resolve() }
  const clean = await wait(engine, run, 'cancelled')
  await until(() => engine.getRun(run.id).turns[0]?.childSessionId)
  assert.equal((await engine.startRun(body(cwd))).status, 'waiting_pick')
  assert.equal(clean.status, 'cancelled')
})

test('native timeout awaits teardown before reporting failed', async t => {
  const { bridge, calls } = fake({ holdResult: true })
  const { engine, cwd } = await fixture(t, bridge)
  const template = { ...structuredClone(BUILTIN_TEMPLATES[1]!), id: 'native-timeout' }
  template.steps[0]!.timeoutMs = 60
  await engine.saveTemplate(template)
  const failed = await wait(engine, await pick(engine, await engine.startRun(body(cwd, template.id))), 'failed')
  assert.equal(failed.error, 'step_timeout')
  assert.deepEqual(calls.slice(-3), ['activation.dispose', 'drain', 'parent.dispose'])
})

for (const [reason, error] of [['max-tokens', 'step_max_tokens'], ['refusal', 'step_refusal'], ['error', 'provider_step_failed']] as const) {
  test(`native ${reason} does not advance or persist diagnostics`, async t => {
    const { bridge, errors } = fake({ reason })
    const { engine, cwd } = await fixture(t, bridge)
    const run = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'failed')
    assert.equal(run.error, error); assert.equal(run.turns[0]?.report, undefined)
    assert.equal(run.turns[0]?.logTail, report)
    assert.ok(!JSON.stringify(run).includes('PRIVATE_DIAGNOSTIC')); assert.deepEqual(errors, [])
  })
}

test('native outputSchema prefers a validated structured report and records its tail', async t => {
  const structured = { outcome: 'pass', summary: 'Structured result' }
  const { bridge, specs } = fake({ outputSchema: true, structured, output: '' })
  const { engine, cwd } = await fixture(t, bridge)
  const next = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'waiting_pick')
  assert.deepEqual(next.turns[0]?.report, structured)
  assert.equal(next.turns[0]?.logTail, JSON.stringify(structured))
  assert.deepEqual(specs[0]?.outputSchema, {
    type: 'object', additionalProperties: false, required: ['outcome', 'summary'],
    properties: {
      outcome: { type: 'string', enum: ['pass'] }, summary: { type: 'string' },
      notes: { type: 'string' }, deliverables: { type: 'array', items: { type: 'string' } },
    },
  })
  assert.match(specs[0]!.prompt[0]!.text, /structured_output/u)
})

test('native structured fallback only accepts exactly one valid marked report without a provider diagnostic', async t => {
  const fixtureOptions = { outputSchema: true, reason: 'error' }
  const bridged = fake({ ...fixtureOptions, omitDiagnostic: true })
  const successful = await fixture(t, bridged.bridge)
  const next = await wait(successful.engine, await pick(successful.engine, await successful.engine.startRun(body(successful.cwd))), 'waiting_pick')
  assert.equal(next.turns[0]?.report?.outcome, 'pass')
  const failed = await fixture(t, fake(fixtureOptions).bridge)
  const denied = await wait(failed.engine, await pick(failed.engine, await failed.engine.startRun(body(failed.cwd))), 'failed')
  assert.equal(denied.error, 'provider_step_failed')
  assert.equal(denied.turns[0]?.report, undefined)
  assert.equal(denied.turns[0]?.logTail, report)
})

test('native invalid reports retain bounded output without advancing', async t => {
  const output = 'unmarked '.repeat(700)
  const { engine, cwd } = await fixture(t, fake({ output }).bridge)
  const result = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'failed')
  assert.equal(result.error, 'invalid_report')
  assert.equal(result.turns[0]?.logTail, output.slice(-4096))
})

test('dual-model workflow routes planning and review to the planner, and falls back when unconfigured', async t => {
  const { bridge, specs } = fake()
  let configured = false
  const { engine, cwd } = await fixture(t, bridge, () => configured
    ? { available: true, planner: firstRoute, executor: secondRoute }
    : { available: false })
  const start = () => engine.startRun(body(cwd, 'orchestrator-dual-model'))
  const waiting = await start()
  assert.equal(waiting.status, 'waiting_pick')
  await engine.cancelRun(waiting.id, waiting.revision)
  configured = true
  const plan = await wait(engine, await start(), 'waiting_review')
  const accepted = await engine.submitReview(plan.id, { revision: plan.revision, outcome: 'pass' })
  const final = await wait(engine, accepted, 'waiting_input')
  assert.equal(final.stepId, '05-accept')
  assert.deepEqual(specs.map(spec => spec.agentOptions.model), [firstRoute.model, secondRoute.model, secondRoute.model, firstRoute.model])
})

test('oversize native output is discarded', async t => {
  const { bridge } = fake({ output: 'x'.repeat(256 * 1024 + 1) })
  const { engine, cwd } = await fixture(t, bridge)
  const run = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'failed')
  assert.equal(run.error, 'output_too_large'); assert.equal(run.turns[0]?.logTail, undefined)
})

test('cleanup failure blocks future real runs but not simulation and reports no raw error', async t => {
  const { bridge, errors, calls } = fake({ failDispose: true })
  const { engine, cwd } = await fixture(t, bridge)
  const failed = await wait(engine, await pick(engine, await engine.startRun(body(cwd))), 'failed')
  assert.equal(failed.error, 'teardown_failed')
  assert.deepEqual(errors, ['Error: Workflow native teardown failed'])
  assert.deepEqual(calls.slice(-3), ['activation.dispose', 'drain', 'parent.dispose'])
  await assert.rejects(engine.startRun(body(cwd)), hasCode('workspace_teardown_failed'))
  assert.equal((await engine.startRun({ ...body(cwd), executionMode: 'simulated' })).executionMode, 'simulated')
})

test('reopening an in-flight native run does not restart it and rejects mixed-mode records', async t => {
  const { bridge, specs } = fake({ holdResult: true })
  const { engine, cwd, store } = await fixture(t, bridge)
  const run = await pick(engine, await engine.startRun(body(cwd)))
  await until(() => specs[0])
  await engine.dispose()
  const tampered = structuredClone(run); tampered.id = 'tampered-run'; tampered.turns[0]!.executionMode = 'simulated'
  await store.writeRun(tampered)
  const reopened = new WorkflowEngine({ store, nativeBridge: bridge, allowedRoots: [cwd] })
  await reopened.init()
  assert.equal(reopened.getRun(run.id).status, 'interrupted')
  assert.throws(() => reopened.getRun(tampered.id), hasCode('run_not_found'))
  assert.equal(specs.length, 1)
  await reopened.dispose()
})

function httpRoutes(engine: WorkflowEngine) {
  type Handler = (req: IncomingMessage, res: ServerResponse, peer?: WorkflowPeer) => Promise<void>
  const handlers = new Map<string, Handler>()
  const port = 18429
  const unregister = registerWorkflowRoutes({ port, register(route) {
    assert.equal(route.auth, 'required'); handlers.set(route.path, route.handler)
    return () => { handlers.delete(route.path) }
  } }, engine)
  return { unregister, async post(path: string, body: unknown, owner = true, origin = `http://127.0.0.1:${port}`) {
    const bytes = Buffer.from(JSON.stringify(body))
    const req = Object.assign(Readable.from([bytes]), { method: 'POST', url: PREFIX + path,
      headers: { host: `127.0.0.1:${port}`, origin, 'content-type': 'application/json', 'content-length': String(bytes.length) },
      socket: { remoteAddress: '127.0.0.1' },
    }) as unknown as IncomingMessage
    let status = 0; let payload: unknown
    const res = Object.assign(new Writable({ write(chunk, _, done) { payload = JSON.parse(chunk.toString()); done() } }), {
      writeHead(code: number) { status = code },
    }) as unknown as ServerResponse
    await handlers.get(PREFIX + path)!(req, res, { principal: { kind: owner ? 'owner' : 'guest' } })
    return { status, body: payload }
  } }
}

test('template save validates structured edits and rejects overwriting a built-in', async t => {
  const { engine } = await fixture(t)
  const http = httpRoutes(engine)
  t.after(http.unregister)
  const builtin = structuredClone(BUILTIN_TEMPLATES.find(template => template.id === 'orchestrator-dual-model')!)
  assert.equal((await http.post('templates/save', builtin)).status, 409)
  const edited = { ...builtin, id: 'my-dual-model' }
  edited.steps[0]!.prompt = 'Revise the original planning prompt'
  assert.equal((await http.post('templates/save', edited)).status, 200)
  edited.steps[0]!.transitions[1]!.maxRetries = 20
  assert.equal((await http.post('templates/save', edited)).status, 200)
  assert.deepEqual((await engine.getState()).templates.find(item => item.id === edited.id), { ...edited, builtin: false })
  edited.steps[0]!.transitions[1]!.maxRetries = 21
  assert.equal((await http.post('templates/save', edited)).status, 400)
})

test('HTTP real mode rejects unavailable execution and honors the existing request guards', async t => {
  const { engine: offline, cwd: offlineCwd } = await fixture(t)
  const disabled = httpRoutes(offline); t.after(disabled.unregister)
  assert.deepEqual(await disabled.post('runs/start', body(offlineCwd)), { status: 409, body: { code: 'provider_unavailable' } })
  const { engine, cwd } = await fixture(t, fake().bridge)
  const http = httpRoutes(engine); t.after(http.unregister)
  assert.equal((await http.post('runs/start', body(cwd), false)).status, 403)
  assert.equal((await http.post('runs/start', body(cwd), true, 'https://foreign.example')).status, 403)
  assert.equal((await http.post('runs/start', { ...body(cwd), task: 'x'.repeat(513 * 1024) })).status, 413)
  const started = await http.post('runs/start', body(cwd))
  assert.equal(started.status, 200)
  const run = started.body as WorkflowRun
  const sendPick = async (run: WorkflowRun, selection: unknown) => {
    const response = await http.post('runs/pick', { id: run.id, revision: run.revision, selection })
    assert.equal(response.status, 200)
    return response.body as WorkflowRun
  }
  const review = await wait(engine, await sendPick(run, firstRoute), 'waiting_pick')
  const input = await wait(engine, await sendPick(review, secondRoute), 'waiting_input')
  const done = await http.post('runs/input', { id: input.id, revision: input.revision, outcome: 'pass' })
  assert.equal(done.status, 200); assert.equal((done.body as WorkflowRun).status, 'completed')
})
