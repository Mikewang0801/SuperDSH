import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandDefinitionId } from '@deepseek-ai/dsh-commands'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { WorkflowError } from './engine.ts'
import type { WorkflowEngine } from './engine.ts'
import type { WorkflowSuggestion } from './types.ts'

const WORKFLOW_TOOLS = new Set(['superdsh_list_workflows', 'superdsh_suggest_workflow', 'superdsh_workflow_status'])
const isRoot = (agent: Agent | undefined): agent is Agent => agent !== undefined && agent.session.header.origin !== 'subagent'
const text = { type: 'string' } as const

function lastTurn(ctx: Context, agent: Agent): number | undefined {
  try { return ctx.get('agents')?.turnBoundaryOf(agent.session).lastTurn } catch { return undefined }
}

function suggestionLine(suggestion: WorkflowSuggestion): string {
  const steps = suggestion.stepsPreview.map((step, index) => `${String(index + 1).padStart(2, '0')} ${step.title}`).join(' → ')
  return `- ${suggestion.id} [${suggestion.status}] ${suggestion.title} — ${suggestion.templateName} (${suggestion.executionMode})\n  ${steps}`
}

async function workflowCommand(
  ctx: Context,
  engine: WorkflowEngine,
  agent: Agent,
  rawInput: string,
  commandId: string,
  onError: (error: unknown) => void,
): Promise<{ kind: 'success' | 'error'; text: string }> {
  if (!isRoot(agent)) return { kind: 'error', text: 'Workflows are available in root sessions.' }
  const input = rawInput.trim()
  try {
    if (input === '' || input === 'status') {
      const status = engine.getSessionStatus(agent.id)
      const lines = [
        ...status.runs.map(run => `- ${run.id} [${run.status}] ${run.templateName} — step ${run.stepIndex + 1}/${run.totalSteps} ${run.stepTitle}`),
        ...status.suggestions.filter(item => item.status === 'pending').map(suggestionLine),
      ]
      return { kind: 'success', text: lines.length === 0 ? 'No workflow runs or suggestions in this session.' : lines.join('\n') }
    }
    if (input === 'list') {
      const described = await engine.describeWorkflows(false)
      return { kind: 'success', text: described.templates.map(template => `- ${template.id} — ${template.name} (${template.steps.length} steps)`).join('\n') || 'No workflow templates.' }
    }
    if (input.startsWith('run')) {
      const rest = input.slice(3).trim()
      const described = await engine.describeWorkflows(false)
      const first = rest.split(/\s+/u)[0] ?? ''
      const known = described.templates.some(template => template.id === first)
      const templateId = known ? first : (described.orchestratorRoles.available ? 'orchestrator-dual-model' : 'fullstack-delivery')
      const task = known ? rest.slice(first.length).trim() : rest
      if (task.length === 0) return { kind: 'error', text: 'Usage: /workflow run [templateId] <task>' }
      const cwd = agent.session.header.cwd
      if (typeof cwd !== 'string') return { kind: 'error', text: 'This session has no working directory.' }
      const turn = lastTurn(ctx, agent)
      const suggestion = await engine.suggestWorkflow({
        sessionId: agent.id, cwd, templateId, task, source: 'slash_command', commandId,
        ...(turn === undefined ? {} : { turn }),
      })
      return { kind: 'success', text: `Workflow suggestion "${suggestion.title}" published (${suggestion.templateName}, ${suggestion.stepsPreview.length} steps, ${suggestion.executionMode}). Nothing runs until you click Start on the card.` }
    }
    return { kind: 'error', text: 'Use /workflow [status|list|run [templateId] <task>].' }
  } catch (error) {
    if (error instanceof WorkflowError) return { kind: 'error', text: error.code }
    onError(error)
    return { kind: 'error', text: 'Workflow command failed.' }
  }
}

export function registerWorkflowAgentTools(ctx: Context, engine: WorkflowEngine, onError: (error: unknown) => void): () => void {
  const cleanups: (() => void)[] = []
  let disposed = false

  const toolsFiber = ctx.inject(['tools'], toolCtx => {
    const registry = new AgentToolRegistry()
    cleanups.push(registry.register(defineTool({
      name: 'superdsh_list_workflows',
      environment: 'independent',
      description: 'List SuperDSH workflow templates with step previews, native execution availability and orchestrator roles.',
      parameters: { includeSteps: { type: 'boolean', description: 'Include per-step details for each template.' } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async (args, exec) => {
        if (!isRoot(exec.agent) || disposed) throw new WorkflowError('workflows_unavailable', 409)
        return JSON.stringify(await engine.describeWorkflows(args.includeSteps === true))
      },
    })))
    cleanups.push(registry.register(defineTool({
      name: 'superdsh_suggest_workflow',
      environment: 'independent',
      description: 'Publish a workflow suggestion card in this conversation. The workflow only starts after the user clicks Start on the card; nothing executes now.',
      parameters: {
        templateId: { ...text, required: true, description: 'Template id from superdsh_list_workflows.' },
        task: { ...text, required: true, description: 'Task description the workflow should deliver.' },
        title: { ...text, description: 'Optional short card title.' },
        executionMode: { type: 'string', enum: ['provider', 'simulated'], description: 'Execution mode; defaults to simulated.' },
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async (args, exec) => {
        const agent = exec.agent
        if (!isRoot(agent) || disposed) throw new WorkflowError('suggest_unavailable', 409)
        const cwd = agent.session.header.cwd
        if (typeof cwd !== 'string') throw new WorkflowError('workspace_not_authorized', 403)
        const turn = lastTurn(ctx, agent)
        const suggestion = await engine.suggestWorkflow({
          sessionId: agent.id, cwd, templateId: args.templateId, task: args.task,
          ...(args.title === undefined ? {} : { title: args.title }),
          ...(args.executionMode === undefined ? {} : { executionMode: args.executionMode }),
          source: 'agent_tool', ...(turn === undefined ? {} : { turn }),
        })
        return JSON.stringify({ suggestionId: suggestion.id, status: suggestion.status, template: suggestion.templateName })
      },
    })))
    cleanups.push(registry.register(defineTool({
      name: 'superdsh_workflow_status',
      environment: 'independent',
      description: 'Show workflow runs and pending suggestions bound to this conversation, or one run by id.',
      parameters: { runId: { ...text, description: 'Optional run id; defaults to this session\'s runs.' } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async (args, exec) => {
        const agent = exec.agent
        if (!isRoot(agent) || disposed) throw new WorkflowError('status_unavailable', 409)
        return JSON.stringify(engine.getSessionStatus(agent.id, args.runId))
      },
    })))
    cleanups.push(toolCtx.tools.include(registry))
    cleanups.push(toolCtx.tools.guard(execution => {
      if (!WORKFLOW_TOOLS.has(execution.name)) return undefined
      return isRoot(execution.agent) ? undefined : 'SuperDSH workflow tools are only available in root sessions.'
    }))
  })
  cleanups.push(() => { void toolsFiber.dispose() })

  const promptFiber = ctx.inject(['systemPrompt'], promptCtx => {
    cleanups.push(promptCtx.systemPrompt.section({
      name: 'superdsh:workflow',
      order: promptCtx.systemPrompt.getSectionOrder('PLAN_POLICY') + 20,
      retirement: 'The SuperDSH workflow assistant is no longer active.',
      replacement: '',
      text: ({ agent }) => isRoot(agent) ? 'When the user asks for a multi-step plan, implementation, verification or review flow, call superdsh_suggest_workflow to publish a suggestion card; never start execution yourself — the user starts it from the card. Use superdsh_workflow_status for progress and superdsh_list_workflows for templates. The /workflow command offers status, list and run.' : '',
    }))
  })
  cleanups.push(() => { void promptFiber.dispose() })

  const commandFiber = ctx.inject(['commands'], commandCtx => {
    commandCtx.commands.register({
      definitionId: brandString<CommandDefinitionId>('superdsh-workflow'),
      name: 'workflow',
      description: 'Show or start SuperDSH workflow suggestions for this session.',
      input: { hint: '[status|list|run [templateId] <task>]' },
      handler: ({ agent, rawInput, commandId }) => workflowCommand(ctx, engine, agent, rawInput, commandId, onError),
    })
  })
  cleanups.push(() => { void commandFiber.dispose() })

  return () => {
    disposed = true
    for (const stop of cleanups.reverse()) stop()
  }
}
