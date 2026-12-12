/** Host plugin serving local session assistant reply text prepared for browser speech synthesis. */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { BlockList, isIP } from 'node:net'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-query'
import { extractAssistantMessageMarkdown, markdownToSpeakableText, splitSpeechChunks } from './speech-text.ts'
import type { VoiceMessagePayload } from './types.ts'

export const name = 'superdsh-voice'
export const inject = ['webServer', 'sessionQuery']

export const ROUTE_VOICE_MESSAGE = '/api/superdsh-voice/message'

const MAX_PARAM_LENGTH = 256
const SAFE_ID_PATTERN = /^[A-Za-z0-9_.:-]+$/u

const loopbackAddresses = new BlockList()
loopbackAddresses.addSubnet('127.0.0.0', 8, 'ipv4')
loopbackAddresses.addSubnet('::1', 128, 'ipv6')

function isLoopbackRequest(req: IncomingMessage, expectedPort: number): boolean {
  const remoteAddress = req.socket.remoteAddress
  const host = req.headers.host
  if (remoteAddress === undefined || host === undefined) return false
  const address = remoteAddress.replace(/^\[|\]$/gu, '').split('%', 1)[0] ?? ''
  const family = isIP(address)
  if (family === 0 || !loopbackAddresses.check(address, family === 4 ? 'ipv4' : 'ipv6')) return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  try {
    const authority = new URL(`http://${host}`)
    return authority.protocol === 'http:'
      && authority.hostname === '127.0.0.1'
      && Number(authority.port || '80') === expectedPort
  } catch {
    return false
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(body))
}

function parseSafeId(value: string | null): string | undefined {
  if (value === null) return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > MAX_PARAM_LENGTH) return undefined
  if (!SAFE_ID_PATTERN.test(trimmed)) return undefined
  return trimmed
}

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_VOICE_MESSAGE,
    handler: async (req, res) => {
      const expectedPort = ctx.webServer.port
      if (expectedPort === undefined || !isLoopbackRequest(req, expectedPort)) {
        sendJson(res, 403, { error: 'voice request authority rejected' })
        return
      }
      if (req.method !== 'GET') {
        res.setHeader('allow', 'GET')
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }

      const reqUrl = new URL(req.url ?? ROUTE_VOICE_MESSAGE, `http://127.0.0.1:${expectedPort}`)
      const sessionId = parseSafeId(reqUrl.searchParams.get('sessionId'))
      const messageId = parseSafeId(reqUrl.searchParams.get('messageId'))
      if (sessionId === undefined || messageId === undefined) {
        sendJson(res, 400, { error: 'invalid sessionId or messageId' })
        return
      }
      const skipParam = reqUrl.searchParams.get('skipCodeBlocks')
      const skipCodeBlocks = skipParam !== '0' && skipParam !== 'false'

      try {
        const obs = await ctx.sessionQuery.observeSession(sessionId as SessionId, { projectionMode: 'none' })
        let markdown: string | undefined
        try {
          markdown = extractAssistantMessageMarkdown(obs.events, messageId)
        } finally {
          obs[Symbol.dispose]()
        }
        if (markdown === undefined) {
          sendJson(res, 404, { error: 'message-not-found' })
          return
        }
        const speakableText = markdownToSpeakableText(markdown, { skipCodeBlocks })
        const chunks = splitSpeechChunks(speakableText)
        const payload: VoiceMessagePayload = {
          sessionId,
          messageId,
          markdown,
          speakableText,
          chunks,
        }
        sendJson(res, 200, payload)
      } catch (cause) {
        ctx.logger.warn(`superdsh-voice: failed reading message ${messageId} in session ${sessionId}: ${
          cause instanceof Error ? cause.message : String(cause)
        }`)
        sendJson(res, 500, { error: 'failed to read session message' })
      }
    },
  }), 'superdsh-voice: http-route')
}
