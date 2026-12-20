import { useId, useRef, useState } from 'react'
import { COMPLETE, edgeKey } from '../types.ts'
import type { WorkflowRun, WorkflowTemplate } from '../types.ts'
import type { Translate } from './locales.ts'

const X = 18, W = 248, H = 74, GAP = 54, TOP = 12
export function DagCanvas({ template, run, selected, onSelect, t }: {
  template: WorkflowTemplate; run?: WorkflowRun; selected?: string; onSelect: (id: string) => void; t: Translate
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const marker = useId()
  const positions = new Map(template.steps.map((step, index) => [step.id, TOP + index * (H + GAP)]))
  const edges = template.steps.flatMap(step => step.transitions.map(edge => ({ step, edge })))
  const endY = TOP + template.steps.length * (H + GAP)
  const width = Math.max(500, X + W + 140 + edges.length * 11)
  const height = endY + 40
  return <section className="sdshWfCard" aria-label={t('graph')}>
    <div className="sdshWfBar"><h2>{t('graph')}</h2>
      <button type="button" aria-label={t('zoomOut')} onClick={() => setZoom(value => Math.max(.45, value - .1))}>−</button>
      <button type="button" aria-label={t('zoomIn')} onClick={() => setZoom(value => Math.min(1.7, value + .1))}>+</button>
      <button type="button" onClick={() => setZoom(Math.min(1, (viewport.current?.clientWidth ?? width) / width))}>{t('fit')}</button>
      <small>{Math.round(zoom * 100)}%</small>
    </div>
    <div className="sdshWfViewport" ref={viewport}>
      <div className="sdshWfCanvas" style={{ width: width * zoom, height: height * zoom }}>
        <svg width={width * zoom} height={height * zoom} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <defs><marker id={marker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor" /></marker></defs>
          {edges.map(({ step, edge }, i) => {
            const y = positions.get(step.id)!
            const target = edge.targetStepId === COMPLETE ? endY : positions.get(edge.targetStepId)!
            const key = edgeKey(step.id, edge)
            const adjacent = !edge.isReturn && target === y + H + GAP
            const lane = X + W + 22 + i * 11
            const from = y + H * .65, to = target + (edge.targetStepId === COMPLETE ? 2 : H * .29)
            const mid = (from + to) / 2
            return <g key={key} opacity={edge.isReturn ? .75 : .55}>
              <title>{edge.label}{edge.isReturn ? ` (${run?.retries[key] ?? 0}/${edge.maxRetries})` : ''}</title>
              <path d={adjacent ? `M${X + W / 2},${y + H} V${target - 3}` : `M${X + W},${from} H${lane} V${to} H${X + W + 3}`}
                fill="none" stroke="currentColor" strokeDasharray={edge.isReturn ? '4 4' : undefined} markerEnd={`url(#${marker})`} />
              {edge.isReturn && <text x={lane + 3} y={mid} fill="currentColor" fontSize="11">{run?.retries[key] ?? 0}/{edge.maxRetries}</text>}
              {!adjacent && !edge.isReturn && <text x={lane + 3} y={mid} fill="currentColor" fontSize="10">{edge.outcome}</text>}
            </g>
          })}
          <text x={X + W / 2} y={endY + 20} textAnchor="middle" fill="currentColor" fontSize="13">{t('finish')}</text>
        </svg>
        {template.steps.map((step, index) => {
          const turn = run && [...run.turns].reverse().find(item => item.stepId === step.id)
          const pick = turn?.selection ?? step.pinned
          const current = run !== undefined && run.stepId === step.id
          const policy = [t(step.agentPolicy), step.differentFromStep && t('crossReview'), step.reviewGate === 'human_review' && t('reviewGate')].filter(Boolean).join(' / ')
          return <button type="button" className="sdshWfNode" key={step.id} aria-pressed={selected === step.id} aria-current={current ? 'step' : undefined}
            title={`${step.title} — ${policy}`} onClick={() => onSelect(step.id)}
            style={{ left: X * zoom, top: positions.get(step.id)! * zoom, width: W * zoom, height: H * zoom, fontSize: 13 * zoom, padding: 8 * zoom }}>
            <strong>{String(index + 1).padStart(2, '0')} {step.title}</strong>
            <span>{policy}</span>
            <span>{t(current && run ? run.status : turn ? 'visited' : 'pending')}{pick ? ` — ${pick.runnerId}${pick.model ? ` / ${pick.model}` : ''}` : ''}</span>
          </button>
        })}
      </div>
    </div>
  </section>
}
