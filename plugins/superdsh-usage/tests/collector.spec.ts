import { describe, expect, it } from 'vitest'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import { aggregateUsage, extractSessionUsageRecords } from '../src/collector.ts'
import { estimateRecordCostCny } from '../src/pricing.ts'
import { formatCompactNumber, formatCurrencyCny, formatDeltaPct, formatRecordsCsv } from '../src/client/format.ts'
import { en, zh } from '../src/client/locales.ts'

function makeHeader(overrides: Partial<Omit<SessionHeader, 'id'> & { id?: string; agentPreset?: string; cwd?: string }> = {}) {
  return {
    id: 'session-1',
    version: 4,
    createdAt: 1_700_000_000_000,
    cwd: '/tmp/workspace-alpha',
    agentPreset: 'standard',
    ...overrides,
  } as unknown as SessionHeader & { agentPreset?: string; cwd?: string }
}

describe('pricing helper', () => {
  it('computes published CNY cost and cache savings for DeepSeek Flash models', () => {
    const priced = estimateRecordCostCny('deepseek-account', 'deepseek-v4.1-flash', {
      uncachedInputTokens: 500_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 0,
      outputTokens: 100_000,
    })
    expect(priced.costCny).toBeCloseTo(1.0 + 0.04 + 0.8, 6)
    expect(priced.cacheSavedCny).toBeCloseTo(1.96, 6)
  })

  it('returns null cost instead of guessing for unpriced custom or third-party models', () => {
    const unpriced = estimateRecordCostCny('ollama', 'qwen2.5:14b', {
      uncachedInputTokens: 2000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 500,
    })
    expect(unpriced.costCny).toBeNull()
    expect(unpriced.cacheSavedCny).toBe(0)
  })
})

describe('session log usage extraction and aggregation', () => {
  const dayMs = 86_400_000
  const baseNow = Date.UTC(2026, 11, 12, 10, 5, 0) // 2026-12-12 18:05 UTC+8

  it('deduplicates same turn/step updates, honors llm/retry-started, and skips inherited prefix events', () => {
    const events = [
      {
        seq: 0,
        time: baseNow - 5000,
        type: 'request/header',
        data: { header: { config: { provider: 'deepseek-account', model: 'deepseek-v4.1-flash' } } },
      },
      // Inherited prefix event (seq < inheritedEventCount = 2) -> skipped
      {
        seq: 1,
        time: baseNow - 4000,
        type: 'assistant/message',
        data: { turn: 0, step: 0, usage: { inputTokens: 9999, outputTokens: 9999 } },
      },
      // Attempt replaced by settled message on same turn/step
      {
        seq: 2,
        time: baseNow - 3000,
        type: 'assistant/attempt',
        data: { turn: 1, step: 0, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 100, outputTokens: 20 } } }] },
      },
      {
        seq: 3,
        time: baseNow - 2000,
        type: 'assistant/message',
        data: { turn: 1, step: 0, usage: { inputTokens: 1000, cacheReadTokens: 8000, outputTokens: 500 } },
      },
      // Explicit retry keeps previous attempt AND counts new attempt
      {
        seq: 4,
        time: baseNow - 1500,
        type: 'assistant/attempt',
        data: { turn: 2, step: 0, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 300, outputTokens: 50 } } }] },
      },
      {
        seq: 5,
        time: baseNow - 1200,
        type: 'llm/retry-started',
        data: { turn: 2, step: 0 },
      },
      {
        seq: 6,
        time: baseNow - 1000,
        type: 'assistant/message',
        data: { turn: 2, step: 0, usage: { inputTokens: 400, cacheReadTokens: 2000, outputTokens: 100 } },
      },
      // Side prediction extraction
      {
        seq: 7,
        time: baseNow - 800,
        type: 'input/prediction',
        data: { phase: 'request', requestId: 'p1', request: { provider: 'ollama', model: 'llama3' } },
      },
      {
        seq: 8,
        time: baseNow - 500,
        type: 'input/prediction',
        data: { phase: 'result', requestId: 'p1', usage: { inputTokens: 200, outputTokens: 50 } },
      },
    ] as unknown as SessionEvent[]

    const records = extractSessionUsageRecords(makeHeader({ agentPreset: 'research' }), events, 2)
    expect(records).toHaveLength(4)
    expect(records.map(r => r.totalTokens)).toEqual([9500, 350, 2500, 250])
    expect(records[0]?.mode).toBe('research')
    expect(records[0]?.project).toBe('workspace-alpha')
    expect(records[3]?.kind).toBe('prediction')
    expect(records[3]?.costCny).toBeNull()
  })

  it('filters by time range and mode, computes period deltas, breakdowns, heatmap streaks, and 30d distribution', () => {
    const headerMain = makeHeader({ id: 's-main', cwd: '/repo/app-one', agentPreset: 'standard' })
    const headerReview = makeHeader({ id: 's-review', cwd: '/repo/app-two', agentPreset: 'review' })

    const records = [
      ...extractSessionUsageRecords(headerMain, [
        { seq: 0, time: baseNow - 2 * dayMs, type: 'request/header', data: { header: { config: { provider: 'deepseek-account', model: 'deepseek-v4.1-flash' } } } },
        { seq: 1, time: baseNow - 2 * dayMs, type: 'assistant/message', data: { turn: 0, step: 0, usage: { inputTokens: 1000, cacheReadTokens: 9000, outputTokens: 500 } } },
        { seq: 2, time: baseNow - dayMs, type: 'assistant/message', data: { turn: 1, step: 0, usage: { inputTokens: 2000, cacheReadTokens: 8000, outputTokens: 1000 } } },
        { seq: 3, time: baseNow - 10 * dayMs, type: 'assistant/message', data: { turn: 2, step: 0, usage: { inputTokens: 5000, outputTokens: 500 } } },
      ] as unknown as SessionEvent[], 0),
      ...extractSessionUsageRecords(headerReview, [
        { seq: 0, time: baseNow - 1000, type: 'request/header', data: { header: { config: { provider: 'openai', model: 'gpt-5' } } } },
        { seq: 1, time: baseNow - 1000, type: 'assistant/message', data: { turn: 0, step: 0, usage: { inputTokens: 4000, outputTokens: 1000 } } },
      ] as unknown as SessionEvent[], 0),
    ]

    const sevenDay = aggregateUsage(records, { range: '7d', mode: 'all', now: baseNow, tzOffsetMinutes: 480, sessionCount: 2 })
    expect(sevenDay.recordCount).toBe(3)
    expect(sevenDay.summary.totalTokens).toBe(10500 + 11000 + 5000)
    expect(sevenDay.summary.requests).toBe(3)
    expect(sevenDay.summary.pricedRequests).toBe(2)
    expect(sevenDay.summary.unpricedRequests).toBe(1)
    expect(sevenDay.summary.unpricedTokens).toBe(5000)
    expect(sevenDay.summary.deltas.tokensPct).toBeCloseTo(((26500 - 5500) / 5500) * 100, 3)

    const sumModelShare = sevenDay.breakdowns.model.reduce((sum, row) => sum + row.sharePct, 0)
    expect(sumModelShare).toBeCloseTo(100, 4)
    expect(sevenDay.breakdowns.project.map(p => p.label)).toEqual(['app-one', 'app-two'])
    expect(sevenDay.breakdowns.mode.map(m => m.label)).toEqual(['standard', 'review'])

    expect(sevenDay.activity.activeDays).toBe(4)
    expect(sevenDay.activity.longestStreak).toBe(3)
    expect(sevenDay.activity.currentStreak).toBe(3)
    expect(sevenDay.distribution30d[18]?.requests).toBe(4)

    const reviewOnly = aggregateUsage(records, { range: 'all', mode: 'review', now: baseNow, tzOffsetMinutes: 480 })
    expect(reviewOnly.recordCount).toBe(1)
    expect(reviewOnly.summary.totalTokens).toBe(5000)
  })

  it('handles empty corpus without NaN or Infinity', () => {
    const empty = aggregateUsage([], { range: 'today', mode: 'all', now: baseNow, tzOffsetMinutes: 480, sessionCount: 0 })
    expect(empty.recordCount).toBe(0)
    expect(empty.summary.totalTokens).toBe(0)
    expect(empty.summary.cacheHitRate).toBe(0)
    expect(empty.summary.avgTokensPerHour).toBe(0)
    expect(empty.summary.avgCostPerRequestCny).toBeNull()
    expect(empty.activity.activeDays).toBe(0)
    expect(empty.activity.busiestWeekday).toBeNull()
  })
})

describe('formatting and telemetry separator audit', () => {
  it('formats compact counts, currency, deltas, and CSV cleanly without middle dots', () => {
    expect(formatCompactNumber(125_000, true)).toBe('12.5万')
    expect(formatCompactNumber(125_000, false)).toBe('125K')
    expect(formatCurrencyCny(null, '无价格')).toBe('无价格')
    expect(formatCurrencyCny(0.0042, '无价格')).toBe('¥0.0042')
    expect(formatDeltaPct(12.34)).toBe('+12.3%')

    const csv = formatRecordsCsv([])
    expect(csv).toContain('sessionId,seq,timeIso')

    for (const value of [...Object.values(zh), ...Object.values(en)]) {
      expect(value).not.toContain('·')
    }
  })
})
