/** Kettu-inspired Token usage analytics main panel. */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {
  UsageBreakdownDimension,
  UsageDashboardResponse,
  UsageMetric,
  UsageRange,
} from '../types.ts'
import {
  ActivityHeatmapChart,
  BreakdownDonutChart,
  HourlyDistributionChart,
  HourlyStackedChart,
  MiniSparkline,
  TokenCompositionBar,
} from './Charts.tsx'
import {
  buildExportJson,
  formatCompactNumber,
  formatCurrencyCny,
  formatDeltaPct,
  formatPercent,
  formatRecordsCsv,
  isZhLocale,
} from './format.ts'
import type { UsageLocaleKey } from './locales.ts'

export type UsageDashboardPageProps = PropsRuntime<'main'>
  & PropsLocale<'superdsh-usage'>
  & {
    readonly readLocale?: () => string
    readonly readBalanceCostHidden?: () => boolean
    readonly subscribeBalanceCostHidden?: (listener: () => void) => () => void
  }

const noopSubscribe = () => () => {}
const readFalse = () => false

const RANGES: readonly { readonly id: UsageRange; readonly key: UsageLocaleKey }[] = [
  { id: 'today', key: 'rangeToday' },
  { id: '7d', key: 'range7d' },
  { id: '30d', key: 'range30d' },
  { id: '90d', key: 'range90d' },
  { id: '1y', key: 'range1y' },
  { id: 'all', key: 'rangeAll' },
]

const METRICS: readonly { readonly id: UsageMetric; readonly key: UsageLocaleKey }[] = [
  { id: 'tokens', key: 'metricTokens' },
  { id: 'requests', key: 'metricRequests' },
  { id: 'cost', key: 'metricCost' },
]

const DIMENSIONS: readonly { readonly id: UsageBreakdownDimension; readonly key: UsageLocaleKey }[] = [
  { id: 'model', key: 'dimModel' },
  { id: 'project', key: 'dimProject' },
  { id: 'mode', key: 'dimMode' },
  { id: 'kind', key: 'dimKind' },
]

function triggerDownload(filename: string, mime: string, text: string): void {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function localizeMode(mode: string, t: (key: UsageLocaleKey) => string): string {
  switch (mode) {
    case 'standard': return t('modeStandard')
    case 'security': return t('modeSecurity')
    case 'reverse': return t('modeReverse')
    case 'writing': return t('modeWriting')
    case 'research': return t('modeResearch')
    case 'review': return t('modeReview')
    case 'chat': return t('modeChat')
    default: return mode
  }
}

function localizeKind(kind: string, t: (key: UsageLocaleKey) => string): string {
  switch (kind) {
    case 'chat': return t('kindChat')
    case 'memory': return t('kindMemory')
    case 'prediction': return t('kindPrediction')
    default: return kind
  }
}

export function UsageDashboardPage({
  t,
  readLocale,
  readBalanceCostHidden,
  subscribeBalanceCostHidden,
}: UsageDashboardPageProps) {
  const activeLocale = readLocale?.() ?? (typeof navigator !== 'undefined' ? navigator.language : 'zh')
  const zhLocale = isZhLocale(activeLocale)

  const balanceCostHidden = useSyncExternalStore(
    subscribeBalanceCostHidden ?? noopSubscribe,
    readBalanceCostHidden ?? readFalse,
    readBalanceCostHidden ?? readFalse,
  )
  const [manualHideCost, setManualHideCost] = useState(false)
  const costHidden = balanceCostHidden || manualHideCost

  const [range, setRange] = useState<UsageRange>('7d')
  const [metric, setMetric] = useState<UsageMetric>('tokens')
  const effectiveMetric: UsageMetric = costHidden && metric === 'cost' ? 'tokens' : metric
  const visibleMetrics = costHidden ? METRICS.filter(item => item.id !== 'cost') : METRICS
  const [mode, setMode] = useState<string>('all')
  const [dimension, setDimension] = useState<UsageBreakdownDimension>('model')
  const [expandedRows, setExpandedRows] = useState(false)
  const [data, setData] = useState<UsageDashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchSummary = useCallback(async (forceRefresh: boolean, signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const tzOffset = -new Date().getTimezoneOffset()
      const params = new URLSearchParams({
        range,
        mode,
        tzOffset: String(tzOffset),
        ...(forceRefresh ? { refresh: '1' } : {}),
      })
      const response = await fetch(`/api/superdsh-usage/summary?${params.toString()}`, {
        method: 'GET',
        credentials: 'same-origin',
        ...(signal === undefined ? {} : { signal }),
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const json = await response.json() as UsageDashboardResponse
      setData(json)
    } catch (cause) {
      if (signal?.aborted === true) return
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (signal?.aborted !== true) setLoading(false)
    }
  }, [range, mode])

  useEffect(() => {
    const controller = new AbortController()
    void fetchSummary(false, controller.signal)
    return () => { controller.abort() }
  }, [fetchSummary])

  const rangeLabel = t(RANGES.find(r => r.id === range)?.key ?? 'range7d')
  const weekdayLabels = [
    t('weekday0'),
    t('weekday1'),
    t('weekday2'),
    t('weekday3'),
    t('weekday4'),
    t('weekday5'),
    t('weekday6'),
  ]

  const unpricedLabel = t('unpricedCost')
  const rows = data?.breakdowns[dimension] ?? []
  const visibleRows = expandedRows ? rows : rows.slice(0, 5)
  const availableModes = data?.availableModes ?? ['standard']

  const renderDelta = (pct: number | null) => {
    const formatted = formatDeltaPct(pct)
    if (formatted === null) return null
    return (
      <span className={pct !== null && pct >= 0 ? 'sdshUsageDeltaPos' : 'sdshUsageDeltaNeg'}>
        {`${t('vsPrevPeriod')} ${formatted}`}
      </span>
    )
  }

  return (
    <div className="sdshUsageRoot" data-superdsh-usage="">
      <div className="sdshUsageContainer">
        <header className="sdshUsageHeader">
          <div className="sdshUsageTitleRow">
            <h1 className="sdshUsageTitle">{t('title')}</h1>
            {data !== null
              ? (
                <span className="sdshUsageMetaText">
                  {t('sessionsCount', {
                    sessions: String(data.sessionCount),
                    records: String(data.recordCount),
                  })}
                </span>
              )
              : null}
          </div>

          <div className="sdshUsageControlRow">
            <select
              className="sdshUsageSelect"
              aria-label={t('allModes')}
              value={mode}
              onChange={(event) => { setMode(event.target.value) }}
            >
              <option value="all">{t('allModes')}</option>
              {availableModes.map(m => (
                <option key={m} value={m}>{localizeMode(m, t)}</option>
              ))}
            </select>

            <button
              type="button"
              className="sdshUsageActionBtn"
              disabled={loading}
              onClick={() => { void fetchSummary(true) }}
            >
              {t('refresh')}
            </button>

            <div className="sdshUsageSegGroup" role="group" aria-label="Metric">
              {visibleMetrics.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`sdshUsageSegBtn ${effectiveMetric === item.id ? 'sdshUsageSegBtnActive' : ''}`}
                  aria-pressed={effectiveMetric === item.id}
                  onClick={() => { setMetric(item.id) }}
                >
                  {t(item.key)}
                </button>
              ))}
            </div>

            {!balanceCostHidden
              ? (
                <button
                  type="button"
                  className={`sdshUsageActionBtn ${manualHideCost ? 'sdshUsageSegBtnActive' : ''}`}
                  aria-pressed={manualHideCost}
                  onClick={() => { setManualHideCost(prev => !prev) }}
                >
                  {manualHideCost ? t('showCost') : t('hideCost')}
                </button>
              )
              : null}

            <div className="sdshUsageSegGroup" role="group" aria-label="Range">
              {RANGES.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`sdshUsageSegBtn ${range === item.id ? 'sdshUsageSegBtnActive' : ''}`}
                  aria-pressed={range === item.id}
                  onClick={() => {
                    setExpandedRows(false)
                    setRange(item.id)
                  }}
                >
                  {t(item.key)}
                </button>
              ))}
            </div>

            <span className="sdshUsageSpacer" />

            <button
              type="button"
              className="sdshUsageActionBtn"
              disabled={data === null || data.records.length === 0}
              onClick={() => {
                if (data !== null) {
                  triggerDownload(
                    `superdsh-usage-${range}.json`,
                    'application/json;charset=utf-8',
                    buildExportJson(data, { hideCost: costHidden }),
                  )
                }
              }}
            >
              {t('exportJson')}
            </button>

            <button
              type="button"
              className="sdshUsageActionBtn"
              disabled={data === null || data.records.length === 0}
              onClick={() => {
                if (data !== null) {
                  triggerDownload(
                    `superdsh-usage-${range}.csv`,
                    'text/csv;charset=utf-8',
                    formatRecordsCsv(data.records, { hideCost: costHidden }),
                  )
                }
              }}
            >
              {t('exportCsv')}
            </button>
          </div>
        </header>

        {error !== null
          ? (
            <section className="sdshUsageCard sdshUsageEmptyState" role="alert">
              <div style={{ fontWeight: 600 }}>{t('loadError')}</div>
              <div className="sdshUsageMetaText">{error}</div>
              <button
                type="button"
                className="sdshUsageActionBtn"
                onClick={() => { void fetchSummary(true) }}
              >
                {t('retry')}
              </button>
            </section>
          )
          : data === null && loading
            ? (
              <section className="sdshUsageCard sdshUsageEmptyState" role="status">
                <div className="sdshUsageMetaText">{t('loading')}</div>
              </section>
            )
            : data !== null
              ? (
                <>
                  {data.recordCount === 0
                    ? (
                      <section className="sdshUsageCard sdshUsageEmptyState">
                        <div style={{ fontWeight: 600 }}>{t('emptyTitle')}</div>
                        <div className="sdshUsageMetaText">{t('emptyHint')}</div>
                      </section>
                    )
                    : null}

                  <section className="sdshUsageKpiGrid">
                    <div className="sdshUsageCard" data-kpi="tokens">
                      <div className="sdshUsageKpiTop">
                        <span className="sdshUsageKpiLabel">{t('kpiTokens')}</span>
                        <span className="sdshUsageKpiRange">{rangeLabel}</span>
                      </div>
                      <div className="sdshUsageKpiMain">
                        <span className="sdshUsageKpiValue">
                          {formatCompactNumber(data.summary.totalTokens, zhLocale)}
                        </span>
                        <MiniSparkline values={data.summary.sparklines.tokens} color="#4f7cff" />
                      </div>
                      <div className="sdshUsageKpiSub">
                        {renderDelta(data.summary.deltas.tokensPct)}
                        <span>
                          {t('activeHoursSummary', {
                            active: String(data.summary.activeHoursInWindow),
                            total: String(data.summary.totalWindowHours),
                            avg: formatCompactNumber(data.summary.avgTokensPerHour, zhLocale),
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="sdshUsageCard" data-kpi="requests">
                      <div className="sdshUsageKpiTop">
                        <span className="sdshUsageKpiLabel">{t('kpiRequests')}</span>
                        <span className="sdshUsageKpiRange">{rangeLabel}</span>
                      </div>
                      <div className="sdshUsageKpiMain">
                        <span className="sdshUsageKpiValue">
                          {data.summary.requests.toLocaleString(zhLocale ? 'zh-CN' : 'en-US')}
                        </span>
                        <MiniSparkline values={data.summary.sparklines.requests} color="#6366f1" />
                      </div>
                      <div className="sdshUsageKpiSub">
                        {renderDelta(data.summary.deltas.requestsPct)}
                        <span>
                          {t('perRequestAvg', {
                            avg: `${formatCompactNumber(data.summary.avgTokensPerRequest, zhLocale)} token`,
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="sdshUsageCard" data-kpi="cost">
                      <div className="sdshUsageKpiTop">
                        <span className="sdshUsageKpiLabel">{t('kpiCost')}</span>
                        <span className="sdshUsageKpiRange">{rangeLabel}</span>
                      </div>
                      <div className="sdshUsageKpiMain">
                        <span className="sdshUsageKpiValue">
                          {costHidden
                            ? t('costHiddenValue')
                            : data.summary.pricedRequests > 0
                              ? formatCurrencyCny(data.summary.estimatedCostCny, unpricedLabel)
                              : unpricedLabel}
                        </span>
                        <MiniSparkline values={costHidden ? [] : data.summary.sparklines.cost} color="#10b981" />
                      </div>
                      <div className="sdshUsageKpiSub">
                        {costHidden
                          ? <span>{balanceCostHidden ? t('costHiddenByBalance') : t('costHiddenHint')}</span>
                          : (
                            <>
                              {renderDelta(data.summary.deltas.costPct)}
                              <span>
                                {data.summary.avgCostPerRequestCny !== null
                                  ? t('perRequestAvg', {
                                    avg: formatCurrencyCny(data.summary.avgCostPerRequestCny, unpricedLabel),
                                  })
                                  : unpricedLabel}
                              </span>
                              {data.summary.unpricedRequests > 0
                                ? (
                                  <span>
                                    {t('unpricedRequestsHint', {
                                      count: String(data.summary.unpricedRequests),
                                      tokens: formatCompactNumber(data.summary.unpricedTokens, zhLocale),
                                    })}
                                  </span>
                                )
                                : null}
                            </>
                          )}
                      </div>
                    </div>

                    <div className="sdshUsageCard" data-kpi="cache">
                      <div className="sdshUsageKpiTop">
                        <span className="sdshUsageKpiLabel">{t('kpiCache')}</span>
                        <span className="sdshUsageKpiRange">{t('tokenBreakdownTitle')}</span>
                      </div>
                      <div className="sdshUsageKpiMain">
                        <span className="sdshUsageKpiValue">
                          {formatPercent(data.summary.cacheHitRate)}
                        </span>
                        <TokenCompositionBar
                          cacheRead={data.summary.cacheReadTokens}
                          uncachedInput={data.summary.uncachedInputTokens}
                          cacheWrite={data.summary.cacheWriteTokens}
                          output={data.summary.outputTokens}
                        />
                      </div>
                      <div className="sdshUsageKpiSub">
                        <span className="sdshUsageDeltaPos">
                          {t('cacheSaved', {
                            amount: costHidden
                              ? t('costHiddenValue')
                              : formatCurrencyCny(data.summary.cacheSavedCny, unpricedLabel),
                          })}
                        </span>
                        <span>
                          {t('cacheReadWrite', {
                            read: formatCompactNumber(data.summary.cacheReadTokens, zhLocale),
                            write: formatCompactNumber(data.summary.cacheWriteTokens, zhLocale),
                          })}
                        </span>
                      </div>
                    </div>
                  </section>

                  <section className="sdshUsageCard">
                    <div className="sdshUsageSectionHeader">
                      <h2 className="sdshUsageSectionTitle">{t('hourlyTitle')}</h2>
                      <div className="sdshUsageLegend">
                        {data.hourly.groups.map(group => (
                          <span key={group.key} className="sdshUsageLegendItem">
                            <span className="sdshUsageDot" style={{ background: group.color }} />
                            <span>
                              {group.key === '__other__' ? t('otherModels') : group.label}{' '}
                              {formatCompactNumber(
                                effectiveMetric === 'requests'
                                  ? group.totalRequests
                                  : effectiveMetric === 'cost'
                                    ? group.totalCostCny
                                    : group.totalTokens,
                                zhLocale,
                              )}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <HourlyStackedChart
                      hourly={data.hourly}
                      metric={effectiveMetric}
                      zhLocale={zhLocale}
                      nowLabel={t('nowMarker')}
                      unpricedLabel={unpricedLabel}
                    />

                    <div className="sdshUsageSummaryStrip">
                      {data.hourly.busiestHour !== null
                        ? (
                          <span>
                            {t('busiestHourLabel', {
                              hour: String(data.hourly.busiestHour),
                              value: formatCompactNumber(data.hourly.busiestHourTokens, zhLocale),
                            })}
                          </span>
                        )
                        : null}
                      <span>
                        {t('activeHoursCount', { active: String(data.hourly.activeHours) })}
                      </span>
                      <span>
                        {t('avgPerActiveHour', {
                          avg: effectiveMetric === 'cost'
                            ? formatCurrencyCny(data.hourly.avgPerActiveHourCostCny, unpricedLabel)
                            : formatCompactNumber(
                              effectiveMetric === 'requests'
                                ? data.hourly.avgPerActiveHourRequests
                                : data.hourly.avgPerActiveHourTokens,
                              zhLocale,
                            ),
                        })}
                      </span>
                      <span>
                        {t('aboveMeanHours', { count: String(data.hourly.hoursAbove30dMean) })}
                      </span>
                    </div>
                  </section>

                  <section className="sdshUsageCard">
                    <div className="sdshUsageSectionHeader">
                      <h2 className="sdshUsageSectionTitle">{t('breakdownTitle')}</h2>
                      <div className="sdshUsageSegGroup" role="tablist" aria-label={t('breakdownTitle')}>
                        {DIMENSIONS.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={dimension === item.id}
                            className={`sdshUsageSegBtn ${dimension === item.id ? 'sdshUsageSegBtnActive' : ''}`}
                            onClick={() => {
                              setExpandedRows(false)
                              setDimension(item.id)
                            }}
                          >
                            {t(item.key)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="sdshUsageBreakdownGrid">
                      <BreakdownDonutChart
                        rows={rows}
                        totalLabel={formatCompactNumber(data.summary.totalTokens, zhLocale)}
                        subLabel={!costHidden && data.summary.pricedRequests > 0
                          ? t('donutEstPrefix', {
                            amount: formatCurrencyCny(data.summary.estimatedCostCny, unpricedLabel),
                          })
                          : t('donutModelsCount', { count: String(rows.length) })}
                      />

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                        <table className="sdshUsageTable">
                          <thead>
                            <tr>
                              <th>{t('colItem')}</th>
                              <th>{effectiveMetric === 'requests' ? t('metricRequests') : t('colTokens')}</th>
                              {!costHidden ? <th>{t('colCost')}</th> : null}
                              <th>{t('colShare')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleRows.map((row) => {
                              const displayLabel = dimension === 'mode'
                                ? localizeMode(row.label, t)
                                : dimension === 'kind'
                                  ? localizeKind(row.label, t)
                                  : row.label
                              return (
                                <tr key={row.key}>
                                  <td>
                                    <span className="sdshUsageRowNameCell" title={displayLabel}>
                                      <span className="sdshUsageDot" style={{ background: row.color }} />
                                      <span className="sdshUsageRowNameText">{displayLabel}</span>
                                    </span>
                                  </td>
                                  <td>
                                    {effectiveMetric === 'requests'
                                      ? row.requests.toLocaleString(zhLocale ? 'zh-CN' : 'en-US')
                                      : formatCompactNumber(row.tokens, zhLocale)}
                                  </td>
                                  {!costHidden
                                    ? (
                                      <td className={row.costCny === null ? 'sdshUsageMuted' : undefined}>
                                        {formatCurrencyCny(row.costCny, unpricedLabel)}
                                      </td>
                                    )
                                    : null}
                                  <td className="sdshUsageMuted">{formatPercent(row.sharePct)}</td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>

                        {rows.length > 5
                          ? (
                            <button
                              type="button"
                              className="sdshUsageExpandBtn"
                              onClick={() => { setExpandedRows(prev => !prev) }}
                            >
                              {expandedRows
                                ? t('collapseList')
                                : t('expandAll', { count: String(rows.length) })}
                            </button>
                          )
                          : null}
                      </div>
                    </div>
                  </section>

                  <section className="sdshUsageCard">
                    <div className="sdshUsageSectionHeader">
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                        <h2 className="sdshUsageSectionTitle">{t('activityTitle')}</h2>
                        <span className="sdshUsageMetaText">{t('activitySubtitle')}</span>
                      </div>
                      <div className="sdshUsageLegend" style={{ gap: 6 }}>
                        <span className="sdshUsageMetaText">{t('lessLabel')}</span>
                        {['rgba(148, 163, 184, 0.22)', '#7c2d12', '#c2410c', '#ea580c', '#f97316'].map((bg, i) => (
                          <span
                            key={i}
                            style={{ width: 9, height: 9, borderRadius: 2, background: bg, display: 'inline-block' }}
                          />
                        ))}
                        <span className="sdshUsageMetaText">{t('moreLabel')}</span>
                      </div>
                    </div>

                    <ActivityHeatmapChart
                      activity={data.activity}
                      weekdayLabels={weekdayLabels}
                      monthSuffix={t('monthSuffix')}
                      zhLocale={zhLocale}
                    />

                    <div className="sdshUsageStreakGrid">
                      <div className="sdshUsageStreakItem">
                        <span className="sdshUsageMetaText">{t('activeDaysLabel')}</span>
                        <span className="sdshUsageStreakVal">
                          {t('activeDaysValue', {
                            active: String(data.activity.activeDays),
                            total: String(data.activity.totalDays),
                          })}
                        </span>
                      </div>
                      <div className="sdshUsageStreakItem">
                        <span className="sdshUsageMetaText">{t('dailyAvgLabel')}</span>
                        <span className="sdshUsageStreakVal">
                          {formatCompactNumber(data.activity.avgDailyActiveTokens, zhLocale)}
                        </span>
                      </div>
                      <div className="sdshUsageStreakItem">
                        <span className="sdshUsageMetaText">{t('currentStreakLabel')}</span>
                        <span className="sdshUsageStreakVal">
                          {t('daysUnit', { count: String(data.activity.currentStreak) })}
                        </span>
                      </div>
                      <div className="sdshUsageStreakItem">
                        <span className="sdshUsageMetaText">{t('longestStreakLabel')}</span>
                        <span className="sdshUsageStreakVal">
                          {t('daysUnit', { count: String(data.activity.longestStreak) })}
                          {data.activity.longestStreakStart !== null && data.activity.longestStreakEnd !== null
                            ? ` (${data.activity.longestStreakStart} ~ ${data.activity.longestStreakEnd})`
                            : ''}
                        </span>
                      </div>
                      {data.activity.busiestWeekday !== null
                        ? (
                          <div className="sdshUsageStreakItem">
                            <span className="sdshUsageMetaText">{t('busiestWeekdayLabel')}</span>
                            <span className="sdshUsageStreakVal">
                              {`${weekdayLabels[data.activity.busiestWeekday]} ${formatPercent(data.activity.busiestWeekdayPct)}`}
                            </span>
                          </div>
                        )
                        : null}
                    </div>
                  </section>

                  <section className="sdshUsageCard">
                    <div className="sdshUsageSectionHeader">
                      <h2 className="sdshUsageSectionTitle">{t('dist30dTitle')}</h2>
                    </div>
                    <HourlyDistributionChart
                      bins={data.distribution30d}
                      metric={metric}
                      zhLocale={zhLocale}
                      unpricedLabel={unpricedLabel}
                    />
                  </section>
                </>
              )
              : null}
      </div>
    </div>
  )
}
