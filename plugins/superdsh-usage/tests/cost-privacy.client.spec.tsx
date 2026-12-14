// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildExportJson, formatRecordsCsv } from '../src/client/format.ts'
import { zh, type UsageLocaleKey } from '../src/client/locales.ts'
import { UsageDashboardPage } from '../src/client/UsageDashboard.tsx'
import type { UsageDashboardResponse } from '../src/types.ts'

const SAMPLE_RESPONSE: UsageDashboardResponse = {
  generatedAt: Date.UTC(2026, 11, 14, 12, 0, 0),
  range: '7d',
  mode: 'all',
  sessionCount: 2,
  recordCount: 2,
  availableModes: ['standard', 'research', 'review', 'chat'],
  summary: {
    totalTokens: 12000,
    uncachedInputTokens: 4000,
    cacheReadTokens: 6000,
    cacheWriteTokens: 1000,
    outputTokens: 1000,
    requests: 2,
    estimatedCostCny: 12.34,
    avgTokensPerRequest: 6000,
    avgCostPerRequestCny: 6.17,
    pricedRequests: 2,
    unpricedRequests: 0,
    unpricedTokens: 0,
    cacheHitRate: 50,
    cacheSavedCny: 3.21,
    activeHoursInWindow: 1,
    totalWindowHours: 168,
    avgTokensPerHour: 12000,
    avgRequestsPerHour: 2,
    deltas: { tokensPct: 10, requestsPct: 5, costPct: 8 },
    sparklines: { tokens: [5000, 7000], requests: [1, 1], cost: [5.1, 7.24] },
  },
  hourly: {
    currentHour: 12,
    groups: [
      {
        key: 'deepseek-chat',
        label: 'deepseek-chat',
        color: '#2563eb',
        totalTokens: 12000,
        totalRequests: 2,
        totalCostCny: 12.34,
      },
    ],
    bins: [
      {
        hour: 12,
        totalTokens: 12000,
        totalRequests: 2,
        totalCostCny: 12.34,
        byGroup: {
          'deepseek-chat': { tokens: 12000, requests: 2, costCny: 12.34 },
        },
      },
    ],
    busiestHour: 12,
    busiestHourTokens: 12000,
    activeHours: 1,
    avgPerActiveHourTokens: 12000,
    avgPerActiveHourRequests: 2,
    avgPerActiveHourCostCny: 12.34,
    hoursAbove30dMean: 0,
  },
  breakdowns: {
    model: [
      {
        key: 'deepseek-chat',
        label: 'deepseek-chat',
        color: '#2563eb',
        tokens: 12000,
        uncachedInputTokens: 4000,
        cacheReadTokens: 6000,
        cacheWriteTokens: 1000,
        outputTokens: 1000,
        requests: 2,
        costCny: 12.34,
        unpricedRequests: 0,
        sharePct: 100,
      },
    ],
    project: [],
    mode: [],
    kind: [],
  },
  activity: {
    totalDays: 365,
    activeDays: 1,
    avgDailyActiveTokens: 12000,
    avgDailyActiveRequests: 2,
    avgDailyActiveCostCny: 12.34,
    currentStreak: 1,
    longestStreak: 1,
    longestStreakStart: '2026-12-14',
    longestStreakEnd: '2026-12-14',
    busiestWeekday: 1,
    busiestWeekdayPct: 100,
    monthLabels: [{ weekIndex: 0, month: 12 }],
    cells: [
      {
        date: '2026-12-14',
        weekday: 1,
        weekIndex: 0,
        tokens: 12000,
        requests: 2,
        costCny: 12.34,
        level: 4,
        isToday: true,
        inFuture: false,
      },
    ],
  },
  distribution30d: [
    { hour: 12, tokens: 12000, requests: 2, costCny: 12.34 },
  ],
  records: [
    {
      sessionId: 's1',
      seq: 1,
      time: Date.UTC(2026, 11, 14, 12, 0, 0),
      provider: 'deepseek',
      model: 'deepseek-chat',
      cwd: '/repo',
      mode: 'research',
      kind: 'chat',
      project: 'SuperDSH',
      uncachedInputTokens: 4000,
      cacheReadTokens: 6000,
      cacheWriteTokens: 1000,
      outputTokens: 1000,
      totalTokens: 12000,
      costCny: 12.34,
      cacheSavedCny: 3.21,
    },
  ],
}

const t = (key: UsageLocaleKey, params?: Record<string, unknown>): string => {
  let text = zh[key]
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v))
    }
  }
  return text
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('usage dashboard cost privacy alignment', () => {
  it('masks all currency amounts and hides cost metric/columns when balance display is disabled', async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => SAMPLE_RESPONSE,
    })))

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    let balanceHidden = true
    const listeners = new Set<() => void>()

    await act(async () => {
      root.render(
        <UsageDashboardPage
          t={t as never}
          readLocale={() => 'zh-CN'}
          readBalanceCostHidden={() => balanceHidden}
          subscribeBalanceCostHidden={(listener) => {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          }}
        />,
      )
    })

    const costCard = host.querySelector('[data-kpi="cost"]')
    expect(costCard?.textContent).toContain('¥***')
    expect(costCard?.textContent).toContain(zh.costHiddenByBalance)
    expect(costCard?.textContent).not.toContain('12.34')
    expect(host.querySelector('[data-kpi="cache"]')?.textContent).toContain('¥***')
    expect(host.textContent).not.toContain('按公开费率估算 ¥12.34')

    const metricButtons = [...host.querySelectorAll('[aria-label="Metric"] button')].map(el => el.textContent)
    expect(metricButtons).toEqual([zh.metricTokens, zh.metricRequests])

    const headers = [...host.querySelectorAll('table th')].map(el => el.textContent)
    expect(headers).not.toContain(zh.colCost)

    // Re-enabling balance display restores costs and exposes manual toggle.
    await act(async () => {
      balanceHidden = false
      for (const listener of listeners) listener()
    })

    expect(host.querySelector('[data-kpi="cost"]')?.textContent).toContain('¥12.34')
    const toggleBtn = [...host.querySelectorAll('button')].find(btn => btn.textContent === zh.hideCost)
    expect(toggleBtn).toBeDefined()

    await act(async () => {
      toggleBtn!.click()
    })
    expect(host.querySelector('[data-kpi="cost"]')?.textContent).toContain('¥***')
    expect(host.querySelector('[data-kpi="cost"]')?.textContent).toContain(zh.costHiddenHint)

    act(() => { root.unmount() })
  })

  it('redacts cost fields in JSON and CSV exports when hideCost is enabled', () => {
    const csvVisible = formatRecordsCsv(SAMPLE_RESPONSE.records)
    const csvHidden = formatRecordsCsv(SAMPLE_RESPONSE.records, { hideCost: true })
    expect(csvVisible).toContain('estimatedCostCny')
    expect(csvVisible).toContain('12.340000')
    expect(csvHidden).not.toContain('estimatedCostCny')
    expect(csvHidden).not.toContain('12.34')

    const parsedHidden = JSON.parse(buildExportJson(SAMPLE_RESPONSE, { hideCost: true })) as {
      costHidden?: boolean
      summary: { estimatedCostCny: number | null; cacheSavedCny: number | null }
      breakdowns: { model: { costCny: number | null }[] }
      records: { costCny: number | null }[]
    }
    expect(parsedHidden.costHidden).toBe(true)
    expect(parsedHidden.summary.estimatedCostCny).toBeNull()
    expect(parsedHidden.summary.cacheSavedCny).toBeNull()
    expect(parsedHidden.breakdowns.model[0]?.costCny).toBeNull()
    expect(parsedHidden.records[0]?.costCny).toBeNull()
  })
})
