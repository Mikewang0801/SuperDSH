import { useId, useRef, useState } from 'react'
import { COMPLETE, edgeKey } from '../types.ts'
import type { StepTransition, WorkflowOrchestratorRoles, WorkflowRun, WorkflowStepDef, WorkflowTemplate } from '../types.ts'
import type { Translate } from './locales.ts'

const X = 28
const W = 284
const H = 90
const GAP = 56
const TOP = 24
const BOTTOM = 52
const LANE_START = X + W + 38
const LANE_STRIDE = 46
const CORNER_R = 8
const RIGHT_PAD = 64
const INTERVAL_PAD = 14
const FINISH_HALF_W = 56

interface RawEdge {
  readonly key: string
  readonly step: WorkflowStepDef
  readonly edge: StepTransition
  readonly sourceIndex: number
  readonly targetIndex: number
  readonly targetIsComplete: boolean
  readonly adjacent: boolean
}

interface RoutedEdge extends RawEdge {
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  readonly laneIndex: number
  readonly laneX: number
  readonly midY: number
  readonly path: string
  readonly labelText: string
  readonly pillWidth: number
  readonly usedRetries: number
  readonly limitReached: boolean
}

function distributeAnchors(count: number, start: number, end: number): number[] {
  if (count <= 0) return []
  if (count === 1) return [(start + end) / 2]
  const step = (end - start) / (count - 1)
  return Array.from({ length: count }, (_, index) => start + index * step)
}

function roundedOrthogonalPath(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  laneX: number,
): string {
  const dy = toY - fromY
  const absDy = Math.abs(dy)
  if (absDy < 1) return `M${fromX},${fromY} H${toX}`
  const r = Math.max(0, Math.min(CORNER_R, (laneX - fromX) / 2, (laneX - toX) / 2, absDy / 2))
  const sign = dy > 0 ? 1 : -1
  return [
    `M${fromX},${fromY}`,
    `H${laneX - r}`,
    `Q${laneX},${fromY} ${laneX},${fromY + sign * r}`,
    `V${toY - sign * r}`,
    `Q${laneX},${toY} ${laneX - r},${toY}`,
    `H${toX}`,
  ].join(' ')
}

function resolveOrchestratorRoleText(
  step: WorkflowStepDef,
  orchestratorRoles: WorkflowOrchestratorRoles | undefined,
): string | undefined {
  if (step.agentPolicy === 'orchestrator_planner') {
    const route = orchestratorRoles?.planner
    return route ? `${route.provider} / ${route.model}` : undefined
  }
  if (step.agentPolicy === 'orchestrator_executor') {
    const route = orchestratorRoles?.executor
    return route ? `${route.provider} / ${route.model}` : undefined
  }
  return undefined
}

export function DagCanvas({ template, run, orchestratorRoles, selected, onSelect, t }: {
  template: WorkflowTemplate
  run?: WorkflowRun
  orchestratorRoles?: WorkflowOrchestratorRoles
  selected?: string
  onSelect: (id: string) => void
  t: Translate
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const markerPrefix = useId().replaceAll(':', '')
  const forwardMarker = `${markerPrefix}-fwd`
  const returnMarker = `${markerPrefix}-ret`
  const warnMarker = `${markerPrefix}-warn`

  const indexById = new Map(template.steps.map((step, index) => [step.id, index]))
  const positions = new Map(template.steps.map((step, index) => [step.id, TOP + index * (H + GAP)]))
  const endY = TOP + template.steps.length * (H + GAP)
  const finishCenterY = endY + 18

  const rawEdges: RawEdge[] = template.steps.flatMap((step, sourceIndex) =>
    step.transitions.map((edge) => {
      const targetIsComplete = edge.targetStepId === COMPLETE
      const targetIndex = targetIsComplete ? template.steps.length : (indexById.get(edge.targetStepId) ?? sourceIndex)
      const adjacent = !edge.isReturn && (
        (targetIsComplete && sourceIndex === template.steps.length - 1)
        || (!targetIsComplete && targetIndex === sourceIndex + 1)
      )
      return {
        key: edgeKey(step.id, edge),
        step,
        edge,
        sourceIndex,
        targetIndex,
        targetIsComplete,
        adjacent,
      }
    }),
  )

  const adjacentEdges = rawEdges.filter(item => item.adjacent)
  const sideRaw = rawEdges.filter(item => !item.adjacent)

  // Group outgoing and incoming anchor slots on the right edge so edges never share an attachment point.
  const outByStep = new Map<string, RawEdge[]>()
  const inByTarget = new Map<string, RawEdge[]>()
  for (const item of sideRaw) {
    const outList = outByStep.get(item.step.id) ?? []
    outList.push(item)
    outByStep.set(item.step.id, outList)
    const inList = inByTarget.get(item.edge.targetStepId) ?? []
    inList.push(item)
    inByTarget.set(item.edge.targetStepId, inList)
  }

  const fromAnchor = new Map<string, number>()
  for (const [stepId, list] of outByStep) {
    const baseY = positions.get(stepId) ?? TOP
    const sorted = [...list].sort((a, b) => a.targetIndex - b.targetIndex)
    const ys = distributeAnchors(sorted.length, baseY + H * 0.56, baseY + H * 0.84)
    sorted.forEach((item, idx) => { fromAnchor.set(item.key, ys[idx]!) })
  }

  const toAnchor = new Map<string, number>()
  for (const [targetId, list] of inByTarget) {
    if (targetId === COMPLETE) {
      list.forEach((item) => { toAnchor.set(item.key, finishCenterY) })
      continue
    }
    const baseY = positions.get(targetId) ?? TOP
    const sorted = [...list].sort((a, b) => a.sourceIndex - b.sourceIndex)
    const ys = distributeAnchors(sorted.length, baseY + H * 0.16, baseY + H * 0.44)
    sorted.forEach((item, idx) => { toAnchor.set(item.key, ys[idx]!) })
  }

  // Greedy interval-graph lane assignment: shortest spans claim inner lanes; non-overlapping spans reuse lanes.
  const orderedSide = [...sideRaw].sort((a, b) => {
    const spanDiff = Math.abs(a.targetIndex - a.sourceIndex) - Math.abs(b.targetIndex - b.sourceIndex)
    if (spanDiff !== 0) return spanDiff
    const aMin = Math.min(fromAnchor.get(a.key)!, toAnchor.get(a.key)!)
    const bMin = Math.min(fromAnchor.get(b.key)!, toAnchor.get(b.key)!)
    return aMin - bMin
  })

  const lanes: Array<Array<[number, number]>> = []
  const routedEdges: RoutedEdge[] = orderedSide.map((item) => {
    const fromX = X + W
    const fromY = fromAnchor.get(item.key)!
    const toX = item.targetIsComplete ? X + W / 2 + FINISH_HALF_W + 4 : X + W + 4
    const toY = toAnchor.get(item.key)!
    const lo = Math.min(fromY, toY) - INTERVAL_PAD
    const hi = Math.max(fromY, toY) + INTERVAL_PAD
    let laneIndex = lanes.findIndex(intervals => intervals.every(([s, e]) => hi <= s || lo >= e))
    if (laneIndex === -1) {
      laneIndex = lanes.length
      lanes.push([])
    }
    lanes[laneIndex]!.push([lo, hi])
    const laneX = LANE_START + laneIndex * LANE_STRIDE
    const usedRetries = run?.retries[item.key] ?? 0
    const maxRetries = item.edge.maxRetries ?? 0
    const labelText = item.edge.isReturn
      ? `${usedRetries}/${maxRetries}`
      : item.edge.outcome.length > 10
        ? `${item.edge.outcome.slice(0, 9)}…`
        : item.edge.outcome
    const pillWidth = Math.max(36, labelText.length * 7 + 12)
    return {
      ...item,
      fromX,
      fromY,
      toX,
      toY,
      laneIndex,
      laneX,
      midY: (fromY + toY) / 2,
      path: roundedOrthogonalPath(fromX, fromY, toX, toY, laneX),
      labelText,
      pillWidth,
      usedRetries,
      limitReached: Boolean(item.edge.isReturn && maxRetries > 0 && usedRetries >= maxRetries),
    }
  })

  const width = Math.max(
    520,
    lanes.length > 0 ? LANE_START + (lanes.length - 1) * LANE_STRIDE + RIGHT_PAD : X + W + 80,
  )
  const height = endY + BOTTOM

  const fitZoom = () => {
    const available = (viewport.current?.clientWidth ?? width) - 16
    setZoom(Math.min(1, Math.max(0.45, available / width)))
  }

  return (
    <section className="sdshWfCard" aria-label={t('graph')}>
      <div className="sdshWfBar">
        <h2 className="sdshWfBarTitle">{t('graph')}</h2>
        <button type="button" aria-label={t('zoomOut')} onClick={() => setZoom(value => Math.max(0.45, Number((value - 0.1).toFixed(2))))}>−</button>
        <button type="button" aria-label={t('zoomIn')} onClick={() => setZoom(value => Math.min(1.7, Number((value + 0.1).toFixed(2))))}>+</button>
        <button type="button" onClick={fitZoom}>{t('fit')}</button>
        <small className="sdshWfZoomLabel">{Math.round(zoom * 100)}%</small>
      </div>

      <div className="sdshWfViewport scrollable" ref={viewport}>
        <div className="sdshWfCanvas" style={{ width: width * zoom, height: height * zoom }}>
          <svg
            className="sdshWfSvg"
            width={width * zoom}
            height={height * zoom}
            viewBox={`0 0 ${width} ${height}`}
            aria-hidden="true"
          >
            <defs>
              <marker id={forwardMarker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="sdshWfMarkerForward" />
              </marker>
              <marker id={returnMarker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="sdshWfMarkerReturn" />
              </marker>
              <marker id={warnMarker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="sdshWfMarkerWarn" />
              </marker>
            </defs>

            <g className="sdshWfEdges">
              {adjacentEdges.map((item) => {
                const startY = (positions.get(item.step.id) ?? TOP) + H
                const targetY = item.targetIsComplete ? endY + 2 : (positions.get(item.edge.targetStepId) ?? endY) - 4
                const isSelected = selected === item.step.id || selected === item.edge.targetStepId
                return (
                  <g key={item.key} className="sdshWfEdge" data-kind="adjacent" data-active={isSelected ? 'true' : undefined}>
                    <title>{item.edge.label}</title>
                    <path
                      d={`M${X + W / 2},${startY} V${targetY}`}
                      fill="none"
                      markerEnd={`url(#${forwardMarker})`}
                    />
                  </g>
                )
              })}

              {routedEdges.map((item) => {
                const isSelected = selected === item.step.id || selected === item.edge.targetStepId
                const tone = item.limitReached
                  ? 'limit'
                  : item.usedRetries > 0
                    ? 'warn'
                    : item.edge.isReturn
                      ? 'return'
                      : 'forward'
                const markerId = item.limitReached || item.usedRetries > 0
                  ? warnMarker
                  : item.edge.isReturn
                    ? returnMarker
                    : forwardMarker
                return (
                  <g key={item.key} className="sdshWfEdge" data-kind={tone} data-active={isSelected ? 'true' : undefined}>
                    <title>
                      {item.edge.label}
                      {item.edge.isReturn ? ` (${item.usedRetries}/${item.edge.maxRetries})` : ''}
                    </title>
                    <path
                      d={item.path}
                      fill="none"
                      strokeDasharray={item.edge.isReturn ? '5 4' : undefined}
                      markerEnd={`url(#${markerId})`}
                    />
                  </g>
                )
              })}
            </g>

            <g className="sdshWfEdgeLabels">
              {routedEdges.map((item) => {
                const tone = item.limitReached
                  ? 'limit'
                  : item.usedRetries > 0
                    ? 'warn'
                    : item.edge.isReturn
                      ? 'return'
                      : 'forward'
                const isSelected = selected === item.step.id || selected === item.edge.targetStepId
                const pillH = 18
                return (
                  <g key={item.key} className="sdshWfEdgePill" data-kind={tone} data-active={isSelected ? 'true' : undefined}>
                    <rect
                      x={item.laneX - item.pillWidth / 2}
                      y={item.midY - pillH / 2}
                      width={item.pillWidth}
                      height={pillH}
                      rx={9}
                    />
                    <text x={item.laneX} y={item.midY + 3.5} textAnchor="middle">{item.labelText}</text>
                  </g>
                )
              })}
            </g>

            <g className="sdshWfFinish">
              <rect x={X + W / 2 - FINISH_HALF_W} y={endY + 4} width={FINISH_HALF_W * 2} height={28} rx={14} />
              <text x={X + W / 2} y={endY + 22} textAnchor="middle">{t('finish')}</text>
            </g>
          </svg>

          {template.steps.map((step, index) => {
            const turn = run && [...run.turns].reverse().find(item => item.stepId === step.id)
            const current = run !== undefined && run.stepId === step.id
            const nodeStatus = current && run ? run.status : turn ? 'visited' : 'pending'
            const isOrchestrated = step.agentPolicy === 'orchestrator_planner' || step.agentPolicy === 'orchestrator_executor'
            const orchestratorRoute = resolveOrchestratorRoleText(step, orchestratorRoles)
            const selectedRoute = turn?.selection ?? step.pinned
            const routeText = selectedRoute
              ? `${selectedRoute.runnerId}${selectedRoute.provider ? ` · ${selectedRoute.provider}` : ''}${selectedRoute.model ? ` / ${selectedRoute.model}` : ''}`
              : orchestratorRoute
                ?? (isOrchestrated ? t('roleUnconfigured') : undefined)
            const flags = [
              step.differentFromStep && t('crossReview'),
              step.reviewGate === 'human_review' && t('reviewGate'),
            ].filter(Boolean).join(' · ')
            return (
              <button
                type="button"
                className="sdshWfNode"
                key={step.id}
                data-status={nodeStatus}
                data-policy={step.agentPolicy}
                aria-pressed={selected === step.id}
                aria-current={current ? 'step' : undefined}
                title={`${step.title} — ${t(step.agentPolicy)}${routeText ? ` (${routeText})` : ''}`}
                onClick={() => onSelect(step.id)}
                style={{
                  left: X * zoom,
                  top: (positions.get(step.id) ?? TOP) * zoom,
                  width: W * zoom,
                  height: H * zoom,
                  fontSize: Math.max(9, 12 * zoom),
                  padding: `${8 * zoom}px ${10 * zoom}px ${8 * zoom}px ${14 * zoom}px`,
                }}
              >
                <span className="sdshWfNodeTop">
                  <strong className="sdshWfNodeTitle">
                    {String(index + 1).padStart(2, '0')} {step.title}
                  </strong>
                  {nodeStatus === 'running' && <span className="sdshWfPulseDot" aria-hidden="true" />}
                </span>
                <span className="sdshWfNodeChips">
                  <span className="sdshWfChip" data-policy={step.agentPolicy}>{t(step.agentPolicy)}</span>
                  {flags && <span className="sdshWfChipMeta">{flags}</span>}
                </span>
                <span className="sdshWfNodeFooter">
                  <span className="sdshWfNodeStatus">{t(nodeStatus)}</span>
                  {routeText && <span className="sdshWfNodeModel">{routeText}</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
