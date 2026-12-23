/** Mounts the dual-model orchestrator on the existing Agent lifecycle. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandDefinitionId } from '@deepseek-ai/dsh-commands'
import { dshPath } from '@deepseek-ai/dsh-home-paths'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContextFormed, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions'
import { orchestratorCommand } from './command.ts'
import { registerOrchestratorRoutes } from './routes.ts'
import { OrchestratorService } from './service.ts'
import { HANDOFF, REVIEW } from './state-machine.ts'
import { OrchestratorError, OrchestratorStore } from './store.ts'
import type { CatalogModelOption, ModelRouteRef, SuperdshOrchestratorService } from './types.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'superdsh-orchestrator': { kind: 'superdsh-orchestrator' } & ContextFormed
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    superdshOrchestrator: SuperdshOrchestratorService
  }
}

export const name = 'superdsh-orchestrator'
export const inject = ['agents', 'llm', 'tools', 'systemPrompt']

function select(agent: Agent, { provider, model, reasoningEffort }: ModelRouteRef): void {
  agent.model.select({ provider, model, ...(reasoningEffort === undefined ? {}
    : { reasoningEffort: brandString<ReasoningEffortId>(reasoningEffort) }) })
}

const isRoot = (agent: Agent) => agent.session.header.origin !== 'subagent'
const hasPendingHuman = (agent: Agent) => agent.inbox.nextTurn.some(message => message.source.kind === 'user')
  || agent.inbox.nextStep.some(message => message.source.kind === 'user')
const approve = 'Approve & Execute'
const reviewId = 'superdsh-orchestrator-review'
const reportText = { type: 'string', required: true } as const

export async function apply(ctx: Context): Promise<void> {
  await ctx.effect(async () => {
    const onError = () => ctx.logger.warn('SuperDSH orchestrator could not refresh or persist its settings.')
    const service = new OrchestratorService({
      store: new OrchestratorStore(dshPath('data', 'superdsh-orchestrator'), onError),
      catalog: async () => (await Promise.all(ctx.llm.listProviders().map(async provider => {
        try {
          return await Promise.all((await ctx.llm.listModels(provider.id)).map(async entry => {
            const option: CatalogModelOption = { provider: provider.id, providerName: provider.name, model: entry.id, name: entry.name }
            try {
              const { reasoning } = await ctx.llm.resolveModelInfo(provider.id, entry.id)
              if (reasoning) {
                option.reasoningEfforts = reasoning.efforts.map(({ id, name }) => ({ id, name }))
                option.defaultReasoningEffort = reasoning.defaultEffort
              }
            } catch { /* An unresolved route stays visible without a selectable effort. */ }
            return option
          }))
        } catch { return [] }
      }))).flat(),
      defaultModel: () => ctx.get('agentDefaultModel')?.currentSelection(),
      settings: () => ctx.get('settings'),
      onError,
    })
    await service.init()
    const turns = service.turns
    const registry = new AgentToolRegistry()
    const cleanups: (() => void)[] = []
    let disposed = false

    function start(agent: Agent) {
      if (disposed || !isRoot(agent)) return
      turns.start(agent.id, { select: route => select(agent, route), offer: names => registry.set(agent, names) }, service.turnConfig(agent.id))
    }
    function dispose() {
      disposed = true
      turns.dispose()
      for (const stop of cleanups.reverse()) stop()
    }

    try {
      cleanups.push(ctx.reflect.provide('superdshOrchestrator', service))
      cleanups.push(registry.register(defineTool({
        name: HANDOFF,
        environment: 'independent',
        description: 'Give the execution model a complete plan for the work and how to verify it.',
        parameters: {
          plan: { ...reportText, description: 'Complete actionable plan in Markdown.' },
          summary: { type: 'string', description: 'Optional summary, up to 200 characters.' },
          verification: { type: 'string', description: 'Optional verification commands or criteria.' },
        },
        output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
        execute: async ({ plan, summary, verification }, exec) => {
          const agent = exec.agent
          if (!agent || !isRoot(agent) || disposed) throw new OrchestratorError('handoff_unavailable', 409)
          if (!plan.trim() || plan.length > 32_000 || (summary?.length ?? 0) > 200 || (verification?.length ?? 0) > 4000) {
            throw new OrchestratorError('invalid_plan')
          }
          const questions = ctx.get('userQuestions')
          const result = await turns.handoff(agent.id, summary?.trim() || plan.trim().slice(0, 200), questions && (async approvalSignal => {
            const signal = AbortSignal.any([exec.signal, approvalSignal])
            try {
              const answer = await questions.ask({
                agent, signal, questions: [{
                  id: reviewId, header: 'Plan review', question: 'Approve the plan and hand it to the execution model?',
                  detail: verification ? plan + '\n\n## Verification\n\n' + verification : plan,
                  options: [{ label: approve }, { label: 'Revise plan' }],
                  // The temporary review preview renders this detail, including verification.
                  intent: { kind: 'plan-review', approve },
                }],
              })
              signal.throwIfAborted()
              if (disposed) throw new OrchestratorError('handoff_interrupted', 409)
              const items = answer.answers.filter(item => item.id === reviewId)
              const item = items.length === 1 ? items[0] : undefined
              return { approved: item?.selected.length === 1 && item.selected[0] === approve && item.custom === undefined,
                feedback: item?.custom?.slice(0, 4000) }
            } catch (error) {
              approvalSignal.throwIfAborted()
              if (!(error instanceof UserQuestionError) || error.code !== 'ASK_CANCELLED') throw error
              exec.concludeTurn()
              return { approved: false }
            }
          }))
          return result.handedOff ? 'Plan handed off to the execution model. Carry out this plan from the next step.'
            : 'Execution was not approved. Continue planning.' + (result.feedback ? '\nFeedback: ' + result.feedback : '')
        },
      })))
      cleanups.push(registry.register(defineTool({
        name: REVIEW,
        environment: 'independent',
        description: 'Return the execution results and evidence to the orchestration model for review.',
        parameters: {
          reason: { type: 'string', enum: ['completed', 'blocked', 'decision_needed'], required: true, description: 'Why execution is stopping.' },
          report: { ...reportText, description: 'Execution results, evidence, and any remaining blockers.' },
        },
        output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
        execute: async ({ report }, exec) => {
          if (!exec.agent || !isRoot(exec.agent) || disposed) throw new OrchestratorError('review_unavailable', 409)
          if (!report.trim() || report.length > 32_000) throw new OrchestratorError('invalid_report')
          return JSON.stringify(turns.review(exec.agent.id))
        },
      })))
      cleanups.push(ctx.tools.include(registry))
      cleanups.push(ctx.tools.guard(({ agent, name }) => agent && isRoot(agent) ? turns.deny(agent.id, name) : undefined))
      cleanups.push(ctx.systemPrompt.section({
        name: 'superdsh:orchestrator',
        order: ctx.systemPrompt.getSectionOrder('PLAN_POLICY') + 10,
        retirement: 'The dual-model orchestrator is no longer active.',
        replacement: '',
        text: ({ agent }) => agent && isRoot(agent) ? turns.prompt(agent.id) : '',
      }))
      cleanups.push(ctx.on('agent/inbox/inserted', ({ agent, message }) => {
        if (message.source.kind !== 'user') return
        if (agent.status === 'idle' || agent.inbox.nextStep.some(input => input.id === message.id)) start(agent)
      }))
      cleanups.push(ctx.on('session/event', (session, event) => {
        if (event.type !== 'turn/end') return
        const agent = ctx.agents.get(session.id)
        if (!agent || !isRoot(agent)) return
        // Event publication is synchronous and forbids reentrant writes. The
        // driver awaits the completed turn before capturing the next selection.
        queueMicrotask(() => {
          if (disposed || ctx.agents.get(session.id) !== agent) return
          turns.stop(agent.id)
          if (hasPendingHuman(agent)) {
            try { start(agent) } catch { onError() }
          }
        })
      }))
      cleanups.push(ctx.on('agent/pre-step', async ({ agent, messages, modelSelection, signal }, next) => {
        const decision = await next()
        if (!isRoot(agent) || decision.kind === 'reject' || signal.aborted) return decision
        if (!turns.view(agent.id).phase && messages.some(message => message.source.kind === 'user')) start(agent)
        if (!turns.observeStep(agent.id, modelSelection)) {
          ctx.logger.warn('SuperDSH orchestrator blocked a step with an unavailable or mismatched model route.')
          return { kind: 'reject' }
        }
        return decision
      }))
      cleanups.push(ctx.on('agent/turn-stopping', ({ agent, signal }) => {
        if (!isRoot(agent) || signal.aborted || !turns.stopping(agent.id)) return
        agent.steer(createUserMessage({
          content: [{ type: 'text', text: 'Review the preceding execution, its verification evidence, and any remaining blockers.' }],
          source: { kind: 'superdsh-orchestrator', form: 'notice', summary: 'Orchestrator review' },
        }))
      }))
      cleanups.push(ctx.on('agent/status', ({ agent, status }) => {
        if (status === 'running' && !turns.view(agent.id).phase && hasPendingHuman(agent)) start(agent)
      }))
      cleanups.push(ctx.on('agent/disposed', ({ agent }) => { turns.stop(agent.id) }))
      cleanups.push(service.subscribe(event => {
        if (disposed || event.kind !== 'session') return
        const agent = ctx.agents.get(brandString<SessionId>(event.sessionId))
        if (!agent || !isRoot(agent) || agent.status !== 'idle' || turns.view(agent.id).phase) return
        const state = service.getSessionState(event.sessionId)
        if (state.effectiveEnabled && state.ready && state.planner) select(agent, state.planner)
      }))
      const webFiber = ctx.inject(['webServer'], web => {
        web.effect(() => registerOrchestratorRoutes(web.webServer, service, onError))
      })
      cleanups.push(() => { void webFiber.dispose() })
      const commandFiber = ctx.inject(['commands'], commandCtx => {
        commandCtx.commands.register({
          definitionId: brandString<CommandDefinitionId>('superdsh-orchestrator'),
          name: 'orchestrator',
          description: 'Show or change dual-model orchestration for this session.',
          input: { hint: '[status|on|off|auto|confirm|reset]' },
          handler: ({ agent, rawInput }) => orchestratorCommand(service, agent.id, rawInput, isRoot(agent), onError),
        })
      })
      cleanups.push(() => { void commandFiber.dispose() })
    } catch (error) { dispose(); throw error }
    return dispose
  }, 'superdsh-orchestrator: runtime')
}
