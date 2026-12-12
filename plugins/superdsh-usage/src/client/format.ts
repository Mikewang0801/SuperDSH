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

export function formatRecordsCsv(records: readonly UsageRecord[]): string {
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
    'estimatedCostCny',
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
    escape(rec.costCny === null ? '' : rec.costCny.toFixed(6)),
  ].join(','))

  return [header, ...lines].join('\n')
}

export function buildExportJson(data: UsageDashboardResponse): string {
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
