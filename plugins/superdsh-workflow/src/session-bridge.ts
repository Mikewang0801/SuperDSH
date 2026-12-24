import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { ContextFormed } from '@deepseek-ai/dsh-llm'
import { createUserMessage } from '@deepseek-ai/dsh-llm/message'
import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { SessionId as brandSessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-title'
import type { WorkflowRun, WorkflowSessionBridge } from './types.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'superdsh-workflow': { kind: 'superdsh-workflow'; runId?: string; status?: string } & ContextFormed
  }
}

interface SessionDataLike { flush(): Promise<void>; close(): Promise<void> }
interface SessionDataServiceLike {
  create(id: SessionId, meta: { cwd?: string; agentPreset?: string }, options: { seed: readonly SessionEvent[] }): Promise<SessionDataLike>
}
interface WorkspaceLike {
  attachSession(sessionId: SessionId): Promise<void>
  detachSession(sessionId: SessionId): Promise<void>
}
interface WorkspaceRegistryLike { resolveByPath(path: string): Promise<WorkspaceLike | undefined> }
interface ReceiptAgent {
  readonly session: Session
  readonly status: 'idle' | 'running'
  whenIdle(): Promise<void>
}
interface SessionControllerLike {
  resolveAgent(id: SessionId): Promise<{ agent: ReceiptAgent } | { error: unknown }>
  delete(request: { sessionId: SessionId }): Promise<{ readonly deletedSessionIds: readonly SessionId[] }>
}
interface AgentsLike {
  turnBoundaryOf(session: Session): { readonly openTurnStartSeq: SessionSeq | null }
}
export interface SessionBridgeHost {
  getSessionData(): SessionDataServiceLike | undefined
  getWorkspaceRegistry(): WorkspaceRegistryLike | undefined
  getSessionController(): SessionControllerLike | undefined
  getAgents(): AgentsLike | undefined
  getSessions(): { flush(session: Session): Promise<boolean> } | undefined
  getAgentPreset?(): Promise<string | undefined>
  onError?(error: unknown): void
  now?(): number
}

const RECEIPT_POLL_MS = 250

export function createSessionBridge(host: SessionBridgeHost): WorkflowSessionBridge {
  const now = () => host.now?.() ?? Date.now()
  const warn = (error: unknown) => host.onError?.(error instanceof Error ? error : new Error('Workflow session bridge failed'))

  async function ensureSummarySession(info: { cwd: string; title: string; task: string }) {
    const sessionData = host.getSessionData()
    const registry = host.getWorkspaceRegistry()
    const controller = host.getSessionController()
    if (!sessionData || !registry || !controller) return undefined
    const workspace = await registry.resolveByPath(info.cwd).catch(error => { warn(error); return undefined })
    if (!workspace) return undefined
    const sessionId = brandSessionId(`session-wf-${randomUUID()}`)
    const at = now()
    const message = createUserMessage({
      content: [{ type: 'text', text: `工作流汇总会话：${info.title}\n\n任务：${info.task.slice(0, 500)}\n\n各步骤由隔离子会话执行；本会话用于查看实时进度、完成审批与接收完成回执。` }],
      source: { kind: 'superdsh-workflow', form: 'notice', summary: info.title },
    })
    const seed: SessionEvent[] = [
      { type: 'turn/start', seq: SessionSeq(0), time: at, data: { turn: 1 } },
      { type: 'user/message', seq: SessionSeq(1), time: at, data: message, surfaceOp: 'append' },
      { type: 'turn/end', seq: SessionSeq(2), time: at, data: { turn: 1, reason: { kind: 'completed' } } },
      { type: 'session/title', seq: SessionSeq(3), time: at, data: { title: info.title.slice(0, 120), messageSeqs: [], source: { kind: 'user' } } },
    ]
    let preset: string | undefined
    try { preset = await host.getAgentPreset?.() } catch { preset = undefined }
    const discard = async () => {
      try {
        await workspace.detachSession(sessionId)
      } finally {
        await controller.delete({ sessionId })
      }
    }
    let created = false
    try {
      const data = await sessionData.create(sessionId, { cwd: info.cwd, ...(preset === undefined ? {} : { agentPreset: preset }) }, { seed })
      created = true
      try {
        await data.flush()
      } finally {
        await data.close()
      }
      // Resolve before publishing the workspace row so a failed Agent restore cannot leave a linked entry.
      const resolved = await controller.resolveAgent(sessionId)
      if ('error' in resolved) throw new Error('Workflow summary session resolve failed', { cause: resolved.error })
      await workspace.attachSession(sessionId)
      return { sessionId, discard }
    } catch (error) {
      warn(error)
      if (created) await discard().catch(warn)
      return undefined
    }
  }

  async function injectReceipt(run: WorkflowRun, signal: AbortSignal): Promise<boolean> {
    const controller = host.getSessionController()
    const sessions = host.getSessions()
    const agents = host.getAgents()
    if (run.sessionId === undefined || !controller || !agents || !sessions) return false
    signal.throwIfAborted()
    const resolved = await controller.resolveAgent(brandSessionId(run.sessionId))
    signal.throwIfAborted()
    if ('error' in resolved) return false
    const { agent } = resolved
    const { session } = agent
    const events = await session.readEvents(session.inheritedEventCount)
    signal.throwIfAborted()
    if (events.some(event => event.type === 'user/message' && event.data.source?.kind === 'superdsh-workflow'
      && event.data.source.runId === run.id)) return sessions.flush(session)
    await agent.whenIdle()
    signal.throwIfAborted()
    // An open turn can outlive an idle Agent while cancellation is settling.
    while (agent.status !== 'idle' || agents.turnBoundaryOf(session).openTurnStartSeq !== null) {
      await delay(RECEIPT_POLL_MS, undefined, { signal, ref: false })
    }
    signal.throwIfAborted()
    const step = run.template.steps.find(item => item.id === run.stepId)
    const report = run.turns.at(-1)?.report
    const text = [
      `工作流运行 ${run.id} 已结束：${run.status}`,
      `模板：${run.template.name}`,
      `步骤：${step?.title ?? run.stepId}`,
      report ? `摘要：${report.summary.slice(0, 300)}` : undefined,
      run.error ? `错误：${run.error}` : undefined,
    ].filter((line): line is string => line !== undefined).join('\n')
    try {
      agent.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text }],
        source: { kind: 'superdsh-workflow', runId: run.id, status: run.status, form: 'notice', summary: `Workflow run ${run.status}` },
      }), { surfaceOp: 'append' })
      return await sessions.flush(session)
    } catch (error) { warn(error); return false }
  }

  return { ensureSummarySession, injectReceipt }
}
