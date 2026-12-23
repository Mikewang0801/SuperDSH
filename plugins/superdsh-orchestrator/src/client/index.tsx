/** Client plugin registering dual-model orchestrator settings, model-menu overrides, and phase dock bar. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { OrchestratorClientStore } from './api.ts'
import { en, zh } from './locales.ts'
import type { OrchestratorLocaleKey } from './locales.ts'
import { OrchestratorModelOptions } from './OrchestratorModelOptions.tsx'
import { OrchestratorPhaseBar } from './OrchestratorPhaseBar.tsx'
import { OrchestratorSettingsSection } from './OrchestratorSettingsSection.tsx'
import { installOrchestratorStyles } from './styles.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'superdsh-orchestrator': OrchestratorLocaleKey
  }
}

export const name = 'superdsh-orchestrator'
export const NS = 'superdsh-orchestrator'
export const SECTION_ID = 'superdsh-orchestrator'
export const inject = ['slots', 'locale']

interface SettingsNavigationLike {
  openSection?: (id: string) => void
}

function OrchestratorNavIcon({ size }: PropsRuntime<'settings.section.icon'>) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">
      <circle cx="4" cy="4.25" r="2" />
      <circle cx="12" cy="11.75" r="2" />
      <path d="M6 4.25h3.25a2.75 2.75 0 0 1 2.75 2.75v2.75" strokeLinecap="round" />
      <path d="M10 11.75H6.75A2.75 2.75 0 0 1 4 9V6.25" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Mount orchestrator locale copy, styles, settings page, model menu options, and composer dock bar.
 * @param ctx - Client Cordis context providing slots and locale services.
 */
export function apply(ctx: Context): void {
  const store = new OrchestratorClientStore()
  const t = ctx.locale.bind(NS)
  const openSettings = () => {
    const nav = (ctx as { get(name: string): SettingsNavigationLike | undefined }).get('settingsNavigation')
    nav?.openSection?.(SECTION_ID)
  }

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'superdsh-orchestrator: dictionaries')
  ctx.effect(() => installOrchestratorStyles(), 'superdsh-orchestrator: styles')
  ctx.effect(() => () => { store.dispose() }, 'superdsh-orchestrator: store')

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SECTION_ID,
    order: 24,
    label: () => t('nav'),
    locale: NS,
    inject: () => ({ store }),
  }, OrchestratorSettingsSection))

  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: SECTION_ID,
  }, OrchestratorNavIcon))

  ctx.slots.inject('conversation.input.model.options', () => ctx.slots.register({
    name: 'conversation.input.model.options',
    id: 'superdsh-orchestrator',
    order: 20,
    locale: NS,
    inject: () => ({ store, openSettings }),
  }, OrchestratorModelOptions))

  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock',
    id: 'superdsh-orchestrator-bar',
    order: 15,
    locale: NS,
    inject: () => ({ store, openSettings }),
  }, OrchestratorPhaseBar))
}
