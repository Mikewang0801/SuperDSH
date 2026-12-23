import type { ExecutionMode, RunnerProbeInfo, WorkflowRun, WorkflowStatePayload, WorkflowTemplate } from '../types.ts'

async function request<T>(path: string, signal?: AbortSignal, body?: unknown): Promise<T> {
  const response = await fetch(`/api/superdsh-workflow/${path}`, {
    credentials: 'same-origin', cache: 'no-store', signal,
    ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const data = await response.json().catch(() => undefined)
  if (!response.ok) throw new Error(typeof data?.code === 'string' ? data.code : `HTTP ${response.status}`,
    { cause: typeof data?.message === 'string' ? data.message : undefined })
  return data as T
}

export const api = {
  state: (signal?: AbortSignal) => request<WorkflowStatePayload>('state', signal),
  run: (id: string, signal?: AbortSignal) => request<WorkflowRun>(`run?id=${encodeURIComponent(id)}`, signal),
  probe: (signal?: AbortSignal) => request<RunnerProbeInfo[]>('runners/probe', signal),
  exportFlow: (id: string, signal?: AbortSignal) => request<{ document: string }>(`templates/export?id=${encodeURIComponent(id)}`, signal),
  importFlow: (document: string, signal?: AbortSignal) => request<WorkflowTemplate>('templates', signal, { document }),
  saveTemplate: (template: WorkflowTemplate, signal?: AbortSignal) => request<WorkflowTemplate>('templates/save', signal, template),
  deleteTemplate: (id: string, signal?: AbortSignal) => request<{ ok: true }>('templates/delete', signal, { id }),
  start: (input: { templateId: string; cwd: string; task: string; executionMode?: ExecutionMode }, signal?: AbortSignal) =>
    request<WorkflowRun>('runs/start', signal, input),
  action: (name: 'pick' | 'review' | 'input' | 'cancel' | 'retry', run: WorkflowRun, signal?: AbortSignal, data?: object) =>
    request<WorkflowRun>(`runs/${name}`, signal, { id: run.id, revision: run.revision, ...data }),
}
