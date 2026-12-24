import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { createSimulatedStepExecutor, parseStepReport } from '../src/adapters.ts'
import { WorkflowEngine } from '../src/engine.ts'
import { PREFIX, registerWorkflowRoutes } from '../src/routes.ts'
import { workflowReadAllowed } from '../src/request-authority.ts'
import type { WorkflowPeer } from '../src/request-authority.ts'
import { WorkflowStore } from '../src/store.ts'
import { BUILTIN_TEMPLATES } from '../src/templates.ts'
import type { StepExecutor, StepSelection, WorkflowRun, WorkflowRunStatus } from '../src/types.ts'
import { parseWorkflowDocument, serializeWorkflowYaml, validateWorkflowTemplate } from '../src/yaml.ts'
import { computeDagLayout, PILL_H } from '../src/client/dag-layout.ts'
import { en, formatRunModeSummary, zh } from '../src/client/locales.ts'

const pass = '```superdsh-step-report\n{"outcome":"pass","summary":"Test result"}\n```'
const fix = 'bugfix-cross-review'
const pickA: StepSelection = { runnerId: 'codex', model: 'a' }
const pickB: StepSelection = { runnerId: 'gemini', model: 'a' }
const immediate = createSimulatedStepExecutor({ delayMs: 0 })
const hasCode = (code: string) => (error: unknown) => error instanceof Error && error.message === code
async function fixture(t: TestContext, executor: StepExecutor = immediate, authorize = true) {
  const root = await mkdtemp(join(tmpdir(), 'superdsh-workflow-test-'))
  const cwd = join(root, 'workspace')
  const outside = join(root, 'workspace-other')
  const data = join(root, 'data')
  await Promise.all([mkdir(cwd), mkdir(outside)])
  const warnings: string[] = []
  const store = new WorkflowStore(data, warn => warnings.push(warn))
  const engine = new WorkflowEngine({ store, executor, allowedRoots: authorize ? [cwd] : [], prober: async binary => binary === 'codex' })
  t.after(async () => { await engine.dispose(); await rm(root, { recursive: true, force: true }) })
  await engine.init()
  return { engine, store, cwd, outside, root, data, warnings }
}
const start = (engine: WorkflowEngine, cwd: string, templateId = fix) => engine.startRun({ cwd, templateId, task: 'A local preview' })
const pick = (engine: WorkflowEngine, run: WorkflowRun, selection = pickA) => engine.submitPick(run.id, { revision: run.revision, selection })
async function wait(engine: WorkflowEngine, run: WorkflowRun, status: WorkflowRunStatus) {
  const end = Date.now() + 2000
  let latest = engine.getRun(run.id)
  while (latest.status !== status && Date.now() < end) { await delay(5); latest = engine.getRun(run.id) }
  assert.equal(latest.status, status, JSON.stringify({ step: latest.stepId, error: latest.error }))
  return latest
}

test('built-in templates round trip through YAML and JSON', () => {
  for (const template of BUILTIN_TEMPLATES) {
    assert.deepEqual(parseWorkflowDocument(serializeWorkflowYaml(template)), template)
    assert.deepEqual(parseWorkflowDocument(JSON.stringify(template)), template)
  }
  const yaml = `# example\nschemaVersion: 1\nid: custom\nname: 'Simple ''quoted'' name'\ndescription: "Example # name"\nentryStepId: build\nmaxTotalTurns: 3\nsteps:\n  - id: build\n    title: Build # annotation\n    description: Run locally\n    prompt: |\n      Keep #literal and 'quotes'\n      Continue\n    agentPolicy: pick_at_start\n    transitions:\n      - outcome: pass\n        targetStepId: __complete__\n        label: Done\n`
  assert.equal(parseWorkflowDocument(yaml).steps[0]?.prompt, "Keep #literal and 'quotes'\nContinue\n")
})
test('template validation rejects execution fields, broken edges, cycles and bad limits', () => {
  const template = structuredClone(BUILTIN_TEMPLATES[1]!)
  for (const key of ['command', 'args', 'shell', 'env']) assert.throws(() => validateWorkflowTemplate({ ...template, [key]: 'forbidden' }), /Unknown field/u)
  assert.throws(() => validateWorkflowTemplate({ ...template, steps: [...template.steps, template.steps[0]] }), /Duplicate/u)
  assert.throws(() => validateWorkflowTemplate({ ...template, maxTotalTurns: 201 }), /200/u)
  template.steps[0]!.transitions[0]!.targetStepId = 'missing'
  assert.throws(() => validateWorkflowTemplate(template), /target/u)
  template.steps[0]!.transitions[0]!.targetStepId = template.entryStepId
  assert.throws(() => validateWorkflowTemplate(template), /Cycles/u)
  assert.throws(() => parseWorkflowDocument('schemaVersion: 1\nschemaVersion: 2\n'), /Duplicate/u)
})
test('reports require one marked block and a permitted outcome', () => {
  assert.deepEqual(parseStepReport(pass, ['pass']), { outcome: 'pass', summary: 'Test result' })
  assert.equal(parseStepReport('<superdsh-step-report>{"outcome":"pass","summary":"ok"}</superdsh-step-report>', ['pass']).summary, 'ok')
  assert.throws(() => parseStepReport('{"outcome":"pass","summary":"ok"}', ['pass']))
  assert.throws(() => parseStepReport(pass, ['redo']))
  assert.throws(() => parseStepReport(`${pass}\n${pass}`, ['pass']))
})
test('marked reports accept four-space indentation, BOM and nested JSON fences', () => {
  const json = JSON.stringify({ outcome: 'pass', summary: 'Verified' })
  for (const output of [
    '\uFEFF    ```superdsh-step-report\n' + json + '\n    ```',
    ' <superdsh-step-report >\n    ```json\n' + json + '\n    ```\n </superdsh-step-report > ',
  ]) assert.equal(parseStepReport(output, ['pass']).summary, 'Verified')
  assert.throws(() => parseStepReport('<superdsh-step-report>' + json + '</superdsh-step-report><superdsh-step-report>', ['pass']))
})

test('missing report fails with a bounded log tail and permits manual retry', async t => {
  const { engine, cwd } = await fixture(t, async () => 'unmarked output')
  const started = await pick(engine, await start(engine, cwd))
  const run = await wait(engine, started, 'failed')
  assert.equal(run.error, 'invalid_report')
  assert.equal(run.turns[0]?.logTail, 'unmarked output')
  const retry = await engine.retryStep(run.id, run.revision)
  assert.equal(retry.status, 'waiting_pick')
  assert.equal(retry.turns.length, 1)
})
for (const selection of [{ ...pickA, model: 'b' }, pickB, { ...pickA, overrideDifferentConstraint: true }]) {
  test(`cross-review selection ${JSON.stringify(selection)}`, async t => {
    const { engine, cwd } = await fixture(t)
    const first = await pick(engine, await start(engine, cwd))
    const review = await wait(engine, first, 'waiting_pick')
    assert.equal(review.stepId, '02-review')
    await assert.rejects(pick(engine, review), hasCode('different_runner_required'))
    const checked = await pick(engine, review, selection)
    assert.deepEqual(checked.turns[1]?.selection, selection)
    const input = await wait(engine, checked, 'waiting_input')
    const completed = await engine.submitHumanInput(input.id, { revision: input.revision, outcome: 'pass', feedback: 'Accepted' })
    assert.equal(completed.status, 'completed')
    assert.equal(completed.turns[2]?.decision?.feedback, 'Accepted')
    assert.ok(completed.turns.every(turn => turn.executionMode === 'simulated'))
  })
}
test('design gate pauses, returns with feedback and approves at a new revision', async t => {
  const { engine, cwd } = await fixture(t)
  const started = await pick(engine, await start(engine, cwd, 'fullstack-delivery'))
  const review = await wait(engine, started, 'waiting_review')
  assert.equal(review.stepId, '01-design')
  const revised = await engine.submitReview(review.id, { revision: review.revision, outcome: 'revise', feedback: 'Simplify the design' })
  assert.equal(revised.stepId, '01-design')
  assert.equal(revised.feedback, 'Simplify the design')
  assert.equal(revised.retries['01-design:revise:01-design'], 1)
  await assert.rejects(engine.submitReview(review.id, { revision: review.revision, outcome: 'pass' }), hasCode('stale_run_revision'))
  const next = await wait(engine, await pick(engine, revised), 'waiting_review')
  assert.equal((await engine.submitReview(next.id, { revision: next.revision, outcome: 'pass' })).stepId, '02-backend')
})
test('human return takes the declared branch and preserves audit history', async t => {
  const { engine, cwd } = await fixture(t)
  const review = await wait(engine, await pick(engine, await start(engine, cwd)), 'waiting_pick')
  const input = await wait(engine, await pick(engine, review, pickB), 'waiting_input')
  const revised = await engine.submitHumanInput(input.id, { revision: input.revision, outcome: 'revise' })
  assert.equal(revised.stepId, '01-fix')
  assert.equal(revised.retries['03-signoff:revise:01-fix'], 1)
  assert.equal(revised.turns[2]?.decision?.outcome, 'revise')
})
test('return limits and total turn limits stop progression', async t => {
  const { engine, cwd } = await fixture(t, createSimulatedStepExecutor({ delayMs: 0, outcome: step => step.id === '02-review' ? 'revise' : 'pass' }))
  for (const [id, maxTotalTurns, expected] of [['edge-limit', 16, 'return_limit'], ['turn-limit', 2, 'turn_limit']] as const) {
    const template = structuredClone(BUILTIN_TEMPLATES[1]!)
    await engine.saveTemplate({ ...template, id, maxTotalTurns })
    let run = await start(engine, cwd, id)
    for (let i = 0; i < (maxTotalTurns === 2 ? 1 : 4); i++) {
      const review = await wait(engine, await pick(engine, run), 'waiting_pick')
      const checking = await pick(engine, review, pickB)
      run = await wait(engine, checking, i === (maxTotalTurns === 2 ? 0 : 3) ? 'failed' : 'waiting_pick')
    }
    assert.equal(run.error, expected)
    await assert.rejects(engine.retryStep(run.id, run.revision), hasCode('not_retryable'))
  }
})
test('cancel aborts a pending step and discards late results', async t => {
  let finish!: (value: string) => void
  let signal: AbortSignal | undefined
  const { engine, cwd } = await fixture(t, input => { signal = input.signal; return new Promise(resolve => { finish = resolve }) })
  const run = await pick(engine, await start(engine, cwd))
  for (let i = 0; i < 100 && !signal; i++) await delay(5)
  assert.ok(signal)
  const cancelled = await engine.cancelRun(run.id, run.revision)
  assert.ok(signal.aborted)
  finish(pass)
  await delay(20)
  assert.deepEqual(engine.getRun(run.id), cancelled)
})
test('startup marks old running steps interrupted without executing them', async t => {
  const { engine, cwd, store } = await fixture(t, () => new Promise(() => {}))
  const run = await pick(engine, await start(engine, cwd))
  await engine.dispose()
  let calls = 0
  const reopened = new WorkflowEngine({ store, allowedRoots: [cwd], executor: async () => { calls++; return pass } })
  t.after(() => reopened.dispose())
  await reopened.init()
  assert.equal(reopened.getRun(run.id).status, 'interrupted')
  assert.equal(calls, 0)
})
test('storage skips corrupt records and rejects run path traversal', async t => {
  const { data, store, warnings } = await fixture(t)
  await mkdir(join(data, 'runs'), { recursive: true })
  await writeFile(join(data, 'runs', 'broken.json'), '{')
  assert.deepEqual(await store.readRuns(), [])
  assert.equal(warnings.length, 1)
  assert.throws(() => store.readRun('../escape'), /Invalid run id/u)
})
test('workspace gate fails closed, follows directory realpaths and rejects symlink escapes', async t => {
  const closed = await fixture(t, immediate, false)
  await assert.rejects(start(closed.engine, closed.cwd), hasCode('workspace_not_authorized'))
  const { engine, cwd, outside } = await fixture(t)
  const child = join(cwd, 'child')
  const link = join(cwd, 'link')
  await mkdir(child)
  await symlink(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(start(engine, outside), hasCode('workspace_not_authorized'))
  await assert.rejects(start(engine, link), hasCode('workspace_not_authorized'))
  assert.equal((await start(engine, child)).cwd, child)
})
test('HTTP preview routes enforce owner, origin, method and body limits', async t => {
  const { engine, cwd, outside } = await fixture(t)
  type Handler = (req: IncomingMessage, res: ServerResponse, peer?: WorkflowPeer) => Promise<void>
  const handlers = new Map<string, Handler>()
  const owner = { principal: { kind: 'owner' } }
  assert.equal(workflowReadAllowed({ headers: { host: '127.0.0.1:1234' }, socket: { remoteAddress: '192.0.2.1' } } as IncomingMessage, 1234, owner), false)
  const server = createServer((req, res) => {
    const handler = handlers.get(new URL(req.url!, 'http://127.0.0.1').pathname)
    if (!handler) { res.writeHead(404); res.end(); return }
    const peer = req.headers['x-test-peer'] === 'guest' ? { principal: { kind: 'guest' } } : owner
    void handler(req, res, peer)
  })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const { port } = address
  const unregister = registerWorkflowRoutes({ port, register(route) {
    assert.equal(route.auth, 'required')
    handlers.set(route.path, route.handler)
    return () => { handlers.delete(route.path) }
  } }, engine)
  t.after(async () => { unregister(); await new Promise<void>(resolve => server.close(() => resolve())) })
  const origin = `http://127.0.0.1:${port}`
  const send = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const bytes = body === undefined ? undefined : JSON.stringify(body)
    return new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: PREFIX + path, method: bytes === undefined ? 'GET' : 'POST', headers: {
        ...(bytes === undefined ? {} : { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(bytes)), origin }), ...headers,
      } }, res => {
        res.setEncoding('utf8'); let output = ''
        res.on('data', chunk => { output += chunk })
        res.on('end', () => { try { resolve({ status: res.statusCode!, body: JSON.parse(output) }) } catch (error) { reject(error) } })
        res.on('error', reject)
      })
      req.on('error', reject); req.end(bytes)
    })
  }
  const body = { cwd, templateId: fix, task: 'Preview through HTTP' }
  assert.equal((await send('state', undefined, { 'x-test-peer': 'guest' })).status, 403)
  assert.equal((await send('state', undefined, { host: `localhost:${port}` })).status, 403)
  assert.equal((await send('runs/start', body, { origin: 'https://example.test' })).status, 403)
  assert.equal((await send('runs/start', body, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await send('runs/start')).status, 405)
  assert.equal((await send('runs/start', { ...body, cwd: outside })).body.code, 'workspace_not_authorized')
  assert.equal((await send('runs/start', { ...body, task: 'x'.repeat(513 * 1024) })).status, 413)
  const created = await send('runs/start', body)
  assert.equal(created.status, 200)
  let run = created.body as unknown as WorkflowRun
  assert.equal((await send('runs/pick', { id: run.id, revision: run.revision, selection: pickA })).status, 200)
  run = await wait(engine, run, 'waiting_pick')
  assert.equal(run.stepId, '02-review')
  assert.equal((await send('runs/pick', { id: run.id, revision: run.revision, selection: pickB })).status, 200)
  run = await wait(engine, run, 'waiting_input')
  const done = await send('runs/input', { id: run.id, revision: run.revision, outcome: 'pass' })
  assert.equal(done.body.status, 'completed')
  const cookie = `dsh-desktop-session=${'a'.repeat(43)}`
  const desktop = await new Promise<number>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: PREFIX + 'runs/start', method: 'POST', headers: { cookie, 'content-type': 'application/json' } }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode!)); res.on('error', reject)
    })
    req.on('error', reject); req.end(JSON.stringify(body))
  })
  assert.equal(desktop, 200)
})

test('CLI probes are metadata only and runner settings reject executable fields', async t => {
  const { engine, cwd } = await fixture(t)
  const probes = await engine.probeRunners()
  assert.deepEqual(probes.filter(item => item.executableFound).map(item => item.id), ['codex'])
  assert.ok(probes.every(item => item.executionSupport === 'preview_only'))
  await assert.rejects(engine.updateSettings({ codex: { command: 'not accepted' } }), /Unknown field/u)
  await engine.updateSettings({ codex: { enabled: false } })
  await assert.rejects(pick(engine, await start(engine, cwd)), hasCode('runner_disabled'))
})
test('concurrent picks accept only one revision', async t => {
  const { engine, cwd } = await fixture(t, () => new Promise(() => {}))
  const run = await start(engine, cwd)
  const results = await Promise.allSettled([pick(engine, run), pick(engine, run, pickB)])
  assert.equal(results[0]?.status, 'fulfilled')
  assert.equal(results[1]?.status, 'rejected')
  assert.equal(engine.getRun(run.id).turns.length, 1)
})
test('step timeout fails closed even when an injected test executor ignores cancellation', async t => {
  const { engine, cwd } = await fixture(t, () => new Promise(() => {}))
  const template = structuredClone(BUILTIN_TEMPLATES[1]!)
  template.steps[0]!.timeoutMs = 30
  await engine.saveTemplate({ ...template, id: 'timeout-case' })
  const failed = await wait(engine, await pick(engine, await start(engine, cwd, 'timeout-case')), 'failed')
  assert.equal(failed.error, 'step_timeout')
  assert.equal(failed.turns[0]?.error, 'step_timeout')
})
test('formatRunModeSummary avoids duplicate simulated prefix in zh and en', () => {
  const tZh = (key: keyof typeof zh) => zh[key]
  const tEn = (key: keyof typeof en) => en[key]
  assert.equal(formatRunModeSummary('simulated', tZh), zh.preview)
  assert.ok(!formatRunModeSummary('simulated', tZh).startsWith('模拟预览：模拟预览'))
  assert.equal(formatRunModeSummary('simulated', tEn), en.preview)
  assert.ok(!formatRunModeSummary('simulated', tEn).startsWith('Simulated preview: Simulated preview'))
  assert.equal(formatRunModeSummary('provider', tZh), `${zh.provider} — ${zh.providerWarning}`)
  assert.equal(formatRunModeSummary('provider', tEn), `${en.provider} — ${en.providerWarning}`)
})
test('computeDagLayout keeps pills inside bounds and clear of other pills and horizontal edge segments', () => {
  for (const template of BUILTIN_TEMPLATES) {
    const layout = computeDagLayout(template)
    for (let i = 0; i < layout.routedEdges.length; i++) {
      const a = layout.routedEdges[i]!
      const aLeft = a.laneX - a.pillWidth / 2
      const aRight = a.laneX + a.pillWidth / 2
      const aTop = a.labelY - PILL_H / 2
      const aBottom = a.labelY + PILL_H / 2
      assert.ok(aLeft >= 0 && aRight <= layout.width && aTop >= 0 && aBottom <= layout.height, `${template.id}:${a.key} out of bounds`)
      for (let j = 0; j < layout.routedEdges.length; j++) {
        if (i === j) continue
        const b = layout.routedEdges[j]!
        const bLeft = b.laneX - b.pillWidth / 2
        const bRight = b.laneX + b.pillWidth / 2
        const bTop = b.labelY - PILL_H / 2
        const bBottom = b.labelY + PILL_H / 2
        const pillOverlap = aLeft < bRight && aRight > bLeft && aTop < bBottom && aBottom > bTop
        assert.equal(pillOverlap, false, `${template.id}: pills overlap ${a.key} vs ${b.key}`)
        const fromCrosses = b.laneX >= aLeft && Math.min(b.fromX, b.laneX) <= aRight && b.fromY >= aTop && b.fromY <= aBottom
        const toCrosses = b.laneX >= aLeft && Math.min(b.toX, b.laneX) <= aRight && b.toY >= aTop && b.toY <= aBottom
        assert.equal(fromCrosses || toCrosses, false, `${template.id}: pill ${a.key} crosses horizontal edge ${b.key}`)
      }
    }
  }
})
