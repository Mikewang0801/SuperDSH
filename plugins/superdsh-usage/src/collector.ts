/** Pure session-log usage extraction and Kettu-style analytics aggregation. */

import { basename } from 'node:path'
import { lastAssistantStreamChunk, type TokenUsage } from '@deepseek-ai/dsh-llm'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import { estimateRecordCostCny } from './pricing.ts'
import type {
  ActivityHeatmapSection,
  BreakdownRow,
  HeatmapCell,
  HourlyDistributionBin,
  HourlySeriesGroup,
  HourlyStackBin,
  HourlyUsageSection,
  UsageBreakdownDimension,
  UsageDashboardResponse,
  UsageKpiBlock,
  UsageRange,
  UsageRecord,
  UsageRequestKind,
} from './types.ts'

const CHART_PALETTE = [
  '#4f7cff',
  '#8b5cf6',
  '#14b8a6',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
  '#f97316',
] as const

const OTHER_COLOR = '#6b7280'
const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 86_400_000
const DEFAULT_TZ_OFFSET_MINUTES = 480

interface RouteConfig {
  readonly provider: string
  readonly model: string
}

interface RawEventShape {
  readonly seq: number
  readonly time: number
  readonly type: string
  readonly data?: Record<string, unknown>
}

interface MutableBucketTotals {
  tokens: number
  requests: number
  costCny: number
}

function projectNameFromCwd(cwd: string | undefined): { readonly cwd: string | null; readonly project: string } {
  if (cwd === undefined || cwd.trim() === '') {
    return { cwd: null, project: '未绑定工作区' }
  }
  const normalized = cwd.replace(/[\\/]+$/u, '')
  const leaf = basename(normalized)
  return { cwd, project: leaf === '' ? normalized : leaf }
}

function normalizeUsage(usage: unknown): TokenUsage | undefined {
  if (typeof usage !== 'object' || usage === null) return undefined
  const record = usage as Record<string, unknown>
  const inputTokens = typeof record.inputTokens === 'number' && Number.isFinite(record.inputTokens) ? Math.max(0, record.inputTokens) : 0
  const outputTokens = typeof record.outputTokens === 'number' && Number.isFinite(record.outputTokens) ? Math.max(0, record.outputTokens) : 0
  const cacheReadTokens = typeof record.cacheReadTokens === 'number' && Number.isFinite(record.cacheReadTokens) ? Math.max(0, record.cacheReadTokens) : 0
  const cacheWriteTokens = typeof record.cacheWriteTokens === 'number' && Number.isFinite(record.cacheWriteTokens) ? Math.max(0, record.cacheWriteTokens) : 0
  if (inputTokens === 0 && outputTokens === 0 && cacheReadTokens === 0 && cacheWriteTokens === 0) return undefined
  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens }
}

function readRoute(value: unknown): RouteConfig | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const obj = value as Record<string, unknown>
  if (typeof obj.provider === 'string' && typeof obj.model === 'string') {
    return { provider: obj.provider, model: obj.model }
  }
  return undefined
}

function makeRecord(params: {
  sessionId: string
  seq: number
  time: number
  provider: string
  model: string
  cwd: string | null
  project: string
  mode: string
  kind: UsageRequestKind
  usage: TokenUsage
}): UsageRecord {
  const uncachedInputTokens = params.usage.inputTokens
  const cacheReadTokens = params.usage.cacheReadTokens ?? 0
  const cacheWriteTokens = params.usage.cacheWriteTokens ?? 0
  const outputTokens = params.usage.outputTokens
  const totalTokens = uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens
  const priced = estimateRecordCostCny(params.provider, params.model, {
    uncachedInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
  })
  return {
    sessionId: params.sessionId,
    seq: params.seq,
    time: params.time,
    provider: params.provider,
    model: params.model,
    cwd: params.cwd,
    project: params.project,
    mode: params.mode,
    kind: params.kind,
    uncachedInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    totalTokens,
    costCny: priced.costCny,
    cacheSavedCny: priced.cacheSavedCny,
  }
}

/**
 * Extract settled, deduplicated token usage records from one logical session log.
 * Replays `request/header` routes, skips fork-inherited events (`seq < inheritedEventCount`),
 * respects `llm/retry-started`, and replaces duplicate `(turn, step)` samples.
 */
export function extractSessionUsageRecords(
  header: SessionHeader & { readonly agentPreset?: string; readonly cwd?: string },
  events: readonly SessionEvent[],
  inheritedEventCount: number,
): UsageRecord[] {
  const { cwd, project } = projectNameFromCwd(header.cwd)
  const mode = typeof header.agentPreset === 'string' && header.agentPreset.length > 0
    ? header.agentPreset
    : 'standard'
  let currentRoute: RouteConfig = { provider: 'unknown', model: 'unknown' }
  let lastChat: { turn: number; step: number; seq: number } | undefined
  const pendingSide = new Map<string, RouteConfig>()
  const settled = new Map<number, UsageRecord>()

  for (const raw of events as readonly RawEventShape[]) {
    if (raw.type === 'request/header') {
      const config = readRoute((raw.data?.header as Record<string, unknown> | undefined)?.config)
      if (config !== undefined) currentRoute = config
      continue
    }
    if (raw.seq < inheritedEventCount) continue

    if (raw.type === 'memory/extraction' || raw.type === 'input/prediction') {
      const requestId = raw.data?.requestId
      if (typeof requestId !== 'string' || requestId === '') continue
      const key = `${raw.type}:${requestId}`
      if (raw.data?.phase === 'request') {
        const reqRoute = raw.type === 'input/prediction'
          ? readRoute(raw.data.request)
          : readRoute(raw.data)
        pendingSide.set(key, reqRoute ?? currentRoute)
      } else {
        const route = pendingSide.get(key) ?? currentRoute
        pendingSide.delete(key)
        const usage = normalizeUsage(raw.data?.usage)
        if (usage !== undefined) {
          settled.set(raw.seq, makeRecord({
            sessionId: header.id,
            seq: raw.seq,
            time: raw.time,
            provider: route.provider,
            model: route.model,
            cwd,
            project,
            mode,
            kind: raw.type === 'memory/extraction' ? 'memory' : 'prediction',
            usage,
          }))
        }
      }
      continue
    }

    if (raw.type === 'llm/retry-started') {
      lastChat = undefined
      continue
    }

    if (raw.type !== 'assistant/message' && raw.type !== 'assistant/attempt') continue
    const turn = typeof raw.data?.turn === 'number' ? raw.data.turn : 0
    const step = typeof raw.data?.step === 'number' ? raw.data.step : 0
    const stream = raw.data?.stream
    const rawUsage = raw.type === 'assistant/message' && raw.data?.usage !== undefined
      ? raw.data.usage
      : Array.isArray(stream)
        ? lastAssistantStreamChunk(stream as never, 'usage')?.usage
        : undefined
    const usage = normalizeUsage(rawUsage)
    if (usage === undefined) continue

    if (lastChat !== undefined && lastChat.turn === turn && lastChat.step === step) {
      settled.delete(lastChat.seq)
    }
    settled.set(raw.seq, makeRecord({
      sessionId: header.id,
      seq: raw.seq,
      time: raw.time,
      provider: currentRoute.provider,
      model: currentRoute.model,
      cwd,
      project,
      mode,
      kind: 'chat',
      usage,
    }))
    lastChat = { turn, step, seq: raw.seq }
  }

  return [...settled.values()].sort((a, b) => a.time - b.time || a.seq - b.seq)
}

function shiftedDate(epochMs: number, tzOffsetMinutes: number): Date {
  return new Date(epochMs + tzOffsetMinutes * 60_000)
}

function localDayStartMs(epochMs: number, tzOffsetMinutes: number): number {
  const shifted = shiftedDate(epochMs, tzOffsetMinutes)
  const utcDay = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate())
  return utcDay - tzOffsetMinutes * 60_000
}

function localDateKey(epochMs: number, tzOffsetMinutes: number): string {
  const shifted = shiftedDate(epochMs, tzOffsetMinutes)
  const year = String(shifted.getUTCFullYear())
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function localHourOf(epochMs: number, tzOffsetMinutes: number): number {
  return shiftedDate(epochMs, tzOffsetMinutes).getUTCHours()
}

function localWeekdayOf(epochMs: number, tzOffsetMinutes: number): number {
  return shiftedDate(epochMs, tzOffsetMinutes).getUTCDay()
}

function resolveBounds(
  range: UsageRange,
  now: number,
  tzOffsetMinutes: number,
): {
  readonly startMs: number
  readonly endMs: number
  readonly prevStartMs: number | null
  readonly prevEndMs: number | null
} {
  const todayStart = localDayStartMs(now, tzOffsetMinutes)
  if (range === 'today') {
    const elapsed = Math.max(1, now - todayStart)
    return {
      startMs: todayStart,
      endMs: now,
      prevStartMs: todayStart - MS_PER_DAY,
      prevEndMs: todayStart - MS_PER_DAY + elapsed,
    }
  }
  const days = range === '7d' ? 7
    : range === '30d' ? 30
      : range === '90d' ? 90
        : range === '1y' ? 365
          : null
  if (days === null) {
    return {
      startMs: Number.NEGATIVE_INFINITY,
      endMs: now,
      prevStartMs: null,
      prevEndMs: null,
    }
  }
  const startMs = todayStart - (days - 1) * MS_PER_DAY
  const span = Math.max(1, now - startMs)
  return {
    startMs,
    endMs: now,
    prevStartMs: startMs - span,
    prevEndMs: startMs,
  }
}

function pctDelta(current: number, previous: number | null): number | null {
  if (previous === null || previous <= 0) return null
  return ((current - previous) / previous) * 100
}

function buildSparklines(
  records: readonly UsageRecord[],
  startMs: number,
  endMs: number,
): { readonly tokens: number[]; readonly requests: number[]; readonly cost: number[] } {
  const buckets = 7
  const tokens = Array.from({ length: buckets }, () => 0)
  const requests = Array.from({ length: buckets }, () => 0)
  const cost = Array.from({ length: buckets }, () => 0)
  if (records.length === 0) return { tokens, requests, cost }

  const effectiveStart = Number.isFinite(startMs) ? startMs : records[0]!.time
  const span = Math.max(1, endMs - effectiveStart)
  for (const rec of records) {
    const rawIdx = Math.floor(((rec.time - effectiveStart) / span) * buckets)
    const idx = Math.min(buckets - 1, Math.max(0, rawIdx))
    tokens[idx] = (tokens[idx] ?? 0) + rec.totalTokens
    requests[idx] = (requests[idx] ?? 0) + 1
    cost[idx] = (cost[idx] ?? 0) + (rec.costCny ?? 0)
  }
  return { tokens, requests, cost }
}

function computeSummary(
  current: readonly UsageRecord[],
  previous: readonly UsageRecord[] | null,
  range: UsageRange,
  startMs: number,
  endMs: number,
  tzOffsetMinutes: number,
): UsageKpiBlock {
  let totalTokens = 0
  let uncachedInputTokens = 0
  let cacheReadTokens = 0
  let cacheWriteTokens = 0
  let outputTokens = 0
  let estimatedCostCny = 0
  let pricedRequests = 0
  let unpricedRequests = 0
  let unpricedTokens = 0
  let cacheSavedCny = 0
  const activeHourKeys = new Set<string>()

  for (const rec of current) {
    totalTokens += rec.totalTokens
    uncachedInputTokens += rec.uncachedInputTokens
    cacheReadTokens += rec.cacheReadTokens
    cacheWriteTokens += rec.cacheWriteTokens
    outputTokens += rec.outputTokens
    cacheSavedCny += rec.cacheSavedCny
    if (rec.costCny === null) {
      unpricedRequests += 1
      unpricedTokens += rec.totalTokens
    } else {
      pricedRequests += 1
      estimatedCostCny += rec.costCny
    }
    activeHourKeys.add(`${localDateKey(rec.time, tzOffsetMinutes)}-${String(localHourOf(rec.time, tzOffsetMinutes))}`)
  }

  const promptTokens = uncachedInputTokens + cacheReadTokens + cacheWriteTokens
  const cacheHitRate = promptTokens > 0 ? (cacheReadTokens / promptTokens) * 100 : 0

  const effectiveStart = Number.isFinite(startMs)
    ? startMs
    : current[0]?.time ?? endMs
  const windowHours = Math.max(1, Math.ceil((endMs - effectiveStart) / MS_PER_HOUR))
  const totalWindowHours = range === 'today' ? 24 : windowHours
  const divisorHours = range === 'today'
    ? Math.max(1, localHourOf(endMs, tzOffsetMinutes) + 1)
    : windowHours

  const requests = current.length
  const avgTokensPerHour = totalTokens / divisorHours
  const avgRequestsPerHour = requests / divisorHours
  const avgTokensPerRequest = requests > 0 ? totalTokens / requests : 0
  const avgCostPerRequestCny = pricedRequests > 0 ? estimatedCostCny / pricedRequests : null

  let prevTokens: number | null = null
  let prevRequests: number | null = null
  let prevCost: number | null = null
  if (previous !== null) {
    prevTokens = previous.reduce((sum, rec) => sum + rec.totalTokens, 0)
    prevRequests = previous.length
    const prevPriced = previous.filter(rec => rec.costCny !== null)
    prevCost = prevPriced.length > 0 ? prevPriced.reduce((sum, rec) => sum + (rec.costCny ?? 0), 0) : null
  }

  return {
    totalTokens,
    uncachedInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    requests,
    estimatedCostCny,
    pricedRequests,
    unpricedRequests,
    unpricedTokens,
    cacheHitRate,
    cacheSavedCny,
    activeHoursInWindow: activeHourKeys.size,
    totalWindowHours,
    avgTokensPerHour,
    avgRequestsPerHour,
    avgTokensPerRequest,
    avgCostPerRequestCny,
    deltas: {
      tokensPct: pctDelta(totalTokens, prevTokens),
      requestsPct: pctDelta(requests, prevRequests),
      costPct: pctDelta(estimatedCostCny, prevCost),
    },
    sparklines: buildSparklines(current, effectiveStart, endMs),
  }
}

function buildHourlySection(
  records: readonly UsageRecord[],
  now: number,
  tzOffsetMinutes: number,
  distribution30d: readonly HourlyDistributionBin[],
): HourlyUsageSection {
  const modelTotals = new Map<string, MutableBucketTotals>()
  for (const rec of records) {
    const current = modelTotals.get(rec.model) ?? { tokens: 0, requests: 0, costCny: 0 }
    current.tokens += rec.totalTokens
    current.requests += 1
    current.costCny += rec.costCny ?? 0
    modelTotals.set(rec.model, current)
  }

  const rankedModels = [...modelTotals.entries()].sort((a, b) => b[1].tokens - a[1].tokens)
  const topKeys = new Set(rankedModels.slice(0, 4).map(([key]) => key))
  const hasOther = rankedModels.length > 4

  const groups: HourlySeriesGroup[] = rankedModels.slice(0, 4).map(([key, totals], idx) => ({
    key,
    label: key,
    color: CHART_PALETTE[idx % CHART_PALETTE.length]!,
    totalTokens: totals.tokens,
    totalRequests: totals.requests,
    totalCostCny: totals.costCny,
  }))
  if (hasOther) {
    let otherTokens = 0
    let otherRequests = 0
    let otherCost = 0
    for (const [key, totals] of rankedModels) {
      if (topKeys.has(key)) continue
      otherTokens += totals.tokens
      otherRequests += totals.requests
      otherCost += totals.costCny
    }
    groups.push({
      key: '__other__',
      label: '其他模型',
      color: OTHER_COLOR,
      totalTokens: otherTokens,
      totalRequests: otherRequests,
      totalCostCny: otherCost,
    })
  }

  const binMap = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    totalTokens: 0,
    totalRequests: 0,
    totalCostCny: 0,
    byGroup: {} as Record<string, { tokens: number; requests: number; costCny: number }>,
  }))

  for (const rec of records) {
    const hour = localHourOf(rec.time, tzOffsetMinutes)
    const bin = binMap[hour]
    if (bin === undefined) continue
    const groupKey = topKeys.has(rec.model) ? rec.model : '__other__'
    bin.totalTokens += rec.totalTokens
    bin.totalRequests += 1
    bin.totalCostCny += rec.costCny ?? 0
    const entry = bin.byGroup[groupKey] ?? { tokens: 0, requests: 0, costCny: 0 }
    entry.tokens += rec.totalTokens
    entry.requests += 1
    entry.costCny += rec.costCny ?? 0
    bin.byGroup[groupKey] = entry
  }

  const bins: HourlyStackBin[] = binMap
  let busiestHour: number | null = null
  let busiestHourTokens = 0
  let activeHours = 0
  let sumTokens = 0
  let sumRequests = 0
  let sumCost = 0

  for (const bin of bins) {
    if (bin.totalTokens > 0 || bin.totalRequests > 0) {
      activeHours += 1
      sumTokens += bin.totalTokens
      sumRequests += bin.totalRequests
      sumCost += bin.totalCostCny
      if (bin.totalTokens > busiestHourTokens) {
        busiestHour = bin.hour
        busiestHourTokens = bin.totalTokens
      }
    }
  }

  const mean30dTokens = distribution30d.reduce((sum, bin) => sum + bin.tokens, 0) / 24
  const hoursAbove30dMean = mean30dTokens > 0
    ? bins.filter(bin => bin.totalTokens > mean30dTokens).length
    : 0

  return {
    currentHour: localHourOf(now, tzOffsetMinutes),
    groups,
    bins,
    busiestHour,
    busiestHourTokens,
    activeHours,
    avgPerActiveHourTokens: activeHours > 0 ? sumTokens / activeHours : 0,
    avgPerActiveHourRequests: activeHours > 0 ? sumRequests / activeHours : 0,
    avgPerActiveHourCostCny: activeHours > 0 ? sumCost / activeHours : 0,
    hoursAbove30dMean,
  }
}

function buildBreakdowns(records: readonly UsageRecord[]): Record<UsageBreakdownDimension, readonly BreakdownRow[]> {
  const dims: readonly UsageBreakdownDimension[] = ['model', 'project', 'mode', 'kind']
  const result = {} as Record<UsageBreakdownDimension, readonly BreakdownRow[]>

  for (const dim of dims) {
    const groups = new Map<string, {
      label: string
      tokens: number
      uncachedInputTokens: number
      cacheReadTokens: number
      cacheWriteTokens: number
      outputTokens: number
      requests: number
      costCny: number
      pricedCount: number
      unpricedRequests: number
    }>()

    let grandTokens = 0
    for (const rec of records) {
      grandTokens += rec.totalTokens
      const key = dim === 'model' ? rec.model
        : dim === 'project' ? rec.project
          : dim === 'mode' ? rec.mode
            : rec.kind
      const row = groups.get(key) ?? {
        label: key,
        tokens: 0,
        uncachedInputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
        requests: 0,
        costCny: 0,
        pricedCount: 0,
        unpricedRequests: 0,
      }
      row.tokens += rec.totalTokens
      row.uncachedInputTokens += rec.uncachedInputTokens
      row.cacheReadTokens += rec.cacheReadTokens
      row.cacheWriteTokens += rec.cacheWriteTokens
      row.outputTokens += rec.outputTokens
      row.requests += 1
      if (rec.costCny === null) {
        row.unpricedRequests += 1
      } else {
        row.pricedCount += 1
        row.costCny += rec.costCny
      }
      groups.set(key, row)
    }

    const sorted = [...groups.entries()].sort((a, b) => b[1].tokens - a[1].tokens || b[1].requests - a[1].requests)
    result[dim] = sorted.map(([key, row], idx) => ({
      key,
      label: row.label,
      color: CHART_PALETTE[idx % CHART_PALETTE.length]!,
      tokens: row.tokens,
      uncachedInputTokens: row.uncachedInputTokens,
      cacheReadTokens: row.cacheReadTokens,
      cacheWriteTokens: row.cacheWriteTokens,
      outputTokens: row.outputTokens,
      requests: row.requests,
      costCny: row.pricedCount > 0 ? row.costCny : null,
      unpricedRequests: row.unpricedRequests,
      sharePct: grandTokens > 0 ? (row.tokens / grandTokens) * 100 : 0,
    }))
  }

  return result
}

function buildActivityHeatmap(
  records: readonly UsageRecord[],
  now: number,
  tzOffsetMinutes: number,
): ActivityHeatmapSection {
  const daily = new Map<string, { tokens: number; requests: number; costCny: number }>()
  for (const rec of records) {
    const key = localDateKey(rec.time, tzOffsetMinutes)
    const entry = daily.get(key) ?? { tokens: 0, requests: 0, costCny: 0 }
    entry.tokens += rec.totalTokens
    entry.requests += 1
    entry.costCny += rec.costCny ?? 0
    daily.set(key, entry)
  }

  const todayKey = localDateKey(now, tzOffsetMinutes)
  const todayStart = localDayStartMs(now, tzOffsetMinutes)
  const todayWeekday = localWeekdayOf(now, tzOffsetMinutes)
  // Align Sunday-start columns ending in the week of today (53 weeks = 371 grid slots).
  const gridWeeks = 53
  const endOfThisWeek = todayStart + (6 - todayWeekday) * MS_PER_DAY
  const gridStart = endOfThisWeek - (gridWeeks * 7 - 1) * MS_PER_DAY

  const rawCells: Array<{
    date: string
    weekday: number
    weekIndex: number
    tokens: number
    requests: number
    costCny: number
    isToday: boolean
    inFuture: boolean
    month: number
    dayOfMonth: number
  }> = []

  let maxTokens = 0
  let totalDays = 0
  let activeDays = 0
  let activeTokenSum = 0
  let activeReqSum = 0
  let activeCostSum = 0
  const weekdayTotals = Array.from({ length: 7 }, () => 0)

  for (let w = 0; w < gridWeeks; w += 1) {
    for (let d = 0; d < 7; d += 1) {
      const slotMs = gridStart + (w * 7 + d) * MS_PER_DAY
      const date = localDateKey(slotMs, tzOffsetMinutes)
      const shifted = shiftedDate(slotMs, tzOffsetMinutes)
      const inFuture = slotMs > todayStart
      const stats = inFuture ? undefined : daily.get(date)
      const tokens = stats?.tokens ?? 0
      const requests = stats?.requests ?? 0
      const costCny = stats?.costCny ?? 0
      if (!inFuture) {
        totalDays += 1
        if (tokens > 0 || requests > 0) {
          activeDays += 1
          activeTokenSum += tokens
          activeReqSum += requests
          activeCostSum += costCny
          weekdayTotals[d] = (weekdayTotals[d] ?? 0) + tokens
          if (tokens > maxTokens) maxTokens = tokens
        }
      }
      rawCells.push({
        date,
        weekday: d,
        weekIndex: w,
        tokens,
        requests,
        costCny,
        isToday: date === todayKey,
        inFuture,
        month: shifted.getUTCMonth() + 1,
        dayOfMonth: shifted.getUTCDate(),
      })
    }
  }

  const cells: HeatmapCell[] = rawCells.map((cell) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0
    if (!cell.inFuture && cell.tokens > 0 && maxTokens > 0) {
      const ratio = cell.tokens / maxTokens
      level = ratio >= 0.75 ? 4 : ratio >= 0.5 ? 3 : ratio >= 0.25 ? 2 : 1
    }
    return {
      date: cell.date,
      weekday: cell.weekday,
      weekIndex: cell.weekIndex,
      tokens: cell.tokens,
      requests: cell.requests,
      costCny: cell.costCny,
      level,
      isToday: cell.isToday,
      inFuture: cell.inFuture,
    }
  })

  // Compute streaks over non-future chronological days.
  const chronological = rawCells.filter(c => !c.inFuture)
  let longestStreak = 0
  let longestStreakStart: string | null = null
  let longestStreakEnd: string | null = null
  let runLen = 0
  let runStart: string | null = null

  for (const day of chronological) {
    if (day.tokens > 0 || day.requests > 0) {
      if (runLen === 0) runStart = day.date
      runLen += 1
      if (runLen > longestStreak) {
        longestStreak = runLen
        longestStreakStart = runStart
        longestStreakEnd = day.date
      }
    } else {
      runLen = 0
      runStart = null
    }
  }

  let currentStreak = 0
  for (let i = chronological.length - 1; i >= 0; i -= 1) {
    const day = chronological[i]!
    if (day.tokens > 0 || day.requests > 0) {
      currentStreak += 1
    } else if (day.isToday) {
      // Allow ongoing streak up to yesterday if no usage logged yet today.
      continue
    } else {
      break
    }
  }

  const totalWeekdayTokens = weekdayTotals.reduce((a, b) => a + b, 0)
  let busiestWeekday: number | null = null
  let busiestWeekdayTokens = 0
  for (let d = 0; d < 7; d += 1) {
    if (weekdayTotals[d]! > busiestWeekdayTokens) {
      busiestWeekdayTokens = weekdayTotals[d]!
      busiestWeekday = d
    }
  }

  const monthLabels: Array<{ weekIndex: number; month: number }> = []
  let lastMonth = -1
  for (let w = 0; w < gridWeeks; w += 1) {
    const weekStart = rawCells[w * 7]
    if (weekStart === undefined || weekStart.inFuture) continue
    if (weekStart.month !== lastMonth) {
      lastMonth = weekStart.month
      monthLabels.push({ weekIndex: w, month: weekStart.month })
    }
  }

  return {
    totalDays,
    activeDays,
    avgDailyActiveTokens: activeDays > 0 ? activeTokenSum / activeDays : 0,
    avgDailyActiveRequests: activeDays > 0 ? activeReqSum / activeDays : 0,
    avgDailyActiveCostCny: activeDays > 0 ? activeCostSum / activeDays : 0,
    currentStreak,
    longestStreak,
    longestStreakStart,
    longestStreakEnd,
    busiestWeekday,
    busiestWeekdayPct: totalWeekdayTokens > 0 ? (busiestWeekdayTokens / totalWeekdayTokens) * 100 : 0,
    monthLabels,
    cells,
  }
}

function buildDistribution30d(
  records: readonly UsageRecord[],
  now: number,
  tzOffsetMinutes: number,
): HourlyDistributionBin[] {
  const start30d = localDayStartMs(now, tzOffsetMinutes) - 29 * MS_PER_DAY
  const bins: Array<{ hour: number; tokens: number; requests: number; costCny: number }> = Array.from(
    { length: 24 },
    (_, hour) => ({ hour, tokens: 0, requests: 0, costCny: 0 }),
  )
  for (const rec of records) {
    if (rec.time < start30d || rec.time > now) continue
    const h = localHourOf(rec.time, tzOffsetMinutes)
    const bin = bins[h]
    if (bin === undefined) continue
    bin.tokens += rec.totalTokens
    bin.requests += 1
    bin.costCny += rec.costCny ?? 0
  }
  return bins
}

/**
 * Aggregate extracted usage records into all dashboard cards and breakdowns.
 */
export function aggregateUsage(
  allRecords: readonly UsageRecord[],
  options: {
    readonly range: UsageRange
    readonly mode: string
    readonly now?: number
    readonly tzOffsetMinutes?: number
    readonly sessionCount?: number
  },
): UsageDashboardResponse {
  const now = options.now ?? Date.now()
  const tzOffsetMinutes = options.tzOffsetMinutes ?? DEFAULT_TZ_OFFSET_MINUTES
  const modeSet = new Set<string>(['standard'])
  for (const rec of allRecords) {
    modeSet.add(rec.mode)
  }
  const availableModes = [...modeSet]
  const modeRecords = options.mode === 'all'
    ? allRecords
    : allRecords.filter(rec => rec.mode === options.mode)

  const { startMs, endMs, prevStartMs, prevEndMs } = resolveBounds(options.range, now, tzOffsetMinutes)
  const windowRecords = modeRecords.filter(rec => rec.time >= startMs && rec.time <= endMs)
  const previousRecords = prevStartMs !== null && prevEndMs !== null
    ? modeRecords.filter(rec => rec.time >= prevStartMs && rec.time < prevEndMs)
    : null

  const distribution30d = buildDistribution30d(modeRecords, now, tzOffsetMinutes)
  const summary = computeSummary(windowRecords, previousRecords, options.range, startMs, endMs, tzOffsetMinutes)
  const hourly = buildHourlySection(windowRecords, now, tzOffsetMinutes, distribution30d)
  const breakdowns = buildBreakdowns(windowRecords)
  const activity = buildActivityHeatmap(modeRecords, now, tzOffsetMinutes)

  return {
    generatedAt: now,
    range: options.range,
    mode: options.mode,
    availableModes,
    sessionCount: options.sessionCount ?? new Set(allRecords.map(r => r.sessionId)).size,
    recordCount: windowRecords.length,
    summary,
    hourly,
    breakdowns,
    activity,
    distribution30d,
    records: windowRecords,
  }
}
