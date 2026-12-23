/** Owner-local JSON and event-stream endpoints for the orchestrator. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { workflowMutationAllowed, workflowReadAllowed } from './request-authority.ts'
import type { WorkflowPeer } from './request-authority.ts'
import { fields, OrchestratorError, sessionId } from './store.ts'
import type { OrchestratorService } from './service.ts'

const prefix = '/api/superdsh-orchestrator/'
const maxBody = 128 * 1024
interface RouteHost {
  readonly port: number | undefined
  register(route: {
    kind: 'exact'; path: string; auth: 'required';
    handler: (req: IncomingMessage, res: ServerResponse, peer?: WorkflowPeer) => Promise<void>;
  }): () => void
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/iu.test(req.headers['content-type'] ?? '')) {
    throw new OrchestratorError('expected_json')
  }
  if (Number(req.headers['content-length']) > maxBody) {
    req.resume()
    throw new OrchestratorError('body_too_large', 413)
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > maxBody) {
      req.resume()
      throw new OrchestratorError('body_too_large', 413)
    }
    chunks.push(bytes)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new OrchestratorError('invalid_json') }
}

export function registerOrchestratorRoutes(host: RouteHost, service: OrchestratorService, onError: () => void): () => void {
  const cleanups: (() => void)[] = []
  const streams = new Set<() => void>()

  function events(res: ServerResponse, signal?: AbortSignal): void {
    if (streams.size >= 16) throw new OrchestratorError('event_stream_limit', 429)
    if (res.destroyed || signal?.aborted) return
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff', 'x-accel-buffering': 'no',
    })
    const write = (value: string) => {
      if (!res.write(value)) close()
    }
    const unsubscribe = service.subscribe(event => write('data: ' + JSON.stringify(event) + '\n\n'))
    const timer = setInterval(() => write(': keep-alive\n\n'), 25_000)
    timer.unref()
    function close() {
      if (!streams.delete(close)) return
      clearInterval(timer)
      unsubscribe()
      signal?.removeEventListener('abort', close)
      res.removeListener('close', close)
      if (!res.destroyed) res.end()
    }
    streams.add(close)
    res.once('close', close)
    signal?.addEventListener('abort', close, { once: true })
    write(': connected\n\n')
  }

  type Handler = (params: URLSearchParams, body: unknown) => unknown
  function register(path: string, get?: Handler, post?: Handler) {
    cleanups.push(host.register({ kind: 'exact', path: prefix + path, auth: 'required', handler: async (req, res, peer) => {
      const send = (status: number, body: unknown) => {
        if (res.destroyed) return
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        res.end(JSON.stringify(body))
      }
      const allowed = () => req.method === 'POST'
        ? workflowMutationAllowed(req, host.port, peer)
        : workflowReadAllowed(req, host.port, peer)
      if (!allowed()) { send(403, { code: 'forbidden' }); return }
      const handler = req.method === 'GET' ? get : req.method === 'POST' ? post : undefined
      if (!handler) {
        res.setHeader('Allow', [get && 'GET', post && 'POST'].filter(Boolean).join(', '))
        send(405, { code: 'method_not_allowed' })
        return
      }
      try {
        if (path === 'events') { events(res, peer?.signal); return }
        const body = req.method === 'POST' ? await readJson(req) : undefined
        if (!allowed()) { send(403, { code: 'forbidden' }); return }
        const params = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams
        send(200, await handler(params, body))
      } catch (error) {
        if (error instanceof OrchestratorError) send(error.status, { code: error.code })
        else { onError(); send(500, { code: 'orchestrator_storage_error' }) }
      }
    } }))
  }
  function dispose() {
    for (const stop of cleanups) stop()
    for (const close of streams) close()
  }
  try {
    register('state', () => service.getState())
    register('session', async params => {
      const id = sessionId(params.get('id'))
      await service.refreshCatalog()
      return service.getSessionState(id)
    }, (_, body) => {
      const { sessionId: id, override } = fields(body, ['sessionId', 'override'])
      return service.setSessionOverride(sessionId(id), override)
    })
    register('config', undefined, async (_, body) => {
      await service.updateConfig(body)
      return service.getState()
    })
    register('events', () => {})
  } catch (error) { dispose(); throw error }
  return dispose
}
