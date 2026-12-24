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
export type WorkflowRunOrigin = 'workspace_panel' | 'chat'
export type WorkflowSuggestionStatus = 'pending' | 'started' | 'dismissed' | 'superseded'
export type WorkflowSuggestionSource = 'agent_tool' | 'slash_command' | 'action_card'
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
  sessionId?: string
  origin?: WorkflowRunOrigin
  summaryTitle?: string
  suggestionId?: string
  receiptInjectedAt?: number
}
export interface RunSummary {
  id: string
  revision?: number
  status: WorkflowRunStatus
  createdAt: number
  updatedAt: number
  executionMode: ExecutionMode
  templateId: string
  templateName: string
  task: string
  cwd: string
  stepId: string
  stepTitle: string
  stepIndex: number
  totalSteps: number
  completedSteps: number
  activeStepStartedAt?: number
  sessionId?: string
  origin?: WorkflowRunOrigin
  summaryTitle?: string
  needsAttention: boolean
}
export interface WorkflowSuggestionStepPreview {
  id: string
  title: string
  agentPolicy: AgentPolicy
  reviewGate?: 'none' | 'human_review'
}
export interface WorkflowSuggestion {
  id: string
  sessionId: string
  cwd: string
  templateId: string
  templateName: string
  templateVersion?: string
  title: string
  task: string
  executionMode: ExecutionMode
  status: WorkflowSuggestionStatus
  runId?: string
  turn?: number
  commandId?: string
  source: WorkflowSuggestionSource
  createdAt: number
  updatedAt: number
  stepsPreview: WorkflowSuggestionStepPreview[]
  orchestratorRoles?: WorkflowOrchestratorRoles
}
export interface WorkflowStatePayload {
  orchestratorRoles: WorkflowOrchestratorRoles
  templates: WorkflowTemplate[]
  runs: RunSummary[]
  suggestions: WorkflowSuggestion[]
  workspaces: WorkspaceOption[]
  runners: RunnerProbeInfo[]
  nativeExecution: Pick<NativeStatus, 'available' | 'defaultModel' | 'reason'>
}
export type WorkflowEvent =
  | { kind: 'state' }
  | { kind: 'run'; runId: string; sessionId?: string }
  | { kind: 'suggestion'; suggestionId: string; sessionId: string }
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
export interface WorkflowOrchestratorRoles { available: boolean; planner?: NativeRoute; executor?: NativeRoute }
export interface StepExecution {
  step: WorkflowStepDef
  selection: StepSelection
  prompt: string
  signal: AbortSignal
}
export interface ProviderStepExecution extends StepExecution {
  runId: string
  cwd: string
  onActivated?: (info: { parentSessionId: string; childSessionId: string }) => void
}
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
export interface WorkflowSessionBridge {
  /** Return a bound summary and its rollback operation, or leave the run unbound. */
  ensureSummarySession(info: { cwd: string; title: string; task: string }): Promise<{
    sessionId: string
    discard(): Promise<void>
  } | undefined>
  /** Persist at most one notice per run and stop before appending if the signal has aborted. */
  injectReceipt(run: WorkflowRun, signal: AbortSignal): Promise<boolean>
}
export function edgeKey(stepId: string, edge: StepTransition): string {
  return `${stepId}:${edge.outcome}:${edge.targetStepId}`
}
