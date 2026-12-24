import type { IncomingMessage, ServerResponse } from 'node:http'
import { WorkflowError } from './engine.ts'
import type { WorkflowEngine } from './engine.ts'
import { workflowMutationAllowed, workflowReadAllowed } from './request-authority.ts'
import type { WorkflowPeer } from './request-authority.ts'
import { fields, text } from './yaml.ts'

export const PREFIX = '/api/superdsh-workflow/'
const MAX_BODY = 512 * 1024
const MAX_EVENT_STREAMS = 16
interface RouteHost {
  readonly port: number | undefined
  register(route: {
    kind: 'exact'; path: string; auth: 'required';
    handler: (req: IncomingMessage, res: ServerResponse, peer?: WorkflowPeer) => Promise<void>;
  }): () => void
}
async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/iu.test(req.headers['content-type'] ?? '')) throw new WorkflowError('expected_json')
  if (Number(req.headers['content-length']) > MAX_BODY) { req.resume(); throw new WorkflowError('body_too_large', 413) }
  const chunks: Buffer[] = []
  let length = 0
  // Do not destroy the socket on a loop exit: the caller still needs its 413 response.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += bytes.length
    if (length > MAX_BODY) { req.resume(); throw new WorkflowError('body_too_large', 413) }
    chunks.push(bytes)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new WorkflowError('invalid_json') }
}
export function registerWorkflowRoutes(host: RouteHost, engine: WorkflowEngine, onError?: (error: unknown) => void): () => void {
  const dispose: (() => void)[] = []
  const streams = new Set<() => void>()
  let closed = false
  const stopRoutes = () => {
    if (closed) return
    closed = true
    for (const close of streams) close()
    for (const stop of dispose) stop()
  }
  const register = (name: string, method: 'GET' | 'POST', handle: (params: URLSearchParams, body: unknown) => unknown) => {
    dispose.push(host.register({ kind: 'exact', path: PREFIX + name, auth: 'required', handler: async (req, res, peer) => {
      const send = (status: number, body: unknown) => {
        if (res.destroyed) return
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        res.end(JSON.stringify(body))
      }
      if (!workflowReadAllowed(req, host.port, peer)) { send(403, { code: 'forbidden' }); return }
      if (req.method !== method) { res.setHeader('Allow', method); send(405, { code: 'method_not_allowed' }); return }
      if (method === 'POST' && !workflowMutationAllowed(req, host.port, peer)) { send(403, { code: 'forbidden' }); return }
      try {
        const body = method === 'POST' ? await readJson(req) : undefined
        if (!workflowReadAllowed(req, host.port, peer)) { send(403, { code: 'forbidden' }); return }
        const params = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams
        send(200, await handle(params, body) ?? { ok: true })
      } catch (error) {
        if (error instanceof WorkflowError) send(error.status, { code: error.code })
        else if (error instanceof Error && !('code' in error)) send(400, { code: 'invalid_request', message: error.message.slice(0, 250) })
        else { onError?.(error); send(500, { code: 'workflow_storage_error' }) }
      }
    } }))
  }
  const action = (name: string, keys: string[], handle: (id: unknown, body: Record<string, unknown>) => unknown) => {
    register(`runs/${name}`, 'POST', (_, input) => {
      const { id, ...body } = fields(input, ['id', 'revision', ...keys])
      return handle(id, body)
    })
  }
  try {
    register('state', 'GET', () => engine.getState())
    dispose.push(host.register({ kind: 'exact', path: PREFIX + 'events', auth: 'required', handler: async (req, res, peer) => {
      const send = (status: number, body: unknown) => {
        if (res.destroyed) return
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        res.end(JSON.stringify(body))
      }
      if (!workflowReadAllowed(req, host.port, peer)) { send(403, { code: 'forbidden' }); return }
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); send(405, { code: 'method_not_allowed' }); return }
      if (closed || res.destroyed) return
      if (streams.size >= MAX_EVENT_STREAMS) { send(429, { code: 'event_stream_limit' }); return }

      const signal = peer?.signal
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store',
        'connection': 'keep-alive', 'x-content-type-options': 'nosniff', 'x-accel-buffering': 'no',
      })
      const write = (value: string) => {
        if (res.destroyed || !res.write(value)) close()
      }
      const unsubscribe = engine.subscribe(event => write('event: workflow\ndata: ' + JSON.stringify(event) + '\n\n'))
      const heartbeat = setInterval(() => write(': ping\n\n'), 25_000)
      heartbeat.unref()
      function close() {
        if (!streams.delete(close)) return
        clearInterval(heartbeat)
        unsubscribe()
        res.removeListener('close', close)
        signal?.removeEventListener('abort', close)
        if (!res.destroyed) res.end()
      }

      streams.add(close)
      res.once('close', close)
      signal?.addEventListener('abort', close, { once: true })
      write('retry: 1000\n\n')
    } }))
    register('session/status', 'GET', params => engine.getSessionStatus(
      text(params.get('sessionId'), 128, 'session id'),
      params.get('runId') === null ? undefined : text(params.get('runId'), 80, 'run id'),
    ))
    register('suggestions/start', 'POST', (_, body) => engine.startSuggestion(body))
    register('suggestions/dismiss', 'POST', (_, body) => engine.dismissSuggestion(body))
    register('runners/probe', 'GET', () => engine.probeRunners())
    register('run', 'GET', params => engine.getRun(params.get('id')))
    register('templates', 'POST', (_, body) =>
      engine.importTemplate(text(fields(body, ['document']).document, MAX_BODY, 'document')))
    register('templates/save', 'POST', (_, body) => engine.saveTemplate(body))
    register('templates/export', 'GET', params => ({ document: engine.exportTemplateYaml(text(params.get('id'), 64, 'template id')) }))
    register('templates/delete', 'POST', (_, body) => engine.deleteTemplate(text(fields(body, ['id']).id, 64, 'template id')))
    register('settings', 'POST', (_, body) => engine.updateSettings(body))
    register('runs/start', 'POST', (_, body) => engine.startRun(body))
    action('pick', ['selection'], (id, body) => engine.submitPick(id, body))
    action('review', ['outcome', 'feedback'], (id, body) => engine.submitReview(id, body))
    action('input', ['outcome', 'feedback'], (id, body) => engine.submitHumanInput(id, body))
    action('retry', [], (id, body) => engine.retryStep(id, body.revision))
    action('cancel', [], (id, body) => engine.cancelRun(id, body.revision))
  } catch (error) { stopRoutes(); throw error }
  return stopRoutes
}
