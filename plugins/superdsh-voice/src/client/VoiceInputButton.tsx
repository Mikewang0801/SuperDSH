/** Composer toolbar microphone button with Alt+V shortcut for browser speech dictation. */

import { useEffect, useRef, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { VoiceController } from './controller.ts'

export type VoiceInputButtonProps = PropsRuntime<'conversation.input.right'>
  & PropsLocale<'superdsh.voice'>
  & { readonly controller: VoiceController }

export function VoiceInputButton({ sessionId, inputActions, useInput, controller, t }: VoiceInputButtonProps) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const hidden = snapshot.isDesktop && snapshot.builtinVoiceActive
  const locked = useInput(state => state.phase === 'adjudicating' || state.phase === 'submitting' || state.phase === 'sending')
  const listening = snapshot.dictation.phase === 'listening' && snapshot.dictation.sessionId === sessionId

  const toggleRef = useRef<() => void>(() => {})
  toggleRef.current = () => {
    if (locked && !listening) return
    controller.toggleDictation(sessionId, text => inputActions.insertText(text, inputActions.captureInsertion()))
  }

  useEffect(() => {
    return () => {
      controller.stopDictation()
    }
  }, [controller, sessionId])

  useEffect(() => {
    if (hidden) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyV') {
        const target = event.target as HTMLElement | null
        if (target?.closest('[role="dialog"], dialog') !== null) return
        event.preventDefault()
        toggleRef.current()
      } else if (event.key === 'Escape' && listening) {
        event.preventDefault()
        controller.stopDictation()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [controller, hidden, listening])

  if (hidden) return null
  const label = snapshot.isDesktop ? t('mic.desktopStart') : listening ? t('mic.stop') : t('mic.start')

  return (
    <button
      type="button"
      className="sdsh-voice-icon-btn"
      data-superdsh-voice-input={listening ? 'listening' : 'idle'}
      data-active={listening ? 'listening' : undefined}
      aria-label={label}
      aria-pressed={listening}
      title={label}
      disabled={locked && !listening}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={() => { toggleRef.current() }}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="5.75" y="2" width="4.5" height="7.5" rx="2.25" stroke="currentColor" strokeWidth="1.35" />
        <path d="M3.5 7.75C3.5 10.2353 5.51472 12.25 8 12.25C10.4853 12.25 12.5 10.2353 12.5 7.75" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
        <path d="M8 12.25V14.25" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    </button>
  )
}
