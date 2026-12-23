/** Mirrors the local owner request checks in superdsh-workflow. */
import type { IncomingMessage } from 'node:http'
import { BlockList, isIP } from 'node:net'

export interface WorkflowPeer { readonly principal?: { readonly kind?: string }; readonly signal?: AbortSignal }
const loopback = new BlockList()
loopback.addSubnet('127.0.0.0', 8, 'ipv4')
loopback.addAddress('::1', 'ipv6')
export function workflowReadAllowed(req: IncomingMessage, port: number | undefined, peer?: WorkflowPeer): boolean {
  if (!port || peer?.principal?.kind !== 'owner' || peer.signal?.aborted || req.headers.host !== `127.0.0.1:${port}`) return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const address = req.socket.remoteAddress ?? ''
  const family = isIP(address)
  return family !== 0 && loopback.check(address, family === 4 ? 'ipv4' : 'ipv6')
}
export function workflowMutationAllowed(req: IncomingMessage, port: number | undefined, peer?: WorkflowPeer): boolean {
  if (!workflowReadAllowed(req, port, peer)) return false
  if (req.headers.origin !== undefined) return req.headers.origin === `http://127.0.0.1:${port}`
  if (req.headers['sec-fetch-site'] !== undefined) return false
  // Transport selector only. The Host, not this cookie shape check, authenticates the owner.
  const cookies = (req.headers.cookie ?? '').split(';').map(value => value.trim()).filter(value => value.startsWith('dsh-desktop-session='))
  return cookies.length === 1 && /^dsh-desktop-session=[A-Za-z0-9_-]{43}$/u.test(cookies[0]!)
}
