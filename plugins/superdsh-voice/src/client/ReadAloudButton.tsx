/** Assistant message action button to read or stop reading an assistant reply aloud. */

import { useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { VoiceController } from './controller.ts'

export type ReadAloudButtonProps = PropsRuntime<'conversation.chat.assistant-actions'>
  & PropsLocale<'superdsh.voice'>
  & { readonly controller: VoiceController }

export function ReadAloudButton({ sessionId, messageId, controller, t }: ReadAloudButtonProps) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const active = snapshot.readAloud
  const matchesThis = !active.isSample && active.sessionId === sessionId && active.messageId === messageId
  const busy = matchesThis && (active.phase === 'loading' || active.phase === 'playing' || active.phase === 'paused')
  const stateLabel = busy ? active.phase : 'idle'
  const label = busy ? t('read.stop') : t('read.start')

  return (
    <button
      type="button"
      className="sdsh-voice-icon-btn"
      data-superdsh-voice-read={stateLabel}
      data-active={busy ? 'speaking' : undefined}
      aria-label={label}
      aria-pressed={busy}
      title={label}
      onClick={() => { void controller.toggleReadAloud(sessionId, messageId) }}
    >
      {busy ? (
        <span className="sdsh-voice-eq" data-paused={active.phase === 'paused' ? 'true' : undefined} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
      ) : (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M3 6.25H5.4L8.65 3.5V12.5L5.4 9.75H3C2.58579 9.75 2.25 9.41421 2.25 9V7C2.25 6.58579 2.58579 6.25 3 6.25Z"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path d="M10.75 5.75C11.45 6.45 11.45 9.55 10.75 10.25" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <path d="M12.6 4.15C14.05 5.75 14.05 10.25 12.6 11.85" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
        </svg>
      )}
    </button>
  )
}
