/** Client plugin registering the Token usage sidebar launcher and main dashboard panel. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { UsageLocaleKey } from './locales.ts'
import { en, zh } from './locales.ts'
import { installUsageStyles } from './styles.ts'
import { UsageDashboardPage } from './UsageDashboard.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'superdsh-usage': UsageLocaleKey
  }
}

export const NS = 'superdsh-usage'
export const PANEL_ID = 'superdsh-usage'
export const inject = ['slots', 'locale']

function UsageNavIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="2.25" y="8.5" width="2.5" height="5" rx="0.75" stroke="currentColor" strokeWidth="1.25" />
      <rect x="6.75" y="5" width="2.5" height="8.5" rx="0.75" stroke="currentColor" strokeWidth="1.25" />
      <rect x="11.25" y="2.5" width="2.5" height="11" rx="0.75" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  )
}

export function apply(ctx: ClientContext): void {
  const readLocale = () => ctx.locale.getLocale().active
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'superdsh-usage: dictionaries')
  ctx.effect(() => installUsageStyles(), 'superdsh-usage: styles')

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ readLocale }),
  }, UsageDashboardPage))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 15,
    locale: NS,
    label: () => ctx.locale.bind(NS)('nav'),
  }, UsageNavIcon))
}
