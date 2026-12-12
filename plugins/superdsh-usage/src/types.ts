/** Shared data types for the SuperDSH Token usage analytics plugin. */

export type UsageRange = 'today' | '7d' | '30d' | '90d' | '1y' | 'all'

export type UsageMetric = 'tokens' | 'requests' | 'cost'

export type UsageBreakdownDimension = 'model' | 'project' | 'mode' | 'kind'

export type UsageRequestKind = 'chat' | 'memory' | 'prediction'

export interface RawTokenCounts {
  readonly uncachedInputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
}

export interface UsageRecord extends RawTokenCounts {
  readonly sessionId: string
  readonly seq: number
  readonly time: number
  readonly provider: string
  readonly model: string
  readonly cwd: string | null
  readonly project: string
  readonly mode: string
  readonly kind: UsageRequestKind
  readonly costCny: number | null
  readonly cacheSavedCny: number
}

export interface UsageKpiBlock {
  readonly totalTokens: number
  readonly uncachedInputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly requests: number
  readonly estimatedCostCny: number
  readonly pricedRequests: number
  readonly unpricedRequests: number
  readonly unpricedTokens: number
  readonly cacheHitRate: number
  readonly cacheSavedCny: number
  readonly activeHoursInWindow: number
  readonly totalWindowHours: number
  readonly avgTokensPerHour: number
  readonly avgRequestsPerHour: number
  readonly avgTokensPerRequest: number
  readonly avgCostPerRequestCny: number | null
  readonly deltas: {
    readonly tokensPct: number | null
    readonly requestsPct: number | null
    readonly costPct: number | null
  }
  readonly sparklines: {
    readonly tokens: readonly number[]
    readonly requests: readonly number[]
    readonly cost: readonly number[]
  }
}

export interface HourlySeriesGroup {
  readonly key: string
  readonly label: string
  readonly color: string
  readonly totalTokens: number
  readonly totalRequests: number
  readonly totalCostCny: number
}

export interface HourlyStackBin {
  readonly hour: number
  readonly totalTokens: number
  readonly totalRequests: number
  readonly totalCostCny: number
  readonly byGroup: Readonly<Record<string, { readonly tokens: number; readonly requests: number; readonly costCny: number }>>
}

export interface HourlyUsageSection {
  readonly currentHour: number
  readonly groups: readonly HourlySeriesGroup[]
  readonly bins: readonly HourlyStackBin[]
  readonly busiestHour: number | null
  readonly busiestHourTokens: number
  readonly activeHours: number
  readonly avgPerActiveHourTokens: number
  readonly avgPerActiveHourRequests: number
  readonly avgPerActiveHourCostCny: number
  readonly hoursAbove30dMean: number
}

export interface BreakdownRow {
  readonly key: string
  readonly label: string
  readonly color: string
  readonly tokens: number
  readonly uncachedInputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly requests: number
  readonly costCny: number | null
  readonly unpricedRequests: number
  readonly sharePct: number
}

export interface HeatmapCell {
  readonly date: string
  readonly weekday: number
  readonly weekIndex: number
  readonly tokens: number
  readonly requests: number
  readonly costCny: number
  readonly level: 0 | 1 | 2 | 3 | 4
  readonly isToday: boolean
  readonly inFuture: boolean
}

export interface ActivityHeatmapSection {
  readonly totalDays: number
  readonly activeDays: number
  readonly avgDailyActiveTokens: number
  readonly avgDailyActiveRequests: number
  readonly avgDailyActiveCostCny: number
  readonly currentStreak: number
  readonly longestStreak: number
  readonly longestStreakStart: string | null
  readonly longestStreakEnd: string | null
  readonly busiestWeekday: number | null
  readonly busiestWeekdayPct: number
  readonly monthLabels: ReadonlyArray<{ readonly weekIndex: number; readonly month: number }>
  readonly cells: readonly HeatmapCell[]
}

export interface HourlyDistributionBin {
  readonly hour: number
  readonly tokens: number
  readonly requests: number
  readonly costCny: number
}

export interface UsageDashboardResponse {
  readonly generatedAt: number
  readonly range: UsageRange
  readonly mode: string
  readonly availableModes: readonly string[]
  readonly sessionCount: number
  readonly recordCount: number
  readonly summary: UsageKpiBlock
  readonly hourly: HourlyUsageSection
  readonly breakdowns: Record<UsageBreakdownDimension, readonly BreakdownRow[]>
  readonly activity: ActivityHeatmapSection
  readonly distribution30d: readonly HourlyDistributionBin[]
  readonly records: readonly UsageRecord[]
}
