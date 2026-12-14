import http from 'node:http'
import https from 'node:https'
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import tls from 'node:tls'

const CONNECT_TIMEOUT_MS = 8_000
const FIRST_BYTE_TIMEOUT_MS = 12_000

export interface RestrictedPinnedAddress {
  readonly address: string
  readonly family: 4 | 6
}

export interface RestrictedGetResponse {
  readonly statusCode: number
  readonly headers: IncomingHttpHeaders
  readonly body: Buffer
}

/** Read an environment variable regardless of case, ignoring blank strings. */
function envValue(env: NodeJS.ProcessEnv, ...names: string[]): string | undefined {
  for (const name of names) {
    for (const candidate of [name, name.toLowerCase()]) {
      const value = env[candidate]?.trim()
      if (value !== undefined && value !== '') return value
    }
  }
  return undefined
}

/** Match NO_PROXY rules against an HTTPS hostname and port. */
function isBypassedByNoProxy(targetUrl: URL, noProxyRaw: string | undefined): boolean {
  if (noProxyRaw === undefined || noProxyRaw === '') return false
  const hostname = targetUrl.hostname.replace(/^\[|\]$/gu, '').toLowerCase()
  const targetPort = targetUrl.port || '443'
  for (const token of noProxyRaw.split(',')) {
    const rule = token.trim().toLowerCase()
    if (rule === '') continue
    if (rule === '*') return true
    const portSplit = rule.lastIndexOf(':')
    const hasPort = portSplit > 0 && !rule.includes(']') && /^\d+$/u.test(rule.slice(portSplit + 1))
    const ruleHost = (hasPort ? rule.slice(0, portSplit) : rule).replace(/^\[|\]$/gu, '').replace(/^\./u, '')
    const rulePort = hasPort ? rule.slice(portSplit + 1) : undefined
    if (rulePort !== undefined && rulePort !== targetPort) continue
    if (hostname === ruleHost || hostname.endsWith(`.${ruleHost}`)) return true
  }
  return false
}

/**
 * Resolve an HTTP/HTTPS proxy URL from environment variables for an HTTPS target URL.
 * Returns `undefined` when no supported proxy is configured or `NO_PROXY` bypasses the target.
 */
export function resolveEnvHttpsProxy(targetUrl: URL, env: NodeJS.ProcessEnv = process.env): URL | undefined {
  if (targetUrl.protocol !== 'https:') return undefined
  if (isBypassedByNoProxy(targetUrl, envValue(env, 'NO_PROXY'))) return undefined
  const raw = envValue(env, 'HTTPS_PROXY', 'ALL_PROXY')
  if (raw === undefined) return undefined
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    return parsed
  } catch {
    return undefined
  }
}

/**
 * Open an end-to-end TLS socket to `targetUrl` through an HTTP(S) `CONNECT` proxy tunnel.
 * Origin TLS verification (`servername: targetUrl.hostname`) remains fully enforced.
 */
export function openHttpsProxySocket(
  proxyUrl: URL,
  targetUrl: URL,
  signal: AbortSignal,
  onTimeoutError: () => Error,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (cb: () => void) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      cb()
    }
    const targetHost = targetUrl.hostname.replace(/^\[|\]$/gu, '')
    const authority = `${isIP(targetHost) === 6 ? `[${targetHost}]` : targetHost}:${targetUrl.port || '443'}`
    const headers: Record<string, string> = {
      host: authority,
      'user-agent': 'dsh-community-market/0.1',
    }
    if (proxyUrl.username !== '' || proxyUrl.password !== '') {
      const creds = `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`
      headers['proxy-authorization'] = `Basic ${Buffer.from(creds).toString('base64')}`
    }
    const requester = proxyUrl.protocol === 'https:' ? https.request : http.request
    const connectReq = requester(proxyUrl, {
      method: 'CONNECT',
      path: authority,
      headers,
      timeout: CONNECT_TIMEOUT_MS,
    })
    const onAbort = () => {
      connectReq.destroy()
      finish(() => reject(signal.reason ?? onTimeoutError()))
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    connectReq.once('connect', (res, socket, head) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        finish(() => reject(new Error(`proxy CONNECT refused: ${res.statusCode ?? 0}`)))
        return
      }
      if (head.length > 0) socket.unshift(head)
      const tlsSocket = tls.connect({ socket, servername: targetHost })
      tlsSocket.once('error', cause => finish(() => reject(cause)))
      finish(() => resolve(tlsSocket))
    })
    connectReq.once('timeout', () => {
      connectReq.destroy(onTimeoutError())
    })
    connectReq.once('error', cause => finish(() => reject(cause)))
    connectReq.end()
  })
}

function readBoundedBody(
  response: IncomingMessage,
  maxBodyBytes: number,
  onOverflow: () => Error,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    response.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buffer.length
      if (size > maxBodyBytes) {
        response.destroy(onOverflow())
        return
      }
      chunks.push(buffer)
    })
    response.once('end', () => resolve(Buffer.concat(chunks)))
    response.once('error', reject)
  })
}

/**
 * Issue a bounded HTTPS GET request either pinned directly to `pinned` or tunneled
 * through an active HTTP(S) proxy when `proxyUrl` is present.
 */
export async function performRestrictedHttpsGet(options: {
  readonly url: URL
  readonly signal: AbortSignal
  readonly accept: string
  readonly maxBodyBytes: number
  readonly pinned?: RestrictedPinnedAddress
  readonly proxyUrl?: URL
  readonly checkContentLength?: boolean
  readonly onTimeoutError: () => Error
  readonly onOverflowError: () => Error
}): Promise<RestrictedGetResponse> {
  const { url, signal, accept, maxBodyBytes, pinned, proxyUrl, checkContentLength, onTimeoutError, onOverflowError } = options
  const tunnelSocket = proxyUrl === undefined
    ? undefined
    : await openHttpsProxySocket(proxyUrl, url, signal, onTimeoutError)
  return await new Promise((resolve, reject) => {
    let settled = false
    let firstByteTimer: NodeJS.Timeout | undefined
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      if (firstByteTimer !== undefined) clearTimeout(firstByteTimer)
      callback()
    }
    const requestOptions: https.RequestOptions = {
      method: 'GET',
      headers: {
        accept,
        'accept-encoding': 'identity',
        'user-agent': 'dsh-community-market/0.1',
      },
      servername: url.hostname.replace(/^\[|\]$/gu, ''),
      signal,
      timeout: CONNECT_TIMEOUT_MS,
      ...(tunnelSocket !== undefined
        ? { agent: false, createConnection: () => tunnelSocket }
        : pinned !== undefined
          ? {
              lookup: (_hostname, lookupOpts, callback) => {
                if (lookupOpts.all) callback(null, [pinned])
                else callback(null, pinned.address, pinned.family)
              },
            }
          : {}),
    }
    const request = https.request(url, requestOptions, (response) => {
      if (firstByteTimer !== undefined) {
        clearTimeout(firstByteTimer)
        firstByteTimer = undefined
      }
      if (checkContentLength === true) {
        const contentLength = Number(response.headers['content-length'])
        if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
          response.destroy()
          finish(() => reject(onOverflowError()))
          return
        }
      }
      void readBoundedBody(response, maxBodyBytes, onOverflowError).then(
        body => finish(() => resolve({
          statusCode: response.statusCode ?? 0,
          headers: response.headers,
          body,
        })),
        cause => finish(() => reject(cause)),
      )
    })
    firstByteTimer = setTimeout(() => {
      request.destroy(onTimeoutError())
    }, FIRST_BYTE_TIMEOUT_MS)
    request.once('error', (cause) => {
      tunnelSocket?.destroy()
      finish(() => reject(cause))
    })
    request.once('timeout', () => request.destroy(onTimeoutError()))
    request.end()
  })
}
