/** Owns per-turn orchestration, phase permissions, and bounded review. */
import { OrchestratorError } from './store.ts'
import type { ModelRouteRef, OrchestratorConfig, OrchestratorPhase, SessionOrchestratorState } from './types.ts'

export const HANDOFF = 'handoff_to_executor'
export const REVIEW = 'request_orchestrator_review'
const readTools = new Set([
  'read', 'read_image', 'grep', 'glob', 'web_search', 'web_fetch', 'ask_user_question',
  'list_subagent_models', 'list_agents', 'wait_agent',
])
const delegationTools = new Set(['subagent', 'subagent_fork'])

export interface TurnDriver {
  select(route: ModelRouteRef): void
  offer(tools: readonly string[]): void
}
interface TurnState {
  driver: TurnDriver
  config: OrchestratorConfig
  phase: Exclude<OrchestratorPhase, 'idle'>
  round: number
  summary?: string
  selected?: ModelRouteRef
  readOnlyStep: boolean
  approval?: AbortController
  updatedAt: number
}
export function sameRoute(a: ModelRouteRef | undefined, b: ModelRouteRef | undefined): boolean {
  return a?.provider === b?.provider && a?.model === b?.model && a?.reasoningEffort === b?.reasoningEffort
}
export class OrchestratorTurns {
  private readonly turns = new Map<string, TurnState>()
  private readonly changed: (id: string) => void

  constructor(changed: (id: string) => void) { this.changed = changed }

  view(id: string): Partial<SessionOrchestratorState> {
    const turn = this.turns.get(id)
    if (!turn) return {}
    const { phase, selected, config } = turn
    return {
      phase, activeRole: phase === 'executing' ? 'executor' : 'planner', activeModel: selected ?? null,
      planner: config.planner, executor: config.executor, handoffMode: config.handoffMode, autoReview: config.autoReview,
      maxAutoRounds: config.maxAutoRounds, currentRound: turn.round, lastPlanSummary: turn.summary, updatedAt: turn.updatedAt,
    }
  }

  start(id: string, driver: TurnDriver, config: OrchestratorConfig): void {
    if (!config.enabled) { this.stop(id); return }
    this.turns.get(id)?.approval?.abort(new OrchestratorError('handoff_interrupted', 409))
    const turn: TurnState = { driver, config, phase: 'planning', round: 0, readOnlyStep: true, updatedAt: Date.now() }
    this.turns.set(id, turn)
    this.move(id, turn, 'planning')
  }

  unready(id: string): boolean {
    const turn = this.turns.get(id)
    return turn !== undefined && (!turn.config.planner || !turn.config.executor)
  }

  observeStep(id: string, actual: ModelRouteRef): boolean {
    const turn = this.turns.get(id)
    if (!turn) return true
    if (!turn.selected || !sameRoute(actual, turn.selected) || this.unready(id)) return false
    turn.readOnlyStep = turn.phase !== 'executing'
    return true
  }

  deny(id: string, name: string): string | undefined {
    const turn = this.turns.get(id)
    if (!turn) return
    if (name === REVIEW) return turn.phase === 'executing' && !turn.readOnlyStep ? undefined : 'Only the execution model may request review.'
    if (name === HANDOFF) return this.canHandoff(turn) ? undefined : 'Handoff is unavailable at this phase or round limit.'
    if (!turn.readOnlyStep && turn.phase === 'executing') return
    if (readTools.has(name)) return
    if (turn.phase !== 'awaiting_approval' && turn.config.handoffMode === 'auto' &&
      turn.config.syncSubagentDefaultModel && delegationTools.has(name)) return
    return 'This orchestration step is read-only. Hand off work that requires execution.'
  }

  private canHandoff(turn: TurnState): boolean {
    return turn.readOnlyStep && (turn.phase === 'planning' || turn.phase === 'reviewing')
      && turn.round < turn.config.maxAutoRounds && !!turn.config.planner && !!turn.config.executor
  }

  private move(id: string, turn: TurnState, phase: TurnState['phase']): void {
    const target = phase === 'executing' ? turn.config.executor : turn.config.planner
    if (target && !sameRoute(target, turn.selected)) turn.driver.select(target)
    turn.selected = target ?? undefined
    turn.phase = phase
    if (phase !== 'executing') turn.readOnlyStep = true
    turn.driver.offer(phase === 'executing' ? [REVIEW] : this.canHandoff(turn) ? [HANDOFF] : [])
    this.touch(id, turn)
  }

  private touch(id: string, turn: TurnState): void {
    turn.updatedAt = Date.now()
    this.changed(id)
  }

  async handoff(id: string, summary: string, confirm?: (signal: AbortSignal) => Promise<{ approved: boolean; feedback?: string }>): Promise<{ handedOff: boolean; feedback?: string }> {
    const turn = this.turns.get(id)
    if (!turn || !this.canHandoff(turn)) throw new OrchestratorError('handoff_unavailable', 409)
    turn.summary = summary
    if (turn.config.handoffMode === 'manual_confirm') {
      if (!confirm) throw new OrchestratorError('approval_unavailable', 409)
      const phase = turn.phase
      const approval = new AbortController()
      turn.approval = approval
      this.move(id, turn, 'awaiting_approval')
      let answer: Awaited<ReturnType<typeof confirm>>
      try { answer = await confirm(approval.signal) }
      finally {
        turn.approval = undefined
        if (this.turns.get(id) === turn) this.move(id, turn, phase)
      }
      if (this.turns.get(id) !== turn) throw new OrchestratorError('handoff_interrupted', 409)
      if (!answer.approved) return { handedOff: false, feedback: answer.feedback }
    }
    this.move(id, turn, 'executing')
    return { handedOff: true }
  }

  review(id: string): { handedBack: true; round: number; maxAutoRounds: number; roundLimitReached: boolean } {
    const turn = this.turns.get(id)
    if (!turn || this.deny(id, REVIEW)) throw new OrchestratorError('review_unavailable', 409)
    turn.round++
    this.move(id, turn, 'reviewing')
    return { handedBack: true, round: turn.round, maxAutoRounds: turn.config.maxAutoRounds,
      roundLimitReached: turn.round >= turn.config.maxAutoRounds }
  }

  stopping(id: string): boolean {
    const turn = this.turns.get(id)
    if (turn?.phase !== 'executing' || !turn.config.autoReview || turn.readOnlyStep) return false
    this.review(id)
    return true
  }

  stop(id: string): void {
    const turn = this.turns.get(id)
    if (!turn) return
    this.turns.delete(id)
    turn.approval?.abort(new OrchestratorError('handoff_interrupted', 409))
    turn.driver.offer([])
    this.changed(id)
  }

  dispose(): void {
    for (const id of this.turns.keys()) this.stop(id)
  }

  prompt(id: string): string {
    const turn = this.turns.get(id)
    if (!turn) return ''
    if (turn.phase === 'executing') return 'You are the execution model. Carry out the approved plan, verify your changes, and report the evidence. Call request_orchestrator_review to request review.'
    if (turn.phase === 'awaiting_approval') return 'Wait for the user to approve the plan before execution.'
    const budget = turn.config.maxAutoRounds - turn.round
    const action = budget > 0
      ? 'Call handoff_to_executor with a plan when execution or rework is needed.'
      : 'The execution round limit is reached. Report the result and any remaining blockers to the user.'
    const role = turn.phase === 'planning' ? 'Plan the requested work' : 'Review the execution and evidence'
    return role + ' using read-only tools. ' + action
  }
}
