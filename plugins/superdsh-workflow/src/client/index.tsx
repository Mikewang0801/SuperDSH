import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { en, zh } from './locales.ts'
import type { WorkflowLocaleKey } from './locales.ts'
import { installWorkflowStyles } from './styles.ts'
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

export const NS = 'superdsh-workflow'
export const PANEL_ID = 'superdsh-workflow'
export const inject = ['slots', 'locale']

function WorkflowIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
    <rect x="5.5" y="1.5" width="5" height="4" rx="1" /><path d="M8 5.5v3m-4.5 3V8.5h9v3" />
    <rect x="1.5" y="11" width="4" height="3.5" rx="1" /><rect x="10.5" y="11" width="4" height="3.5" rx="1" />
  </svg>
}

export function apply(ctx: Context): void {
  const lookup = <T extends object>(service: string): T | undefined =>
    (ctx as { get(name: string): T | undefined }).get(service)

  const openChildSession = (childSessionId: string, parentSessionId?: string): boolean => {
    const uiWorkspace = lookup<UiWorkspaceLike>('uiWorkspace')
    if (!uiWorkspace?.openSession) return false
    if (parentSessionId && parentSessionId.length > 0) {
      uiWorkspace.openSession({ parentSessionId, childSessionId, mode: 'unknown' })
      return true
    }
    const resolved = lookup<SessionsLike>('sessions')?.subagentAddress?.(childSessionId)
    uiWorkspace.openSession(resolved ?? childSessionId)
    return true
  }

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'superdsh-workflow: dictionaries')
  ctx.effect(() => installWorkflowStyles(), 'superdsh-workflow: styles')
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ openChildSession }),
  }, WorkflowWorkspace))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 16,
    locale: NS,
    label: () => ctx.locale.bind(NS)('nav'),
  }, WorkflowIcon))
}
