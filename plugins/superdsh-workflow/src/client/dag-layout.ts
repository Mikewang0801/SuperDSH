import { COMPLETE, edgeKey } from '../types.ts'
import type { StepTransition, WorkflowRun, WorkflowStepDef, WorkflowTemplate } from '../types.ts'

export const X = 28
export const W = 284
export const H = 76
export const GAP = 48
export const TOP = 24
export const BOTTOM = 52
export const LANE_START = X + W + 38
export const LANE_STRIDE = 46
export const CORNER_R = 8
export const RIGHT_PAD = 64
export const INTERVAL_PAD = 14
export const FINISH_HALF_W = 56
export const PILL_H = 18

export interface RawEdge {
  readonly key: string
  readonly step: WorkflowStepDef
  readonly edge: StepTransition
  readonly sourceIndex: number
  readonly targetIndex: number
  readonly targetIsComplete: boolean
  readonly adjacent: boolean
}

export interface RoutedEdge extends RawEdge {
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  readonly laneIndex: number
  readonly laneX: number
  readonly midY: number
  readonly labelY: number
  readonly path: string
  readonly labelText: string
  readonly pillWidth: number
  readonly usedRetries: number
  readonly limitReached: boolean
}

export interface DagLayout {
  readonly positions: Map<string, number>
  readonly endY: number
  readonly finishCenterY: number
  readonly adjacentEdges: RawEdge[]
  readonly routedEdges: RoutedEdge[]
  readonly width: number
  readonly height: number
}

export function distributeAnchors(count: number, start: number, end: number): number[] {
  if (count <= 0) return []
  if (count === 1) return [(start + end) / 2]
  const step = (end - start) / (count - 1)
  return Array.from({ length: count }, (_, index) => start + index * step)
}

export function roundedOrthogonalPath(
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

function chooseLabelY(
  item: {
    readonly key: string
    readonly fromY: number
    readonly toY: number
    readonly laneX: number
    readonly midY: number
    readonly pillWidth: number
  },
  allEdges: ReadonlyArray<{
    readonly key: string
    readonly fromX: number
    readonly fromY: number
    readonly toX: number
    readonly toY: number
    readonly laneX: number
  }>,
  placed: ReadonlyArray<{
    readonly left: number
    readonly right: number
    readonly centerY: number
  }>,
): number {
  const loY = Math.min(item.fromY, item.toY) + PILL_H / 2 + 2
  const hiY = Math.max(item.fromY, item.toY) - PILL_H / 2 - 2
  if (loY > hiY) return item.midY

  const pillLeft = item.laneX - item.pillWidth / 2 - 4
  const pillRight = item.laneX + item.pillWidth / 2 + 4

  const crossingYs: number[] = []
  for (const other of allEdges) {
    if (other.key === item.key) continue
    const fromLeft = Math.min(other.fromX, other.laneX)
    if (other.laneX >= pillLeft && fromLeft <= pillRight) crossingYs.push(other.fromY)
    const toLeft = Math.min(other.toX, other.laneX)
    if (other.laneX >= pillLeft && toLeft <= pillRight) crossingYs.push(other.toY)
  }

  const blockingPillYs = placed
    .filter(other => other.right >= pillLeft && other.left <= pillRight)
    .map(other => other.centerY)

  const lineTarget = PILL_H / 2 + 3
  const pillTarget = PILL_H + 4
  const clampedMid = Math.max(loY, Math.min(hiY, item.midY))

  const candidates: number[] = [clampedMid]
  const maxOffset = Math.max(clampedMid - loY, hiY - clampedMid)
  for (let delta = 2; delta <= maxOffset + 2; delta += 2) {
    if (clampedMid - delta >= loY) candidates.push(clampedMid - delta)
    if (clampedMid + delta <= hiY) candidates.push(clampedMid + delta)
  }

  let bestY = clampedMid
  let bestScore = -Infinity
  for (const y of candidates) {
    let minLineGap = Infinity
    for (const cy of crossingYs) minLineGap = Math.min(minLineGap, Math.abs(y - cy))
    let minPillGap = Infinity
    for (const py of blockingPillYs) minPillGap = Math.min(minPillGap, Math.abs(y - py))
    if (minLineGap >= lineTarget && minPillGap >= pillTarget) return y
    const score = Math.min(minLineGap - lineTarget, minPillGap - pillTarget)
    if (score > bestScore) {
      bestScore = score
      bestY = y
    }
  }
  return bestY
}

export function computeDagLayout(template: WorkflowTemplate, run?: WorkflowRun): DagLayout {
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
    const selfLoops = list.filter(item => item.sourceIndex === item.targetIndex)
    const otherOutgoing = [...list.filter(item => item.sourceIndex !== item.targetIndex)]
      .sort((a, b) => a.targetIndex - b.targetIndex)
    if (selfLoops.length > 0) {
      const selfYs = distributeAnchors(selfLoops.length, baseY + H * 0.84, baseY + H * 0.92)
      selfLoops.forEach((item, idx) => { fromAnchor.set(item.key, selfYs[idx]!) })
      const otherYs = distributeAnchors(otherOutgoing.length, baseY + H * 0.46, baseY + H * 0.52)
      otherOutgoing.forEach((item, idx) => { fromAnchor.set(item.key, otherYs[idx]!) })
    } else {
      const ys = distributeAnchors(otherOutgoing.length, baseY + H * 0.56, baseY + H * 0.84)
      otherOutgoing.forEach((item, idx) => { fromAnchor.set(item.key, ys[idx]!) })
    }
  }

  const toAnchor = new Map<string, number>()
  for (const [targetId, list] of inByTarget) {
    if (targetId === COMPLETE) {
      list.forEach((item) => { toAnchor.set(item.key, finishCenterY) })
      continue
    }
    const baseY = positions.get(targetId) ?? TOP
    const selfLoops = list.filter(item => item.sourceIndex === item.targetIndex)
    const otherIncoming = [...list.filter(item => item.sourceIndex !== item.targetIndex)]
      .sort((a, b) => a.sourceIndex - b.sourceIndex)
    const otherYs = distributeAnchors(otherIncoming.length, baseY + H * 0.14, baseY + H * 0.42)
    otherIncoming.forEach((item, idx) => { toAnchor.set(item.key, otherYs[idx]!) })
    const selfYs = distributeAnchors(selfLoops.length, baseY + H * 0.54, baseY + H * 0.62)
    selfLoops.forEach((item, idx) => { toAnchor.set(item.key, selfYs[idx]!) })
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
  const preRouted = orderedSide.map((item) => {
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

  const placed: Array<{ left: number; right: number; centerY: number }> = []
  const routedEdges: RoutedEdge[] = preRouted.map((item) => {
    const labelY = chooseLabelY(item, preRouted, placed)
    placed.push({
      left: item.laneX - item.pillWidth / 2,
      right: item.laneX + item.pillWidth / 2,
      centerY: labelY,
    })
    return { ...item, labelY }
  })

  const width = Math.max(
    520,
    lanes.length > 0 ? LANE_START + (lanes.length - 1) * LANE_STRIDE + RIGHT_PAD : X + W + 80,
  )
  const height = endY + BOTTOM

  return { positions, endY, finishCenterY, adjacentEdges, routedEdges, width, height }
}

export interface RoutedEdgeVisibilityOptions {
  readonly selectedStepId?: string
  readonly hoveredStepId?: string
  readonly showAllReturnEdges?: boolean
}

/**
 * Keep the vertical workflow canvas calm by hiding untriggered return/side edges
 * until the user hovers, focuses, or selects an incident node, the edge has been
 * taken (`usedRetries > 0`), or the template editor explicitly opts in to show all.
 */
export function shouldShowRoutedEdge(
  edge: Pick<RoutedEdge, 'step' | 'edge' | 'usedRetries'>,
  options: RoutedEdgeVisibilityOptions,
): boolean {
  if (options.showAllReturnEdges) return true
  if (edge.usedRetries > 0) return true
  if (
    options.hoveredStepId !== undefined
    && (edge.step.id === options.hoveredStepId || edge.edge.targetStepId === options.hoveredStepId)
  ) {
    return true
  }
  if (
    options.selectedStepId !== undefined
    && (edge.step.id === options.selectedStepId || edge.edge.targetStepId === options.selectedStepId)
  ) {
    return true
  }
  return false
}
