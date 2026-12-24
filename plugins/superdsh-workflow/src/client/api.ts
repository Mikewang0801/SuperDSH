import type {
  ExecutionMode,
  RunnerProbeInfo,
  RunSummary,
  WorkflowRun,
  WorkflowRunOrigin,
  WorkflowStatePayload,
  WorkflowSuggestion,
  WorkflowTemplate,
} from '../types.ts'

export const WORKFLOW_API_PREFIX = '/api/superdsh-workflow/'
export const WORKFLOW_EVENTS_URL = `${WORKFLOW_API_PREFIX}events`

export interface StartRunInput {
  readonly templateId: string
  readonly cwd: string
  readonly task: string
  readonly executionMode?: ExecutionMode
  readonly sessionId?: string
  readonly origin?: WorkflowRunOrigin
  readonly summaryTitle?: string
}

export interface SessionStatusResponse {
  readonly runs: RunSummary[]
  readonly suggestions: WorkflowSuggestion[]
}

export interface StartSuggestionResponse {
  readonly suggestion: WorkflowSuggestion
  readonly run: WorkflowRun
}

export interface WorkflowApiClient {
  state(signal?: AbortSignal): Promise<WorkflowStatePayload>
  run(id: string, signal?: AbortSignal): Promise<WorkflowRun>
  sessionStatus(sessionId: string, runId?: string, signal?: AbortSignal): Promise<SessionStatusResponse>
  probe(signal?: AbortSignal): Promise<RunnerProbeInfo[]>
  exportFlow(id: string, signal?: AbortSignal): Promise<{ document: string }>
  importFlow(document: string, signal?: AbortSignal): Promise<WorkflowTemplate>
  saveTemplate(template: WorkflowTemplate, signal?: AbortSignal): Promise<WorkflowTemplate>
  deleteTemplate(id: string, signal?: AbortSignal): Promise<{ ok: true }>
  start(input: StartRunInput, signal?: AbortSignal): Promise<WorkflowRun>
  startSuggestion(id: string, executionMode?: ExecutionMode, signal?: AbortSignal): Promise<StartSuggestionResponse>
  dismissSuggestion(id: string, signal?: AbortSignal): Promise<WorkflowSuggestion>
  action(
    name: 'pick' | 'review' | 'input' | 'cancel' | 'retry',
    run: WorkflowRun,
    signal?: AbortSignal,
    data?: object,
  ): Promise<WorkflowRun>
}

async function request<T>(path: string, signal?: AbortSignal, body?: unknown): Promise<T> {
  const response = await fetch(`${WORKFLOW_API_PREFIX}${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const data: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const record = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : undefined
    throw new Error(
      typeof record?.code === 'string' ? record.code : `HTTP ${response.status}`,
      { cause: typeof record?.message === 'string' ? record.message : undefined },
    )
  }
  return data as T
}

export const api: WorkflowApiClient = {
  state: (signal?: AbortSignal) => request<WorkflowStatePayload>('state', signal),
  run: (id: string, signal?: AbortSignal) => request<WorkflowRun>(`run?id=${encodeURIComponent(id)}`, signal),
  sessionStatus: (sessionId: string, runId?: string, signal?: AbortSignal) => {
    const query = new URLSearchParams({ sessionId })
    if (runId !== undefined) query.set('runId', runId)
    return request<SessionStatusResponse>(`session/status?${query.toString()}`, signal)
  },
  probe: (signal?: AbortSignal) => request<RunnerProbeInfo[]>('runners/probe', signal),
  exportFlow: (id: string, signal?: AbortSignal) => request<{ document: string }>(`templates/export?id=${encodeURIComponent(id)}`, signal),
  importFlow: (document: string, signal?: AbortSignal) => request<WorkflowTemplate>('templates', signal, { document }),
  saveTemplate: (template: WorkflowTemplate, signal?: AbortSignal) => request<WorkflowTemplate>('templates/save', signal, template),
  deleteTemplate: (id: string, signal?: AbortSignal) => request<{ ok: true }>('templates/delete', signal, { id }),
  start: (input: StartRunInput, signal?: AbortSignal) => request<WorkflowRun>('runs/start', signal, input),
  startSuggestion: (id: string, executionMode?: ExecutionMode, signal?: AbortSignal) =>
    request<StartSuggestionResponse>('suggestions/start', signal, {
      id,
      ...(executionMode === undefined ? {} : { executionMode }),
    }),
  dismissSuggestion: (id: string, signal?: AbortSignal) =>
    request<WorkflowSuggestion>('suggestions/dismiss', signal, { id }),
  action: (name, run, signal, data) =>
    request<WorkflowRun>(`runs/${name}`, signal, { id: run.id, revision: run.revision, ...data }),
}
