import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh } from './locales.ts'
import type { WorkflowLocaleKey } from './locales.ts'
import {
  WorkflowNavBadge,
  WorkflowSessionHover,
  WorkflowSessionLeading,
  WorkflowSessionTrailing,
} from './SidebarSlots.tsx'
import { WorkflowClientStore } from './store.ts'
import { installWorkflowStyles } from './styles.ts'
import {
  WorkflowCommandView,
  WorkflowSessionDock,
  WorkflowTurnTailCard,
} from './WorkflowChatCard.tsx'
import { WorkflowWorkspace } from './WorkflowWorkspace.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap { 'superdsh-workflow': WorkflowLocaleKey }
}

interface SubagentAddressLike {
  readonly parentSessionId: string
  readonly childSessionId: string
  readonly mode: 'one-shot' | 'continuable' | 'unknown'
}

interface UiWorkspaceLike {
  openSession?: (target: string | SubagentAddressLike) => void
}

interface SessionsLike {
  subagentAddress?: (id: string) => SubagentAddressLike | undefined
}

interface LayoutLike {
  selectPanel?: (panelId: MainPanelId | null) => void
}

export const NS = 'superdsh-workflow'
export const PANEL_ID = 'superdsh-workflow'
export const inject = ['slots', 'locale']

function WorkflowIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
      <rect x="5.5" y="1.5" width="5" height="4" rx="1" />
      <path d="M8 5.5v3m-4.5 3V8.5h9v3" />
      <rect x="1.5" y="11" width="4" height="3.5" rx="1" />
      <rect x="10.5" y="11" width="4" height="3.5" rx="1" />
    </svg>
  )
}

export function apply(ctx: Context): void {
  const store = new WorkflowClientStore()
  const lookup = <T extends object>(service: string): T | undefined =>
    (ctx as { get(name: string): T | undefined }).get(service)

  const openSession = (sessionId: string): boolean => {
    const uiWorkspace = lookup<UiWorkspaceLike>('uiWorkspace')
    if (!uiWorkspace?.openSession) return false
    uiWorkspace.openSession(sessionId)
    try { lookup<LayoutLike>('layout')?.selectPanel?.(null) } catch { /* ignore */ }
    return true
  }

  const openChildSession = (childSessionId: string, parentSessionId?: string): boolean => {
    const uiWorkspace = lookup<UiWorkspaceLike>('uiWorkspace')
    if (!uiWorkspace?.openSession) return false
    if (parentSessionId && parentSessionId.length > 0) {
      uiWorkspace.openSession({ parentSessionId, childSessionId, mode: 'unknown' })
      try { lookup<LayoutLike>('layout')?.selectPanel?.(null) } catch { /* ignore */ }
      return true
    }
    const resolved = lookup<SessionsLike>('sessions')?.subagentAddress?.(childSessionId)
    uiWorkspace.openSession(resolved ?? childSessionId)
    try { lookup<LayoutLike>('layout')?.selectPanel?.(null) } catch { /* ignore */ }
    return true
  }

  const focusRunInCanvas = (runId: string): void => {
    store.focusRun(runId)
    try { lookup<LayoutLike>('layout')?.selectPanel?.(PANEL_ID as MainPanelId) } catch { /* ignore */ }
  }

  ctx.effect(() => () => store.dispose(), 'superdsh-workflow: store')
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'superdsh-workflow: dictionaries')
  ctx.effect(() => installWorkflowStyles(), 'superdsh-workflow: styles')

  // 1. Main workflow workbench panel
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ store, openChildSession, openSession }),
  }, WorkflowWorkspace))

  // 2. Sidebar navigation entry + trailing badge (must match PANEL_ID exactly)
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 16,
    locale: NS,
    label: () => ctx.locale.bind(NS)('nav'),
  }, WorkflowIcon))

  ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
    name: 'sidebar.panellist.trailing',
    id: PANEL_ID,
    locale: NS,
    inject: () => ({ store }),
  }, WorkflowNavBadge))

  // 3. Sidebar workspace session row decorations (read-only store lookup, zero session binding)
  ctx.slots.inject('sidebar.session.row.leading', () => ctx.slots.register({
    name: 'sidebar.session.row.leading',
    id: 'superdsh-workflow-leading',
    order: 20,
    locale: NS,
    inject: () => ({ store }),
  }, WorkflowSessionLeading))

  ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
    name: 'sidebar.session.row.trailing',
    id: 'superdsh-workflow-trailing',
    order: 20,
    locale: NS,
    inject: () => ({ store }),
  }, WorkflowSessionTrailing))

  ctx.slots.inject('sidebar.session.row.hover', () => ctx.slots.register({
    name: 'sidebar.session.row.hover',
    id: 'superdsh-workflow-hover',
    order: 20,
    locale: NS,
    inject: () => ({ store }),
  }, WorkflowSessionHover))

  // 4. In-conversation horizontal cards (turn tail, /workflow command view, composer dock)
  const chatInject = (sessionId: SessionId) => ({
    sessionId: String(sessionId),
    store,
    openChildSession,
    focusRunInCanvas,
  })

  ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
    name: 'conversation.chat.turnTail',
    id: 'superdsh-workflow-turn-card',
    order: 15,
    locale: NS,
    inject: chatInject,
  }, WorkflowTurnTailCard))

  ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
    name: 'conversation.chat.commandview',
    key: 'workflow',
    locale: NS,
    inject: chatInject,
  }, WorkflowCommandView))

  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock',
    id: 'superdsh-workflow-dock',
    order: 12,
    locale: NS,
    inject: chatInject,
  }, WorkflowSessionDock))
}
