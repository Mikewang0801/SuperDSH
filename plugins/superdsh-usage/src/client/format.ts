/** Formatting and export helpers for Token, cost, delta, and CSV/JSON output. */

import type { UsageDashboardResponse, UsageRecord } from '../types.ts'

export function isZhLocale(locale: string): boolean {
  return locale.toLowerCase().startsWith('zh')
}

export function formatCompactNumber(value: number, zhLocale: boolean): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  if (zhLocale) {
    if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(2).replace(/\.00$/u, '')}亿`
    if (value >= 10_000) return `${(value / 10_000).toFixed(1).replace(/\.0$/u, '')}万`
    if (value >= 1000) return Math.round(value).toLocaleString('zh-CN')
    return String(Math.round(value))
  }
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2).replace(/\.00$/u, '')}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2).replace(/\.00$/u, '')}M`
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/u, '')}K`
  return String(Math.round(value))
}

export function formatCurrencyCny(value: number | null, unpricedLabel: string): string {
  if (value === null || !Number.isFinite(value)) return unpricedLabel
  if (value === 0) return '¥0.00'
  if (value < 0.01) return `¥${value.toFixed(4).replace(/0+$/u, '').replace(/\.$/u, '.0')}`
  return `¥${value.toFixed(2)}`
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0%'
  if (value >= 10) return `${value.toFixed(1).replace(/\.0$/u, '')}%`
  return `${value.toFixed(1).replace(/\.0$/u, '')}%`
}

export function formatDeltaPct(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null
  const rounded = Math.round(value * 10) / 10
  const prefix = rounded > 0 ? '+' : ''
  return `${prefix}${rounded.toLocaleString('en-US')}%`
}

export interface ExportFormatOptions {
  readonly hideCost?: boolean
}

export function formatRecordsCsv(records: readonly UsageRecord[], options: ExportFormatOptions = {}): string {
  const hideCost = options.hideCost === true
  const header = [
    'sessionId',
    'seq',
    'timeIso',
    'provider',
    'model',
    'mode',
    'kind',
    'project',
    'uncachedInputTokens',
    'cacheReadTokens',
    'cacheWriteTokens',
    'outputTokens',
    'totalTokens',
    ...(hideCost ? [] : ['estimatedCostCny']),
  ].join(',')

  const escape = (raw: string | number | null): string => {
    if (raw === null) return ''
    const str = String(raw)
    if (/[,"\n\r]/u.test(str)) {
      return `"${str.replaceAll('"', '""')}"`
    }
    return str
  }

  const lines = records.map(rec => [
    escape(rec.sessionId),
    escape(rec.seq),
    escape(new Date(rec.time).toISOString()),
    escape(rec.provider),
    escape(rec.model),
    escape(rec.mode),
    escape(rec.kind),
    escape(rec.project),
    escape(rec.uncachedInputTokens),
    escape(rec.cacheReadTokens),
    escape(rec.cacheWriteTokens),
    escape(rec.outputTokens),
    escape(rec.totalTokens),
    ...(hideCost ? [] : [rec.costCny === null ? '' : rec.costCny.toFixed(6)]),
  ].join(','))

  return [header, ...lines].join('\n')
}

function redactCostRows<T extends { readonly costCny: number | null }>(
  rows: readonly T[],
): readonly (Omit<T, 'costCny'> & { readonly costCny: null })[] {
  return rows.map(row => ({ ...row, costCny: null }))
}

export function buildExportJson(data: UsageDashboardResponse, options: ExportFormatOptions = {}): string {
  if (options.hideCost === true) {
    return JSON.stringify({
      generatedAt: new Date(data.generatedAt).toISOString(),
      range: data.range,
      mode: data.mode,
      costHidden: true,
      sessionCount: data.sessionCount,
      recordCount: data.recordCount,
      summary: {
        ...data.summary,
        estimatedCostCny: null,
        avgCostPerRequestCny: null,
        cacheSavedCny: null,
        deltas: { ...data.summary.deltas, costPct: null },
        sparklines: { ...data.summary.sparklines, cost: [] },
      },
      breakdowns: {
        model: redactCostRows(data.breakdowns.model),
        project: redactCostRows(data.breakdowns.project),
        mode: redactCostRows(data.breakdowns.mode),
        kind: redactCostRows(data.breakdowns.kind),
      },
      records: redactCostRows(data.records),
    }, null, 2)
  }
  return JSON.stringify({
    generatedAt: new Date(data.generatedAt).toISOString(),
    range: data.range,
    mode: data.mode,
    sessionCount: data.sessionCount,
    recordCount: data.recordCount,
    summary: data.summary,
    breakdowns: data.breakdowns,
    records: data.records,
  }, null, 2)
}
