// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { BUILTIN_TEMPLATES } from '../src/templates.ts'
import type {
  RunSummary,
  WorkflowRun,
  WorkflowStatePayload,
  WorkflowSuggestion,
} from '../src/types.ts'
import type { WorkflowApiClient } from '../src/client/api.ts'
import { zh } from '../src/client/locales.ts'
import { summarizeRun, WorkflowClientStore } from '../src/client/store.ts'
import {
  WorkflowCommandView,
  WorkflowSessionDock,
  WorkflowTurnTailCard,
} from '../src/client/WorkflowChatCard.tsx'

const tZh = ((key: keyof typeof zh) => zh[key]) as PropsLocale<'superdsh-workflow'>['t']

function makeRun(overrides: Partial<WorkflowRun> = {}): WorkflowRun {
  const template = structuredClone(BUILTIN_TEMPLATES[0]!)
  return {
    id: 'run-hero-1',
    template,
    cwd: 'D:\\repo',
    task: 'Hero workflow task',
    executionMode: 'simulated',
    status: 'running',
    stepId: template.steps[0]!.id,
    revision: 1,
    createdAt: 1_000,
    updatedAt: 2_000,
    turns: [{ stepId: template.steps[0]!.id, executionMode: 'simulated', startedAt: 1_000 }],
    retries: {},
    sessionId: 'sess-hero',
    origin: 'chat',
    suggestionId: 'sug-hero-1',
    summaryTitle: 'Hero workflow task',
    ...overrides,
  }
}

function makeSuggestion(overrides: Partial<WorkflowSuggestion> = {}): WorkflowSuggestion {
  const template = BUILTIN_TEMPLATES[0]!
  return {
    id: 'sug-hero-1',
    sessionId: 'sess-hero',
    cwd: 'D:\\repo',
    templateId: template.id,
    templateName: template.name,
    title: 'Hero workflow task',
    task: 'Hero workflow task',
    executionMode: 'simulated',
    status: 'pending',
    source: 'slash_command',
    commandId: 'cmd-hero-1',
    turn: 0,
    createdAt: 1_000,
    updatedAt: 1_000,
    stepsPreview: template.steps.map(step => ({
      id: step.id,
      title: step.title,
      agentPolicy: step.agentPolicy,
      reviewGate: step.reviewGate,
    })),
    ...overrides,
  }
}

function makeState(overrides: Partial<WorkflowStatePayload> = {}): WorkflowStatePayload {
  return {
    orchestratorRoles: { available: false },
    templates: [...structuredClone(BUILTIN_TEMPLATES)],
    runs: [],
    suggestions: [],
    workspaces: [{ id: 'ws-1', title: 'SuperDSH', path: 'D:\\repo' }],
    runners: [],
    nativeExecution: { available: true, defaultModel: { provider: 'deepseek', model: 'deepseek-chat' } },
    ...overrides,
  }
}

function createFakeClient(overrides: Partial<WorkflowApiClient> = {}): WorkflowApiClient {
  const notImplemented = () => Promise.reject(new Error('not_implemented'))
  return {
    state: overrides.state ?? (async () => makeState()),
    run: overrides.run ?? notImplemented,
    sessionStatus: overrides.sessionStatus ?? notImplemented,
    probe: overrides.probe ?? (async () => []),
    exportFlow: overrides.exportFlow ?? notImplemented,
    importFlow: overrides.importFlow ?? notImplemented,
    saveTemplate: overrides.saveTemplate ?? notImplemented,
    deleteTemplate: overrides.deleteTemplate ?? notImplemented,
    start: overrides.start ?? notImplemented,
    startSuggestion: overrides.startSuggestion ?? notImplemented,
    dismissSuggestion: overrides.dismissSuggestion ?? notImplemented,
    action: overrides.action ?? notImplemented,
  }
}

function dockElement(store: WorkflowClientStore, sessionId: string) {
  const dockProps = {
    session: {} as PropsRuntime<'conversation.input.dock'>['session'],
    input: {} as PropsRuntime<'conversation.input.dock'>['input'],
    sessionId,
    store,
    t: tZh,
    openChildSession: () => true,
    focusRunInCanvas: () => {},
  } as unknown as Parameters<typeof WorkflowSessionDock>[0]
  return createElement(WorkflowSessionDock, dockProps)
}

function renderDock(store: WorkflowClientStore, sessionId: string): string {
  return renderToStaticMarkup(dockElement(store, sessionId))
}

function renderCommandView(store: WorkflowClientStore, sessionId: string, commandId: string, args = 'run'): string {
  const cmdProps = {
    node: {
      commandId,
      name: 'workflow',
      args,
    },
    sessionId,
    store,
    t: tZh,
    openChildSession: () => true,
    focusRunInCanvas: () => {},
  } as unknown as Parameters<typeof WorkflowCommandView>[0]
  return renderToStaticMarkup(createElement(WorkflowCommandView, cmdProps))
}

function renderTurnTail(store: WorkflowClientStore, sessionId: string, turn: number): string {
  const turnProps = {
    turn: { turn },
    sessionId,
    store,
    t: tZh,
    openChildSession: () => true,
    focusRunInCanvas: () => {},
  } as unknown as Parameters<typeof WorkflowTurnTailCard>[0]
  return renderToStaticMarkup(createElement(WorkflowTurnTailCard, turnProps))
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  return haystack.split(needle).length - 1
}

describe('WorkflowSessionDock real React rendering regression', () => {
  it('supports full pure-/workflow blank Hero lifecycle: pending -> started/active -> in-place decision -> second concurrent suggestion -> terminal result -> transcript handoff', async () => {
    const template = structuredClone(BUILTIN_TEMPLATES[0]!)
    const reviewStepId = template.steps[0]!.id
    const acceptStepId = template.steps.at(-1)!.id
    const sug1 = makeSuggestion({ id: 'sug-hero-1', commandId: 'cmd-hero-1', turn: 0, updatedAt: 1_000 })
    const sug2 = makeSuggestion({
      id: 'sug-hero-2',
      commandId: 'cmd-hero-2',
      turn: 0,
      title: 'Second Hero workflow',
      task: 'Second Hero workflow',
      updatedAt: 5_000,
    })

    let suggestions: WorkflowSuggestion[] = [sug1]
    let currentRun: WorkflowRun | undefined

    const store = new WorkflowClientStore({
      client: createFakeClient({
        state: async () => makeState({
          runs: currentRun ? [summarizeRun(currentRun)] : [],
          suggestions: [...suggestions],
        }),
        sessionStatus: async () => ({
          runs: currentRun ? [summarizeRun(currentRun)] : [],
          suggestions: [...suggestions],
        }),
        run: async () => {
          if (!currentRun) throw new Error('run_not_found')
          return structuredClone(currentRun)
        },
        startSuggestion: async (id) => {
          expect(id).toBe('sug-hero-1')
          currentRun = makeRun({
            id: 'run-hero-1',
            template,
            status: 'running',
            stepId: reviewStepId,
            revision: 1,
            updatedAt: 2_000,
          })
          const started: WorkflowSuggestion = {
            ...sug1,
            status: 'started',
            runId: currentRun.id,
            updatedAt: 2_000,
          }
          suggestions = [started]
          return { suggestion: started, run: structuredClone(currentRun) }
        },
      }),
      createEventSource: () => null,
      pollIntervalMs: 60_000,
    })

    await store.refreshState()

    // 1. Blank Hero (no regular prompt, turn 0): first pending suggestion card renders in dock
    const htmlPending = renderDock(store, 'sess-hero')
    expect(htmlPending).toContain('data-superdsh-wf-card="suggestion"')
    expect(htmlPending).toContain('data-suggestion-id="sug-hero-1"')
    expect(htmlPending).toContain(zh.startWorkflow)
    expect(htmlPending).not.toContain('sdshWfDockBar')

    // 2. Click Start on blank Hero suggestion: evolves into full live run card bound to run-hero-1 (NOT collapsed bar)
    await store.startSuggestion('sug-hero-1', 'simulated')
    const htmlRunning = renderDock(store, 'sess-hero')
    expect(htmlRunning).toContain('data-superdsh-wf-card="run"')
    expect(htmlRunning).toContain('data-run-id="run-hero-1"')
    expect(htmlRunning).toContain('sdshWfStepper')
    expect(htmlRunning).toContain(zh.openInCanvas)
    expect(htmlRunning).not.toContain('sdshWfDockBar')

    // 3. Run pauses at waiting_review: full in-place decision form renders directly in the dock
    currentRun = {
      ...currentRun!,
      status: 'waiting_review',
      stepId: reviewStepId,
      revision: 2,
      updatedAt: 3_000,
      turns: [{
        stepId: reviewStepId,
        executionMode: 'simulated',
        startedAt: 1_000,
        finishedAt: 2_500,
        report: {
          outcome: 'done',
          summary: 'Plan ready for review',
          deliverables: [],
        },
      }],
    }
    store.upsertRun(currentRun)
    const htmlReview = renderDock(store, 'sess-hero')
    expect(htmlReview).toContain('data-superdsh-wf-card="run"')
    expect(htmlReview).toContain('data-state="waiting_review"')
    expect(htmlReview).toContain('sdshWfChatDecisionBox')
    expect(htmlReview).toContain(zh.actionRequired)
    expect(htmlReview).toContain('sdshWfDecisionCompact')
    expect(htmlReview).toContain('Plan ready for review')

    // 4. While run-hero-1 is still active, user sends a second /workflow run (turn 0, unmounted):
    // BOTH the active run card AND the second pending suggestion card render simultaneously in the dock
    suggestions = [sug2, suggestions[0]!]
    await store.refreshState()
    const htmlConcurrent = renderDock(store, 'sess-hero')
    expect(countOccurrences(htmlConcurrent, 'data-superdsh-wf-card="run"')).toBe(1)
    expect(htmlConcurrent).toContain('data-run-id="run-hero-1"')
    expect(htmlConcurrent).toContain('sdshWfChatDecisionBox')
    expect(countOccurrences(htmlConcurrent, 'data-superdsh-wf-card="suggestion"')).toBe(1)
    expect(htmlConcurrent).toContain('data-suggestion-id="sug-hero-2"')
    expect(htmlConcurrent).toContain('Second Hero workflow')
    expect(htmlConcurrent).toContain(zh.startWorkflow)

    // 5. Transcript mounts inline commandviews while run-hero-1 is active & sug-hero-2 is pending:
    // dock yields full cards and keeps ONLY the compact sticky dock bar for active run-hero-1 (0 duplicate cards)
    const unregSug1 = store.registerInlineSuggestion('sug-hero-1')
    const unregRun1 = store.registerInlineRun('run-hero-1')
    const unregSug2 = store.registerInlineSuggestion('sug-hero-2')
    const htmlCmd1Active = renderCommandView(store, 'sess-hero', 'cmd-hero-1')
    const htmlCmd2Pending = renderCommandView(store, 'sess-hero', 'cmd-hero-2')
    const htmlDockHandedOffActive = renderDock(store, 'sess-hero')

    expect(htmlCmd1Active).toContain('data-superdsh-wf-card="run"')
    expect(htmlCmd1Active).toContain('data-run-id="run-hero-1"')
    expect(htmlCmd2Pending).toContain('data-superdsh-wf-card="suggestion"')
    expect(htmlCmd2Pending).toContain('data-suggestion-id="sug-hero-2"')
    expect(htmlDockHandedOffActive).toContain('sdshWfDockBar')
    expect(htmlDockHandedOffActive).not.toContain('data-superdsh-wf-card="run"')
    expect(htmlDockHandedOffActive).not.toContain('data-superdsh-wf-card="suggestion"')

    // Unmount inline cards to simulate staying on blank Hero through terminal states (no regular prompt ever sent)
    unregSug1()
    unregRun1()
    unregSug2()
    suggestions = [{ ...sug1, status: 'started', runId: 'run-hero-1', updatedAt: 2_000 }]

    // 6a. waiting_input (human acceptance) on blank Hero: in-place decision form renders directly in dock
    currentRun = {
      ...currentRun!,
      status: 'waiting_input',
      stepId: acceptStepId,
      revision: 3,
      updatedAt: 5_500,
    }
    store.upsertRun(currentRun)
    await store.refreshState()

    const htmlInputBlank = renderDock(store, 'sess-hero')
    expect(htmlInputBlank).toContain('data-superdsh-wf-card="run"')
    expect(htmlInputBlank).toContain('data-state="waiting_input"')
    expect(htmlInputBlank).toContain('sdshWfChatDecisionBox')
    expect(htmlInputBlank).toContain(zh.openInCanvas)

    // 6b. Terminal completed state on blank Hero: dock stays visible with final summary + Open in Canvas
    currentRun = {
      ...currentRun!,
      status: 'completed',
      stepId: acceptStepId,
      revision: 4,
      updatedAt: 6_000,
      turns: [
        ...currentRun!.turns,
        {
          stepId: acceptStepId,
          executionMode: 'simulated',
          startedAt: 4_000,
          finishedAt: 6_000,
          report: {
            outcome: 'pass',
            summary: 'All acceptance criteria verified',
            deliverables: [],
          },
        },
      ],
    }
    store.upsertRun(currentRun)
    await store.refreshState()

    const htmlCompletedBlank = renderDock(store, 'sess-hero')
    expect(htmlCompletedBlank).not.toBe('')
    expect(htmlCompletedBlank).toContain('data-superdsh-wf-card="run"')
    expect(htmlCompletedBlank).toContain('data-run-id="run-hero-1"')
    expect(htmlCompletedBlank).toContain('data-state="completed"')
    expect(htmlCompletedBlank).toContain('All acceptance criteria verified')
    expect(htmlCompletedBlank).toContain(zh.openInCanvas)

    // 6c. Terminal failed state on blank Hero: dock stays visible with error + Retry + Open in Canvas
    currentRun = {
      ...currentRun,
      status: 'failed',
      error: 'step_timeout',
      revision: 5,
      updatedAt: 7_000,
    }
    store.upsertRun(currentRun)
    await store.refreshState()

    const htmlFailedBlank = renderDock(store, 'sess-hero')
    expect(htmlFailedBlank).toContain('data-superdsh-wf-card="run"')
    expect(htmlFailedBlank).toContain('data-state="failed"')
    expect(htmlFailedBlank).toContain(zh.retry)
    expect(htmlFailedBlank).toContain(zh.openInCanvas)

    // 6d. Terminal cancelled state on blank Hero: dock stays visible with cancelled status + Open in Canvas
    currentRun = {
      ...currentRun,
      status: 'cancelled',
      error: undefined,
      revision: 6,
      updatedAt: 8_000,
    }
    store.upsertRun(currentRun)
    await store.refreshState()

    const htmlCancelledBlank = renderDock(store, 'sess-hero')
    expect(htmlCancelledBlank).toContain('data-superdsh-wf-card="run"')
    expect(htmlCancelledBlank).toContain('data-state="cancelled"')
    expect(htmlCancelledBlank).toContain(zh.openInCanvas)

    // 7. Once transcript mounts the terminal run card, dock yields completely (empty output, 0 duplicates)
    const unregTerminalSug = store.registerInlineSuggestion('sug-hero-1')
    const unregTerminalRun = store.registerInlineRun('run-hero-1')
    const htmlCmdTerminal = renderCommandView(store, 'sess-hero', 'cmd-hero-1')
    const htmlDockTerminalHandedOff = renderDock(store, 'sess-hero')
    expect(htmlCmdTerminal).toContain('data-superdsh-wf-card="run"')
    expect(htmlCmdTerminal).toContain('data-run-id="run-hero-1"')
    expect(htmlDockTerminalHandedOff).toBe('')

    unregTerminalSug()
    unregTerminalRun()
    store.dispose()
  })

  it('renders an unanchored pending suggestion alongside an inline-mounted active run dock bar', async () => {
    const inlineRun = makeRun({
      id: 'run-ws-1',
      sessionId: 'sess-normal',
      origin: 'workspace_panel',
      suggestionId: undefined,
      status: 'running',
      updatedAt: 3_000,
    })
    const looseSuggestion = makeSuggestion({
      id: 'sug-loose-1',
      sessionId: 'sess-normal',
      commandId: undefined,
      turn: undefined,
      source: 'agent_tool',
      title: 'Follow-up workflow',
      task: 'Follow-up workflow',
      updatedAt: 4_000,
    })
    const runs: RunSummary[] = [summarizeRun(inlineRun)]

    const store = new WorkflowClientStore({
      client: createFakeClient({
        state: async () => makeState({ runs, suggestions: [looseSuggestion] }),
        sessionStatus: async () => ({ runs, suggestions: [looseSuggestion] }),
        run: async () => inlineRun,
      }),
      createEventSource: () => null,
      pollIntervalMs: 60_000,
    })

    await store.refreshState()

    // Inline turn-1 card owns run-ws-1; looseSuggestion is unmounted
    const unregRun = store.registerInlineRun('run-ws-1')
    const htmlTurn1 = renderTurnTail(store, 'sess-normal', 1)
    const htmlDock = renderDock(store, 'sess-normal')

    expect(htmlTurn1).toContain('data-superdsh-wf-card="run"')
    expect(htmlTurn1).toContain('data-run-id="run-ws-1"')
    expect(htmlDock).toContain('sdshWfDockBar')
    expect(htmlDock).toContain('data-run-id="run-ws-1"')
    expect(htmlDock).toContain('data-superdsh-wf-card="suggestion"')
    expect(htmlDock).toContain('data-suggestion-id="sug-loose-1"')

    unregRun()
    store.dispose()
  })
  it('keeps both Hero runs actionable after explicitly starting both suggestions, retains finished result while sibling is active, and hands off only the matching run', async () => {
    const sessionId = 'sess-hero'
    const firstSuggestion = makeSuggestion({
      id: 'sug-hero-1',
      commandId: 'cmd-hero-1',
      title: BUILTIN_TEMPLATES[0]!.name,
      task: 'First workflow',
      status: 'pending',
      updatedAt: 1_000,
    })
    const secondSuggestion = makeSuggestion({
      id: 'sug-hero-2',
      commandId: 'cmd-hero-2',
      title: BUILTIN_TEMPLATES[0]!.name,
      task: 'Second workflow',
      status: 'pending',
      updatedAt: 3_000,
    })
    const acceptStepId = BUILTIN_TEMPLATES[0]!.steps.at(-2)!.id
    const first = makeRun({
      id: 'run-hero-1',
      status: 'waiting_input',
      stepId: acceptStepId,
      task: firstSuggestion.task,
      suggestionId: firstSuggestion.id,
      summaryTitle: firstSuggestion.title,
      updatedAt: 2_000,
    })
    const second = makeRun({
      ...first,
      id: 'run-hero-2',
      task: secondSuggestion.task,
      suggestionId: secondSuggestion.id,
      updatedAt: 4_000,
    })
    const runs = new Map<string, WorkflowRun>()
    const decisions: string[] = []
    let suggestions: WorkflowSuggestion[] = [firstSuggestion]
    const sessionStatus = () => ({
      runs: [...runs.values()].map(summarizeRun),
      suggestions: [...suggestions],
    })
    const store = new WorkflowClientStore({
      client: createFakeClient({
        state: async () => makeState(sessionStatus()),
        sessionStatus: async () => sessionStatus(),
        run: async id => structuredClone(runs.get(id)!),
        startSuggestion: async (id) => {
          if (id === firstSuggestion.id) {
            const started: WorkflowSuggestion = { ...firstSuggestion, status: 'started', runId: first.id, updatedAt: 2_000 }
            suggestions = [started]
            runs.set(first.id, first)
            return { run: structuredClone(first), suggestion: started }
          }
          expect(id).toBe(secondSuggestion.id)
          const started: WorkflowSuggestion = { ...secondSuggestion, status: 'started', runId: second.id, updatedAt: 4_000 }
          suggestions = [suggestions[0]!, started]
          runs.set(second.id, second)
          return { run: structuredClone(second), suggestion: started }
        },
        action: async (method, submitted) => {
          expect(method).toBe('input')
          expect(submitted.revision).toBe(runs.get(submitted.id)?.revision)
          decisions.push(submitted.id)
          const finished: WorkflowRun = {
            ...submitted,
            status: 'completed',
            revision: submitted.revision + 1,
            updatedAt: submitted.updatedAt + 1_000,
            turns: [
              ...submitted.turns,
              {
                stepId: acceptStepId,
                executionMode: 'simulated',
                startedAt: submitted.updatedAt,
                finishedAt: submitted.updatedAt + 1_000,
                report: {
                  outcome: 'pass',
                  summary: `Completed ${submitted.task}`,
                  deliverables: [],
                },
              },
            ],
          }
          runs.set(finished.id, finished)
          return structuredClone(finished)
        },
      }),
      createEventSource: () => null,
    })

    const container = document.createElement('div')
    const root = createRoot(container)
    const picker = () => container.querySelector<HTMLSelectElement>('[aria-label="' + zh.selectDockRun + '"]')
    const visibleRun = () => container.querySelector('[data-superdsh-wf-card="run"]')
    const dockBar = () => container.querySelector('.sdshWfDockBar')
    const pickRun = (id: string) => act(async () => {
      picker()!.value = id
      picker()!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const submitDecision = () => act(async () => {
      const form = visibleRun()!.querySelector('form.sdshWfDecisionCompact')
      expect(form).not.toBeNull()
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    try {
      // 1. Blank Hero starts with pending sug-hero-1; zero auto-execution until clicked
      await act(async () => { root.render(dockElement(store, sessionId)) })
      expect(runs.size).toBe(0)
      expect(visibleRun()).toBeNull()
      expect(container.querySelector('[data-suggestion-id="sug-hero-1"]')).not.toBeNull()

      // 2. Explicitly click Start on first suggestion -> first run enters waiting_input
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[data-suggestion-id="sug-hero-1"] button[data-variant="primary"]')!.click()
      })
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(first.id)
      expect(visibleRun()?.getAttribute('data-state')).toBe('waiting_input')
      expect(picker()).toBeNull()

      // 3. Second /workflow run arrives while first run is active -> both visible simultaneously
      suggestions = [...suggestions, secondSuggestion]
      await act(async () => { await store.refreshState() })
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(first.id)
      expect(container.querySelector('[data-suggestion-id="sug-hero-2"]')).not.toBeNull()

      // 4. Explicitly click Start on second suggestion -> both active runs selectable via picker
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[data-suggestion-id="sug-hero-2"] button[data-variant="primary"]')!.click()
      })
      expect(Array.from(picker()!.options, option => option.value)).toEqual([second.id, first.id])
      expect(picker()!.options[0]?.textContent).toContain(second.task)
      expect(picker()!.options[1]?.textContent).toContain(first.task)
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(second.id)
      expect(container.querySelectorAll('[data-superdsh-wf-card="run"]')).toHaveLength(1)

      // 5. Submit second run's decision while first run is STILL waiting_input:
      //    second run's completed result + Open in Canvas remain visible, AND first run remains selectable
      await submitDecision()
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(second.id)
      expect(visibleRun()?.getAttribute('data-state')).toBe('completed')
      expect(visibleRun()?.textContent).toContain('Completed Second workflow')
      expect(visibleRun()?.textContent).toContain(zh.openInCanvas)
      expect(Array.from(picker()!.options, option => option.value)).toEqual([second.id, first.id])

      // 6. Inline handoff of active first run does NOT remove completed second run's dock entry
      let unregFirst!: () => void
      await act(async () => { unregFirst = store.registerInlineRun(first.id) })
      expect(dockBar()?.getAttribute('data-run-id')).toBe(first.id)
      expect(picker()).toBeNull()
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(second.id)
      expect(visibleRun()?.getAttribute('data-state')).toBe('completed')

      // Unmount inline first run -> both back in picker; select and submit first run's decision
      await act(async () => { unregFirst() })
      await pickRun(first.id)
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(first.id)
      expect(visibleRun()?.getAttribute('data-state')).toBe('waiting_input')
      await submitDecision()
      expect(decisions).toEqual([second.id, first.id])
      expect(visibleRun()?.getAttribute('data-state')).toBe('completed')
      expect(visibleRun()?.textContent).toContain('Completed First workflow')
      expect(Array.from(picker()!.options, option => option.value)).toContain(second.id)

      // 7. Inline handoff of terminal second run leaves only terminal first run in dock
      await act(async () => { store.registerInlineRun(second.id) })
      expect(picker()).toBeNull()
      expect(visibleRun()?.getAttribute('data-run-id')).toBe(first.id)
      expect(visibleRun()?.getAttribute('data-state')).toBe('completed')
    } finally {
      await act(async () => { root.unmount() })
      store.dispose()
      vi.unstubAllGlobals()
    }
  })

})
