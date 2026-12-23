import { symbols } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import { dshPath } from '@deepseek-ai/dsh-home-paths'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { createSimulatedStepExecutor } from './adapters.ts'
import { WorkflowEngine } from './engine.ts'
import { registerWorkflowRoutes } from './routes.ts'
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
    const engine = new WorkflowEngine({
      store: new WorkflowStore(dshPath('data', 'superdsh-workflow'), report),
      executor: createSimulatedStepExecutor(),
      nativeBridge: createNativeSubagentBridge(nativeHost),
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
    const unregister = registerWorkflowRoutes(ctx.webServer, engine, report)
    return async () => { unregister(); await engine.dispose() }
  }, 'superdsh-workflow: runtime')
}
