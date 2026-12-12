/** Host plugin serving aggregated local Token usage statistics over HTTP. */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { BlockList, isIP } from 'node:net'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-session-query'
import { aggregateUsage, extractSessionUsageRecords } from './collector.ts'
import type { UsageRange, UsageRecord } from './types.ts'

export const name = 'superdsh-usage'
export const inject = ['webServer', 'sessionQuery']

export const ROUTE_USAGE_SUMMARY = '/api/superdsh-usage/summary'
const CACHE_TTL_MS = 2000

const VALID_RANGES = new Set<UsageRange>(['today', '7d', '30d', '90d', '1y', 'all'])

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

function parseRange(value: string | null): UsageRange {
  if (value !== null && VALID_RANGES.has(value as UsageRange)) {
    return value as UsageRange
  }
  return '7d'
}

function parseTzOffset(value: string | null): number {
  if (value === null) return 480
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < -840 || parsed > 840) return 480
  return Math.trunc(parsed)
}

export function apply(ctx: Context): void {
  let cached: { readonly at: number; readonly sessionCount: number; readonly records: readonly UsageRecord[] } | undefined

  const loadCorpusRecords = async (forceRefresh: boolean): Promise<{ readonly sessionCount: number; readonly records: readonly UsageRecord[] }> => {
    const now = Date.now()
    if (!forceRefresh && cached !== undefined && now - cached.at < CACHE_TTL_MS) {
      return cached
    }
    const sessions = await ctx.sessionQuery.listSessions()
    const collected: UsageRecord[] = []
    for (const item of sessions) {
      try {
        const obs = await ctx.sessionQuery.observeSession(item.header.id, { projectionMode: 'none' })
        try {
          collected.push(...extractSessionUsageRecords(obs.header, obs.events, obs.inheritedEventCount))
        } finally {
          obs[Symbol.dispose]()
        }
      } catch (cause) {
        ctx.logger.warn(`superdsh-usage: skipped unreadable session ${item.header.id}: ${
          cause instanceof Error ? cause.message : String(cause)
        }`)
      }
    }
    cached = { at: Date.now(), sessionCount: sessions.length, records: collected }
    return cached
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_USAGE_SUMMARY,
    handler: async (req, res) => {
      const expectedPort = ctx.webServer.port
      if (expectedPort === undefined || !isLoopbackRequest(req, expectedPort)) {
        sendJson(res, 403, { error: 'usage request authority rejected' })
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'usage summary requires GET' })
        return
      }
      try {
        const requestUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
        const range = parseRange(requestUrl.searchParams.get('range'))
        const mode = requestUrl.searchParams.get('mode')?.trim() || 'all'
        const tzOffsetMinutes = parseTzOffset(requestUrl.searchParams.get('tzOffset'))
        const forceRefresh = requestUrl.searchParams.get('refresh') === '1'
        const corpus = await loadCorpusRecords(forceRefresh)
        const payload = aggregateUsage(corpus.records, {
          range,
          mode,
          now: Date.now(),
          tzOffsetMinutes,
          sessionCount: corpus.sessionCount,
        })
        sendJson(res, 200, payload)
      } catch (cause) {
        ctx.logger.error(`superdsh-usage: failed to aggregate usage: ${
          cause instanceof Error ? cause.message : String(cause)
        }`)
        sendJson(res, 500, { error: 'failed to read local usage history' })
      }
    },
  }), 'superdsh-usage: http route')
}

export * from './types.ts'
export { findRate, estimateRecordCostCny } from './pricing.ts'
export { extractSessionUsageRecords, aggregateUsage } from './collector.ts'
