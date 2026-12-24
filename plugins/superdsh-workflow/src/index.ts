import { symbols } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import { dshPath } from '@deepseek-ai/dsh-home-paths'
import { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { createSimulatedStepExecutor } from './adapters.ts'
import { registerWorkflowAgentTools } from './agent-tools.ts'
import { WorkflowEngine } from './engine.ts'
import { registerWorkflowRoutes } from './routes.ts'
import { createSessionBridge } from './session-bridge.ts'
import type { SessionBridgeHost } from './session-bridge.ts'
import { WorkflowStore } from './store.ts'
import { createNativeSubagentBridge } from './subagent-bridge.ts'
import type { NativeRuntimeHost } from './subagent-bridge.ts'
import type { NativeRoute, WorkspaceOption } from './types.ts'

export const name = 'superdsh-workflow'
export const inject = ['webServer']
export function apply(ctx: Context): void {
  ctx.effect(async () => {
    const report = (error: unknown) => ctx.logger.warn(error instanceof Error ? error.message : 'Workflow preview failed')
    const lookup = <T,>(name: string): T | undefined => (ctx as { get(name: string): unknown }).get(name) as T | undefined
    const nativeHost: NativeRuntimeHost = {
      getAgents: () => lookup('agents'),
      getSubagents: () => lookup('subagents'),
      serviceIdentity: service => {
        const original: unknown = Reflect.get(service, symbols.original)
        return original !== null && (typeof original === 'object' || typeof original === 'function') ? original : service
      },
      getLlm: () => lookup('llm'),
      getDefaultModel: () => lookup('agentDefaultModel'),
      getPresets: () => lookup('agentPresets'),
      hasPermissionBoundary: () => lookup('sandboxPolicy') !== undefined && lookup('approval') !== undefined,
      onError: report,
    }
    const sessionHost: SessionBridgeHost = {
      getSessionData: () => lookup('sessionData'),
      getWorkspaceRegistry: () => lookup('workspaceRegistry'),
      getSessionController: () => lookup('sessionController'),
      getSessions: () => lookup('sessions'),
      getAgents: () => lookup('agents'),
      getAgentPreset: async () => {
        const presets = lookup<{ resolve(id?: string): Promise<{ id: string; broken?: string }> }>('agentPresets')
        if (!presets) return undefined
        try {
          const preset = await presets.resolve(undefined)
          return preset.broken === undefined ? preset.id : undefined
        } catch { return undefined }
      },
      onError: report,
    }
    const engine = new WorkflowEngine({
      store: new WorkflowStore(dshPath('data', 'superdsh-workflow'), report),
      executor: createSimulatedStepExecutor(),
      nativeBridge: createNativeSubagentBridge(nativeHost),
      session: createSessionBridge(sessionHost),
      validateChatSession: async sessionId => {
        const controller = sessionHost.getSessionController()
        if (!controller) return false
        try {
          const resolved = await controller.resolveAgent(SessionId(sessionId))
          return 'agent' in resolved && resolved.agent.session.header.origin !== 'subagent'
        } catch { return false }
      },
      getOrchestratorRoles: () => {
        const service = lookup<{ getEffectiveRoles(): { planner: NativeRoute | null; executor: NativeRoute | null } }>('superdshOrchestrator')
        if (!service) return { available: false }
        const { planner, executor } = service.getEffectiveRoles()
        return { available: Boolean(planner && executor), planner: planner ?? undefined, executor: executor ?? undefined }
      },
      getWorkspaces: () => {
        const registry = (ctx as { get(name: string): unknown }).get('workspaceRegistry') as { list(): WorkspaceOption[] } | undefined
        return registry?.list().map(({ id, title, path }) => ({ id, title, path })) ?? []
      },
      onError: report,
    })
    await engine.init()
    const cleanups: (() => void)[] = []
    cleanups.push(registerWorkflowAgentTools(ctx, engine, report))
    cleanups.push(ctx.on('agent/disposed', ({ agent }) => {
      void engine.cancelSessionRuns(agent.id).catch(report)
    }))
    const unregister = registerWorkflowRoutes(ctx.webServer, engine, report)
    return async () => {
      unregister()
      for (const stop of cleanups.reverse()) stop()
      await engine.dispose()
    }
  }, 'superdsh-workflow: runtime')
}
