/** Shared orchestrator routes, preferences, and session state. */
export interface ModelRouteRef {
  provider: string
  model: string
  reasoningEffort?: string
}
export type OrchestratorPhase = 'idle' | 'planning' | 'awaiting_approval' | 'executing' | 'reviewing'
export type HandoffMode = 'auto' | 'manual_confirm'
export interface OrchestratorConfig {
  schemaVersion: 1
  enabled: boolean
  planner: ModelRouteRef | null
  executor: ModelRouteRef | null
  handoffMode: HandoffMode
  autoReview: boolean
  maxAutoRounds: number
  syncSubagentDefaultModel: boolean
}
export type SessionOrchestratorOverride = Partial<Omit<OrchestratorConfig, 'schemaVersion' | 'syncSubagentDefaultModel'>>
export interface SessionOrchestratorState {
  sessionId: string
  effectiveEnabled: boolean
  ready: boolean
  unreadyReason?: 'planner_missing' | 'executor_missing' | 'model_unavailable'
  phase: OrchestratorPhase
  activeRole: 'planner' | 'executor' | null
  activeModel: ModelRouteRef | null
  planner: ModelRouteRef | null
  executor: ModelRouteRef | null
  handoffMode: HandoffMode
  autoReview: boolean
  maxAutoRounds: number
  currentRound: number
  override: SessionOrchestratorOverride
  lastPlanSummary?: string
  updatedAt: number
}
export interface CatalogModelOption {
  provider: string
  providerName: string
  model: string
  name: string
  reasoningEfforts?: readonly { id: string; name: string }[]
  defaultReasoningEffort?: string
}
export type SubagentSyncStatus = 'synced' | 'disabled' | 'unavailable'
export interface OrchestratorStatePayload {
  config: OrchestratorConfig
  catalog: CatalogModelOption[]
  defaultModel: ModelRouteRef | null
  subagentSyncStatus: SubagentSyncStatus
  sessions: Record<string, SessionOrchestratorState>
}
export type OrchestratorEvent = { kind: 'config' } | { kind: 'session'; sessionId: string }
export interface SuperdshOrchestratorService {
  getConfig(): OrchestratorConfig
  getEffectiveRoles(sessionId?: string): Pick<OrchestratorConfig, 'enabled' | 'planner' | 'executor' | 'syncSubagentDefaultModel'>
  getSessionState(sessionId: string): SessionOrchestratorState
  updateConfig(patch: unknown): Promise<OrchestratorConfig>
  setSessionOverride(sessionId: string, override: unknown): Promise<SessionOrchestratorState>
  subscribe(listener: (event: OrchestratorEvent) => void): () => void
}
