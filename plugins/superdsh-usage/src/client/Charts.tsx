/** Pure SVG visualizations inspired by Kettu's Token analytics dashboard. */

import { useState } from 'react'
import type {
  ActivityHeatmapSection,
  BreakdownRow,
  HourlyDistributionBin,
  HourlyUsageSection,
  UsageMetric,
} from '../types.ts'
import { formatCompactNumber, formatCurrencyCny } from './format.ts'

function metricOfBin(
  bin: { readonly totalTokens?: number; readonly totalRequests?: number; readonly totalCostCny?: number; readonly tokens?: number; readonly requests?: number; readonly costCny?: number },
  metric: UsageMetric,
): number {
  if (metric === 'requests') return bin.totalRequests ?? bin.requests ?? 0
  if (metric === 'cost') return bin.totalCostCny ?? bin.costCny ?? 0
  return bin.totalTokens ?? bin.tokens ?? 0
}

function formatMetricValue(value: number, metric: UsageMetric, zhLocale: boolean, unpricedLabel: string): string {
  if (metric === 'cost') return formatCurrencyCny(value, unpricedLabel)
  return formatCompactNumber(value, zhLocale)
}

export function MiniSparkline({
  values,
  color = '#4f7cff',
}: {
  readonly values: readonly number[]
  readonly color?: string
}) {
  const max = Math.max(...values, 0)
  const width = 92
  const height = 28
  const barWidth = 9
  const gap = 4

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {values.map((val, idx) => {
        const ratio = max > 0 ? val / max : 0
        const barHeight = max > 0 && val > 0 ? Math.max(4, Math.round(ratio * 24)) : 3
        const x = idx * (barWidth + gap)
        const y = height - barHeight
        const isLast = idx === values.length - 1
        return (
          <rect
            key={idx}
            x={x}
            y={y}
            width={barWidth}
            height={barHeight}
            rx={2}
            fill={isLast ? color : 'currentColor'}
            fillOpacity={isLast ? 0.95 : val > 0 ? 0.25 : 0.12}
          />
        )
      })}
    </svg>
  )
}

export function TokenCompositionBar({
  cacheRead,
  uncachedInput,
  cacheWrite,
  output,
}: {
  readonly cacheRead: number
  readonly uncachedInput: number
  readonly cacheWrite: number
  readonly output: number
}) {
  const total = cacheRead + uncachedInput + cacheWrite + output
  const width = 148
  const height = 8
  if (total <= 0) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <rect x={0} y={0} width={width} height={height} rx={4} fill="currentColor" fillOpacity={0.14} />
      </svg>
    )
  }

  const parts = [
    { value: cacheRead, color: '#3b82f6' },
    { value: uncachedInput, color: '#14b8a6' },
    { value: cacheWrite, color: '#a855f7' },
    { value: output, color: '#f59e0b' },
  ].filter(part => part.value > 0)

  let offset = 0
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <clipPath id="sdsh-comp-clip">
        <rect x={0} y={0} width={width} height={height} rx={4} />
      </clipPath>
      <g clipPath="url(#sdsh-comp-clip)">
        {parts.map((part, idx) => {
          const segWidth = idx === parts.length - 1
            ? Math.max(0, width - offset)
            : Math.max(2, (part.value / total) * width)
          const rect = (
            <rect
              key={idx}
              x={offset}
              y={0}
              width={segWidth}
              height={height}
              fill={part.color}
            />
          )
          offset += segWidth
          return rect
        })}
      </g>
    </svg>
  )
}

export function HourlyStackedChart({
  hourly,
  metric,
  zhLocale,
  nowLabel,
  unpricedLabel,
}: {
  readonly hourly: HourlyUsageSection
  readonly metric: UsageMetric
  readonly zhLocale: boolean
  readonly nowLabel: string
  readonly unpricedLabel: string
}) {
  const [hoverHour, setHoverHour] = useState<number | null>(null)
  const width = 760
  const height = 190
  const padLeft = 48
  const padRight = 14
  const padTop = 24
  const padBottom = 26
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const binValues = hourly.bins.map(bin => metricOfBin(bin, metric))
  const maxVal = Math.max(...binValues, 0)
  const peakIdx = maxVal > 0 ? binValues.indexOf(maxVal) : -1
  const colW = plotW / 24
  const barW = Math.max(8, colW - 8)

  const hoveredBin = hoverHour === null ? null : hourly.bins[hoverHour] ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', overflow: 'visible' }}
        role="img"
        aria-label="Hourly usage chart"
      >
        {[0, 0.5, 1].map((tick, idx) => {
          const y = padTop + plotH * (1 - tick)
          const val = maxVal * tick
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.12}
                strokeWidth={1}
              />
              <text
                x={padLeft - 6}
                y={y + 4}
                textAnchor="end"
                fontSize={10}
                fill="currentColor"
                fillOpacity={0.55}
              >
                {tick === 0 ? '0' : formatMetricValue(val, metric, zhLocale, unpricedLabel)}
              </text>
            </g>
          )
        })}

        {hourly.bins.map((bin, idx) => {
          const x = padLeft + idx * colW + (colW - barW) / 2
          const total = binValues[idx] ?? 0
          const scale = maxVal > 0 ? plotH / maxVal : 0

          if (total <= 0) {
            return (
              <g
                key={bin.hour}
                onMouseEnter={() => { setHoverHour(bin.hour) }}
                onMouseLeave={() => { setHoverHour(null) }}
              >
                <rect x={x} y={padTop + plotH - 2} width={barW} height={2} rx={1} fill="currentColor" fillOpacity={0.16} />
                <rect x={padLeft + idx * colW} y={padTop} width={colW} height={plotH} fill="transparent" />
              </g>
            )
          }

          let curBottom = padTop + plotH
          const segments: Array<{ key: string; color: string; y: number; h: number }> = []
          for (const group of hourly.groups) {
            const entry = bin.byGroup[group.key]
            if (entry === undefined) continue
            const part = metric === 'requests' ? entry.requests : metric === 'cost' ? entry.costCny : entry.tokens
            if (part <= 0) continue
            const segH = Math.max(2, part * scale)
            curBottom -= segH
            segments.push({ key: group.key, color: group.color, y: curBottom, h: segH })
          }

          const isPeak = idx === peakIdx
          return (
            <g
              key={bin.hour}
              onMouseEnter={() => { setHoverHour(bin.hour) }}
              onMouseLeave={() => { setHoverHour(null) }}
            >
              {segments.map(seg => (
                <rect
                  key={seg.key}
                  x={x}
                  y={seg.y}
                  width={barW}
                  height={seg.h}
                  rx={2}
                  fill={seg.color}
                  fillOpacity={hoverHour === null || hoverHour === bin.hour ? 0.95 : 0.45}
                />
              ))}
              {isPeak
                ? (
                  <text
                    x={x + barW / 2}
                    y={Math.max(12, curBottom - 5)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill="currentColor"
                  >
                    {formatMetricValue(total, metric, zhLocale, unpricedLabel)}
                  </text>
                )
                : null}
              <rect x={padLeft + idx * colW} y={padTop} width={colW} height={plotH} fill="transparent" />
            </g>
          )
        })}

        {(() => {
          const nowX = padLeft + (hourly.currentHour + 0.5) * colW
          return (
            <g>
              <line
                x1={nowX}
                x2={nowX}
                y1={padTop - 8}
                y2={padTop + plotH}
                stroke="currentColor"
                strokeOpacity={0.35}
                strokeDasharray="3 3"
              />
              <text
                x={nowX}
                y={12}
                textAnchor="middle"
                fontSize={10}
                fill="currentColor"
                fillOpacity={0.65}
              >
                {nowLabel}
              </text>
            </g>
          )
        })()}

        {[0, 3, 6, 9, 12, 15, 18, 21].map(hour => (
          <text
            key={hour}
            x={padLeft + (hour + 0.5) * colW}
            y={height - 6}
            textAnchor="middle"
            fontSize={10}
            fill="currentColor"
            fillOpacity={0.55}
          >
            {zhLocale ? `${hour}时` : `${String(hour).padStart(2, '0')}:00`}
          </text>
        ))}
      </svg>
      <div className="sdshUsageTooltip">
        {hoveredBin !== null
          ? `${zhLocale ? `${hoveredBin.hour}:00` : `${String(hoveredBin.hour).padStart(2, '0')}:00`} | ${formatCompactNumber(hoveredBin.totalTokens, zhLocale)} tokens | ${hoveredBin.totalRequests} ${zhLocale ? '次请求' : 'reqs'}`
          : '\u00A0'}
      </div>
    </div>
  )
}

export function BreakdownDonutChart({
  rows,
  totalLabel,
  subLabel,
}: {
  readonly rows: readonly BreakdownRow[]
  readonly totalLabel: string
  readonly subLabel: string
}) {
  const size = 148
  const strokeWidth = 18
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const positiveRows = rows.filter(row => row.tokens > 0)
  const totalTokens = positiveRows.reduce((sum, row) => sum + row.tokens, 0)

  let offset = 0
  return (
    <div className="sdshUsageDonutWrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={totalLabel}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.1}
          strokeWidth={strokeWidth}
        />
        {totalTokens > 0 && positiveRows.map((row) => {
          const slice = (row.tokens / totalTokens) * circumference
          const dashArray = `${Math.max(1.5, slice)} ${circumference}`
          const dashOffset = -offset
          offset += slice
          return (
            <circle
              key={row.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={row.color}
              strokeWidth={strokeWidth}
              strokeDasharray={dashArray}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          )
        })}
      </svg>
      <div className="sdshUsageDonutCenterText">
        <div className="sdshUsageDonutTotal">{totalLabel}</div>
        <div className="sdshUsageDonutSub">{subLabel}</div>
      </div>
    </div>
  )
}

const HEATMAP_COLORS = [
  'rgba(148, 163, 184, 0.22)',
  '#7c2d12',
  '#c2410c',
  '#ea580c',
  '#f97316',
] as const

export function ActivityHeatmapChart({
  activity,
  weekdayLabels,
  monthSuffix,
  zhLocale,
}: {
  readonly activity: ActivityHeatmapSection
  readonly weekdayLabels: readonly string[]
  readonly monthSuffix: string
  readonly zhLocale: boolean
}) {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null)
  const cellStep = 13
  const cellSize = 9
  const padLeft = 36
  const padTop = 18
  const weeks = 53
  const width = padLeft + weeks * cellStep + 6
  const height = padTop + 7 * cellStep + 4

  const hoveredCell = hoveredDate === null
    ? null
    : activity.cells.find(cell => cell.date === hoveredDate) ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', minWidth: 640, height: 'auto' }}
          role="img"
          aria-label="12-month activity heatmap"
        >
          {activity.monthLabels.map((item, idx) => (
            <text
              key={`${item.weekIndex}-${idx}`}
              x={padLeft + item.weekIndex * cellStep}
              y={11}
              fontSize={10}
              fill="currentColor"
              fillOpacity={0.55}
            >
              {`${item.month}${monthSuffix}`}
            </text>
          ))}

          {[1, 3, 5].map(dayIdx => (
            <text
              key={dayIdx}
              x={padLeft - 6}
              y={padTop + dayIdx * cellStep + 8}
              textAnchor="end"
              fontSize={10}
              fill="currentColor"
              fillOpacity={0.55}
            >
              {weekdayLabels[dayIdx]}
            </text>
          ))}

          {activity.cells.map((cell) => {
            const x = padLeft + cell.weekIndex * cellStep
            const y = padTop + cell.weekday * cellStep
            const fill = cell.inFuture
              ? 'rgba(148, 163, 184, 0.08)'
              : HEATMAP_COLORS[cell.level]
            return (
              <g
                key={cell.date}
                onMouseEnter={() => { setHoveredDate(cell.date) }}
                onMouseLeave={() => { setHoveredDate(null) }}
              >
                <rect
                  x={x}
                  y={y}
                  width={cellSize}
                  height={cellSize}
                  rx={4.5}
                  fill={fill}
                  stroke={cell.isToday ? '#f97316' : 'none'}
                  strokeWidth={cell.isToday ? 1.5 : 0}
                />
              </g>
            )
          })}
        </svg>
      </div>
      <div className="sdshUsageTooltip">
        {hoveredCell !== null && !hoveredCell.inFuture
          ? `${hoveredCell.date} | ${formatCompactNumber(hoveredCell.tokens, zhLocale)} tokens | ${hoveredCell.requests} ${zhLocale ? '次请求' : 'reqs'}`
          : '\u00A0'}
      </div>
    </div>
  )
}

export function HourlyDistributionChart({
  bins,
  metric,
  zhLocale,
  unpricedLabel,
}: {
  readonly bins: readonly HourlyDistributionBin[]
  readonly metric: UsageMetric
  readonly zhLocale: boolean
  readonly unpricedLabel: string
}) {
  const [hoverHour, setHoverHour] = useState<number | null>(null)
  const width = 760
  const height = 140
  const padLeft = 10
  const padRight = 10
  const padTop = 10
  const padBottom = 22
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom
  const colW = plotW / 24
  const barW = Math.max(8, colW - 6)

  const vals = bins.map(bin => metricOfBin(bin, metric))
  const maxVal = Math.max(...vals, 0)
  const peakIdx = maxVal > 0 ? vals.indexOf(maxVal) : -1
  const hoveredBin = hoverHour === null ? null : bins[hoverHour] ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto' }}
        role="img"
        aria-label="30-day hourly distribution"
      >
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={padTop + plotH}
          y2={padTop + plotH}
          stroke="currentColor"
          strokeOpacity={0.14}
        />
        {bins.map((bin, idx) => {
          const val = vals[idx] ?? 0
          const ratio = maxVal > 0 ? val / maxVal : 0
          const barH = val > 0 ? Math.max(4, ratio * plotH) : 3
          const x = padLeft + idx * colW + (colW - barW) / 2
          const y = padTop + plotH - barH
          const isPeak = idx === peakIdx
          return (
            <g
              key={bin.hour}
              onMouseEnter={() => { setHoverHour(bin.hour) }}
              onMouseLeave={() => { setHoverHour(null) }}
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={2.5}
                fill={val > 0 ? (isPeak ? '#f97316' : '#c2410c') : 'currentColor'}
                fillOpacity={val > 0 ? (hoverHour === null || hoverHour === bin.hour ? 0.95 : 0.45) : 0.14}
              />
              <rect x={padLeft + idx * colW} y={padTop} width={colW} height={plotH} fill="transparent" />
            </g>
          )
        })}
        {[0, 6, 12, 18].map(hour => (
          <text
            key={hour}
            x={padLeft + (hour + 0.5) * colW}
            y={height - 5}
            textAnchor="middle"
            fontSize={10}
            fill="currentColor"
            fillOpacity={0.55}
          >
            {zhLocale ? `${hour}时` : `${String(hour).padStart(2, '0')}:00`}
          </text>
        ))}
      </svg>
      <div className="sdshUsageTooltip">
        {hoveredBin !== null
          ? `${zhLocale ? `${hoveredBin.hour}:00` : `${String(hoveredBin.hour).padStart(2, '0')}:00`} | ${formatMetricValue(vals[hoveredBin.hour] ?? 0, metric, zhLocale, unpricedLabel)}`
          : '\u00A0'}
      </div>
    </div>
  )
}
