export const COMPLETE = '__complete__'
export const RUNNER_IDS = ['spawn', 'claude-code', 'codex', 'gemini', 'opencode', 'antigravity', 'dsh'] as const
export type RunnerId = typeof RUNNER_IDS[number]
export type ExecutionMode = 'simulated' | 'provider'
export type AgentPolicy = 'pick_at_start' | 'pinned' | 'follow_task' | 'human' | 'orchestrator_planner' | 'orchestrator_executor'
export interface StepSelection {
  runnerId: RunnerId
  provider?: string
  model?: string
  overrideDifferentConstraint?: boolean
}
export interface StepTransition {
  outcome: string
  targetStepId: string
  label: string
  isReturn?: boolean
  maxRetries?: number
}
export interface WorkflowStepDef {
  id: string
  title: string
  description: string
  prompt: string
  agentPolicy: AgentPolicy
  pinned?: StepSelection
  differentFromStep?: string
  reviewGate?: 'none' | 'human_review'
  transitions: StepTransition[]
  timeoutMs?: number
}
export interface WorkflowTemplate {
  schemaVersion: 1
  id: string
  name: string
  description: string
  builtin?: boolean
  entryStepId: string
  maxTotalTurns: number
  steps: WorkflowStepDef[]
}
export interface StepReport {
  outcome: string
  summary: string
  deliverables?: string[]
  notes?: string
}
export type WorkflowRunStatus = 'running' | 'waiting_pick' | 'waiting_review' | 'waiting_input'
  | 'completed' | 'failed' | 'cancelled' | 'interrupted'
export interface StepTurnRecord {
  stepId: string
  executionMode: ExecutionMode
  providerName?: string
  parentSessionId?: string
  childSessionId?: string
  selection?: StepSelection
  startedAt: number
  finishedAt?: number
  report?: StepReport
  logTail?: string
  error?: string
  decision?: { outcome: string; feedback?: string }
}
export interface WorkflowRun {
  id: string
  template: WorkflowTemplate
  cwd: string
  task: string
  taskSelection?: StepSelection
  executionMode: ExecutionMode
  status: WorkflowRunStatus
  stepId: string
  revision: number
  createdAt: number
  updatedAt: number
  turns: StepTurnRecord[]
  retries: Record<string, number>
  feedback?: string
  error?: string
}
export interface NativeRoute { provider: string; model: string }
export interface NativeModelOption extends NativeRoute { name: string }
export interface NativeStatus {
  available: boolean
  reason?: string
  spawnRegistered: boolean
  supportsModelOverride: boolean
  models: readonly NativeModelOption[]
  defaultModel?: NativeRoute
}
export interface RunnerProbeInfo {
  id: RunnerId
  name: string
  executableFound: boolean
  enabled: boolean
  executionSupport: 'native_subagent' | 'preview_only'
  nativeRegistered: boolean
  supportsModelOverride: boolean
  models?: readonly NativeModelOption[]
  suggestedModels: readonly string[]
  defaultModel?: string
}
export type WorkflowSettings = Partial<Record<RunnerId, { enabled?: boolean; defaultModel?: string }>>
export interface WorkspaceOption { id: string; title: string; path: string }
export type RunSummary = Pick<WorkflowRun, 'id' | 'status' | 'updatedAt' | 'executionMode'> & { templateName: string }
export interface WorkflowOrchestratorRoles { available: boolean; planner?: NativeRoute; executor?: NativeRoute }
export interface WorkflowStatePayload {
  orchestratorRoles: WorkflowOrchestratorRoles
  templates: WorkflowTemplate[]
  runs: RunSummary[]
  workspaces: WorkspaceOption[]
  runners: RunnerProbeInfo[]
  nativeExecution: Pick<NativeStatus, 'available' | 'defaultModel' | 'reason'>
}
export interface StepExecution {
  step: WorkflowStepDef
  selection: StepSelection
  prompt: string
  signal: AbortSignal
}
export interface ProviderStepExecution extends StepExecution { runId: string; cwd: string }
export interface ProviderStepResult {
  providerName: 'spawn'
  parentSessionId?: string
  childSessionId?: string
  output?: string
  structured?: unknown
  structuredFallbackCandidate?: boolean
  stopReason?: string
  errorCode?: string
  teardownError?: boolean
}
export type StepExecutor = (request: StepExecution) => Promise<string>
export type RunnerProber = (binary: string) => Promise<boolean>
export function edgeKey(stepId: string, edge: StepTransition): string {
  return `${stepId}:${edge.outcome}:${edge.targetStepId}`
}
