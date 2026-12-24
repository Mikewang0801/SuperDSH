import { useId, useRef, useState } from 'react'
import { computeDagLayout, FINISH_HALF_W, H, PILL_H, shouldShowRoutedEdge, TOP, W, X } from './dag-layout.ts'
import type { WorkflowOrchestratorRoles, WorkflowRun, WorkflowStepDef, WorkflowTemplate } from '../types.ts'
import type { Translate } from './locales.ts'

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

export interface DagCanvasProps {
  readonly template: WorkflowTemplate
  readonly run?: WorkflowRun
  readonly orchestratorRoles?: WorkflowOrchestratorRoles
  readonly selected?: string
  readonly allowShowAllReturns?: boolean
  readonly onSelect: (id: string) => void
  readonly t: Translate
}

export function DagCanvas({
  template,
  run,
  orchestratorRoles,
  selected,
  allowShowAllReturns = false,
  onSelect,
  t,
}: DagCanvasProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [hoveredStepId, setHoveredStepId] = useState<string | undefined>()
  const [showAllReturnEdges, setShowAllReturnEdges] = useState(false)
  const markerPrefix = useId().replaceAll(':', '')
  const forwardMarker = `${markerPrefix}-fwd`
  const returnMarker = `${markerPrefix}-ret`
  const warnMarker = `${markerPrefix}-warn`

  const { positions, endY, adjacentEdges, routedEdges, width, height } = computeDagLayout(template, run)
  const visibleRoutedEdges = routedEdges.filter(item =>
    shouldShowRoutedEdge(item, {
      selectedStepId: selected,
      hoveredStepId,
      showAllReturnEdges: allowShowAllReturns && showAllReturnEdges,
    }),
  )

  const fitZoom = () => {
    const available = (viewport.current?.clientWidth ?? width) - 16
    setZoom(Math.min(1, Math.max(0.5, available / width)))
  }

  return (
    <section className="sdshWfCanvasCard" aria-label={t('graph')}>
      <div className="sdshWfCanvasBar">
        <span className="sdshWfCanvasTitle">{t('graph')}</span>
        <div className="sdshWfCanvasTools">
          {allowShowAllReturns && routedEdges.length > 0 && (
            <label className="sdshWfToggle">
              <input
                type="checkbox"
                checked={showAllReturnEdges}
                onChange={event => setShowAllReturnEdges(event.target.checked)}
              />
              <span>{t('showAllReturns')}</span>
            </label>
          )}
          <div className="sdshWfZoomGroup">
            <button
              type="button"
              className="sdshWfIconBtn"
              aria-label={t('zoomOut')}
              onClick={() => setZoom(value => Math.max(0.5, Number((value - 0.1).toFixed(2))))}
            >
              −
            </button>
            <small className="sdshWfZoomLabel">{Math.round(zoom * 100)}%</small>
            <button
              type="button"
              className="sdshWfIconBtn"
              aria-label={t('zoomIn')}
              onClick={() => setZoom(value => Math.min(1.6, Number((value + 0.1).toFixed(2))))}
            >
              +
            </button>
            <button type="button" className="sdshWfGhostBtn" onClick={fitZoom}>
              {t('fit')}
            </button>
          </div>
        </div>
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
              <marker id={forwardMarker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="sdshWfMarkerForward" />
              </marker>
              <marker id={returnMarker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="sdshWfMarkerReturn" />
              </marker>
              <marker id={warnMarker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="sdshWfMarkerWarn" />
              </marker>
            </defs>

            <g className="sdshWfEdges">
              {adjacentEdges.map((item) => {
                const startY = (positions.get(item.step.id) ?? TOP) + H
                const targetY = item.targetIsComplete ? endY + 2 : (positions.get(item.edge.targetStepId) ?? endY) - 4
                const isEmphasized = hoveredStepId === item.step.id
                  || hoveredStepId === item.edge.targetStepId
                  || selected === item.step.id
                  || selected === item.edge.targetStepId
                return (
                  <g key={item.key} className="sdshWfEdge" data-kind="adjacent" data-active={isEmphasized ? 'true' : undefined}>
                    <title>{item.edge.label}</title>
                    <path
                      d={`M${X + W / 2},${startY} V${targetY}`}
                      fill="none"
                      markerEnd={`url(#${forwardMarker})`}
                    />
                  </g>
                )
              })}

              {visibleRoutedEdges.map((item) => {
                const isEmphasized = hoveredStepId === item.step.id
                  || hoveredStepId === item.edge.targetStepId
                  || selected === item.step.id
                  || selected === item.edge.targetStepId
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
                  <g key={item.key} className="sdshWfEdge" data-kind={tone} data-active={isEmphasized ? 'true' : undefined}>
                    <title>
                      {item.edge.label}
                      {item.edge.isReturn ? ` (${item.usedRetries}/${item.edge.maxRetries})` : ''}
                    </title>
                    <path
                      d={item.path}
                      fill="none"
                      strokeDasharray={item.edge.isReturn ? '4 4' : undefined}
                      markerEnd={`url(#${markerId})`}
                    />
                  </g>
                )
              })}
            </g>

            <g className="sdshWfEdgeLabels">
              {visibleRoutedEdges.map((item) => {
                const tone = item.limitReached
                  ? 'limit'
                  : item.usedRetries > 0
                    ? 'warn'
                    : item.edge.isReturn
                      ? 'return'
                      : 'forward'
                const isEmphasized = hoveredStepId === item.step.id
                  || hoveredStepId === item.edge.targetStepId
                  || selected === item.step.id
                  || selected === item.edge.targetStepId
                return (
                  <g key={item.key} className="sdshWfEdgePill" data-kind={tone} data-active={isEmphasized ? 'true' : undefined}>
                    <rect
                      x={item.laneX - item.pillWidth / 2}
                      y={item.labelY - PILL_H / 2}
                      width={item.pillWidth}
                      height={PILL_H}
                      rx={9}
                    />
                    <text x={item.laneX} y={item.labelY + 3.5} textAnchor="middle">{item.labelText}</text>
                  </g>
                )
              })}
            </g>

            <g className="sdshWfFinish">
              <rect x={X + W / 2 - FINISH_HALF_W} y={endY + 4} width={FINISH_HALF_W * 2} height={26} rx={13} />
              <text x={X + W / 2} y={endY + 21} textAnchor="middle">{t('finish')}</text>
            </g>
          </svg>

          {template.steps.map((step, index) => {
            const turn = run && [...run.turns].reverse().find(item => item.stepId === step.id)
            const current = run !== undefined && run.stepId === step.id
            const nodeStatus = current && run
              ? run.status
              : turn?.finishedAt !== undefined && turn.report !== undefined
                ? 'completed'
                : turn
                  ? 'visited'
                  : 'pending'
            const isOrchestrated = step.agentPolicy === 'orchestrator_planner' || step.agentPolicy === 'orchestrator_executor'
            const orchestratorRoute = resolveOrchestratorRoleText(step, orchestratorRoles)
            const selectedRoute = turn?.selection ?? step.pinned
            const routeText = selectedRoute
              ? `${selectedRoute.provider ? `${selectedRoute.provider}/` : ''}${selectedRoute.model ?? selectedRoute.runnerId}`
              : orchestratorRoute ?? (isOrchestrated ? t('roleUnconfigured') : undefined)
            const subtitle = [
              t(step.agentPolicy),
              routeText,
              step.reviewGate === 'human_review' ? t('reviewGate') : undefined,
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
                title={`${step.title} — ${subtitle}`}
                onClick={() => onSelect(step.id)}
                onMouseEnter={() => setHoveredStepId(step.id)}
                onMouseLeave={() => setHoveredStepId(prev => prev === step.id ? undefined : prev)}
                onFocus={() => setHoveredStepId(step.id)}
                onBlur={() => setHoveredStepId(prev => prev === step.id ? undefined : prev)}
                style={{
                  left: X * zoom,
                  top: (positions.get(step.id) ?? TOP) * zoom,
                  width: W * zoom,
                  height: H * zoom,
                  fontSize: Math.max(10, 12.5 * zoom),
                  padding: `${10 * zoom}px ${12 * zoom}px`,
                }}
              >
                <span className="sdshWfNodeTop">
                  <span className="sdshWfNodeIndex">{String(index + 1).padStart(2, '0')}</span>
                  <strong className="sdshWfNodeTitle">{step.title}</strong>
                  <span className="sdshWfStatusDot" data-status={nodeStatus} title={t(nodeStatus)} aria-hidden="true" />
                </span>
                <span className="sdshWfNodeSub">
                  <span className="sdshWfNodeSubtitle">{subtitle}</span>
                  {current && run && (
                    <span className="sdshWfNodeStateTag" data-status={nodeStatus}>{t(nodeStatus)}</span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
