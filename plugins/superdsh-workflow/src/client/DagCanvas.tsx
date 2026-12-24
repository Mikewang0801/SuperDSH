import { useId, useRef, useState } from 'react'
import { computeDagLayout, FINISH_HALF_W, H, PILL_H, TOP, W, X } from './dag-layout.ts'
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

  const { positions, endY, adjacentEdges, routedEdges, width, height } = computeDagLayout(template, run)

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
                return (
                  <g key={item.key} className="sdshWfEdgePill" data-kind={tone} data-active={isSelected ? 'true' : undefined}>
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
