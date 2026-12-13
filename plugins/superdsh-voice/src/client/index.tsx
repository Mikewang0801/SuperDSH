/** Client plugin registering browser-native voice input, reply read-aloud, and settings section. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { BUILTIN_VOICE_BUNDLE, VoiceController } from './controller.ts'
import { en, zh, type VoiceLocaleKey } from './locales.ts'
import { ReadAloudButton } from './ReadAloudButton.tsx'
import { ensureVoiceStyles } from './styles.ts'
import { VoiceInputButton } from './VoiceInputButton.tsx'
import { VoiceOverlayBar } from './VoiceOverlayBar.tsx'
import { VoiceSettingsSection } from './VoiceSettingsSection.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'superdsh.voice': VoiceLocaleKey
  }
}

export const NS = 'superdsh.voice'
export const SECTION_ID = 'superdsh-voice'
export const inject = ['slots', 'locale']

function VoiceSettingsNavIcon({ size }: PropsRuntime<'settings.section.icon'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="5.75" y="2" width="4.5" height="7.5" rx="2.25" stroke="currentColor" strokeWidth="1.35" />
      <path d="M3.5 7.75C3.5 10.2353 5.51472 12.25 8 12.25C10.4853 12.25 12.5 10.2353 12.5 7.75" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M8 12.25V14.25" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  )
}

interface PluginManager {
  setBundleEnabled(name: string, enabled: boolean): Promise<
    | { ok: true; value: { application: string; error?: { diagnostic?: string; code?: string } } }
    | { ok: false; error: { message: string } }
  >
}

interface PluginNavigation {
  openBundle(name: string): void
}

export function apply(ctx: ClientContext): void {
  let pluginManager: PluginManager | undefined
  const controller = new VoiceController({
    enableBuiltinBundle: async () => {
      if (pluginManager === undefined) return { ok: false, detail: 'Plugin manager unavailable' }
      const result = await pluginManager.setBundleEnabled(BUILTIN_VOICE_BUNDLE, true)
      return result.ok
        ? { ok: true, application: result.value.application, detail: result.value.error?.diagnostic ?? result.value.error?.code }
        : { ok: false, detail: result.error.message }
    },
    openBuiltinSettings: () => { (ctx.get('pluginNavigation') as PluginNavigation | undefined)?.openBundle(BUILTIN_VOICE_BUNDLE) },
  })
  if (controller.getSnapshot().isDesktop) {
    ctx.inject(['remote.speech'], scope => {
      scope.effect(() => {
        controller.setBuiltinVoiceActive(true)
        return () => { controller.setBuiltinVoiceActive(false) }
      }, 'superdsh-voice: builtin speech')
    })
    ctx.inject(['remote.pluginManager'], scope => {
      scope.effect(() => {
        pluginManager = (scope.get('remote') as { pluginManager?: PluginManager } | undefined)?.pluginManager
        controller.setCanEnableBuiltinVoice(pluginManager !== undefined)
        return () => {
          pluginManager = undefined
          controller.setCanEnableBuiltinVoice(false)
        }
      }, 'superdsh-voice: plugin manager')
    })
    ctx.inject(['pluginNavigation'], scope => {
      scope.effect(() => {
        controller.setCanOpenBuiltinVoiceSettings(true)
        return () => { controller.setCanOpenBuiltinVoiceSettings(false) }
      }, 'superdsh-voice: plugin navigation')
    })
  }
  const t = ctx.locale.bind(NS)

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'superdsh-voice: dictionaries')
  ctx.effect(() => ensureVoiceStyles(), 'superdsh-voice: styles')
  ctx.effect(() => () => { controller.dispose() }, 'superdsh-voice: controller')

  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right',
    id: 'superdsh-voice-input',
    order: 20,
    locale: NS,
    inject: () => ({ controller }),
  }, VoiceInputButton))

  ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
    name: 'conversation.chat.assistant-actions',
    id: 'superdsh-voice-read',
    order: 25,
    locale: NS,
    inject: () => ({ controller }),
  }, ReadAloudButton))

  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock',
    id: 'superdsh-voice-bar',
    order: 20,
    locale: NS,
    inject: () => ({ controller }),
  }, VoiceOverlayBar))

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SECTION_ID,
    order: 28,
    label: () => t('nav'),
    locale: NS,
    inject: () => ({ controller }),
  }, VoiceSettingsSection))

  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: SECTION_ID,
  }, VoiceSettingsNavIcon))
}
