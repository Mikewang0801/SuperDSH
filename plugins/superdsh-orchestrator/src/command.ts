/** Implements the per-session /orchestrator command actions. */
import { OrchestratorError } from './store.ts'
import type { OrchestratorService } from './service.ts'
import type { ModelRouteRef, SessionOrchestratorOverride } from './types.ts'

const operations: ReadonlyMap<string, SessionOrchestratorOverride> = new Map<string, SessionOrchestratorOverride>([
  ['on', { enabled: true }], ['off', { enabled: false }],
  ['auto', { handoffMode: 'auto' }], ['confirm', { handoffMode: 'manual_confirm' }],
])
export async function orchestratorCommand(
  service: OrchestratorService,
  id: string,
  input: string,
  root: boolean,
  onError: () => void,
): Promise<{ kind: 'success' | 'error'; text: string }> {
  if (!root) return { kind: 'error', text: 'Orchestration is available in root sessions.' }
  const action = input.trim() || 'status'
  let state = service.getSessionState(id)
  const patch = operations.get(action)
  if (action === 'on' && !state.ready) return { kind: 'error', text: 'Choose both models in orchestrator settings first.' }
  try {
    if (patch || action === 'reset') state = await service.setSessionOverride(id, patch ? { ...state.override, ...patch } : {})
    else if (action !== 'status') return { kind: 'error', text: 'Use /orchestrator [status|on|off|auto|confirm|reset].' }
  } catch (error) {
    if (!(error instanceof OrchestratorError)) onError()
    return { kind: 'error', text: error instanceof OrchestratorError ? error.code : 'Could not save orchestrator settings.' }
  }
  const label = (route: ModelRouteRef | null) => route ? route.provider + '/' + route.model : 'unconfigured'
  return { kind: 'success', text: [
    state.effectiveEnabled ? 'Orchestrator enabled' : 'Orchestrator disabled',
    state.phase, 'Planner ' + label(state.planner), 'Executor ' + label(state.executor),
    state.handoffMode, state.currentRound + '/' + state.maxAutoRounds,
    'Subagent model ' + service.getSubagentSyncStatus(),
  ].join(' · ') }
}
