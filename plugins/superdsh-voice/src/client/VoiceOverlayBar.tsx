/** Composer overlay bar showing active voice dictation, read-aloud controls, or recoverable notices. */

import { useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { VoiceController } from './controller.ts'
import type { VoiceLocaleKey } from './locales.ts'

export type VoiceOverlayBarProps = PropsRuntime<'conversation.input.dock'>
  & PropsLocale<'superdsh.voice'>
  & { readonly controller: VoiceController }

export function VoiceOverlayBar({ sessionId, inputActions, controller, t }: VoiceOverlayBarProps) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const { dictation, readAloud, settings } = snapshot

  const showDictation = dictation.sessionId === sessionId && dictation.phase !== 'idle'
  const showReadAloud = !readAloud.isSample && readAloud.sessionId === sessionId && readAloud.phase !== 'idle'

  if (!showDictation && !showReadAloud) return null

  const formatNotice = (key: string | undefined, detail: string | undefined): string => {
    const safeKey = (key ?? 'mic.error') as VoiceLocaleKey
    return detail !== undefined && detail !== '' ? t(safeKey, { detail }) : t(safeKey)
  }

  return (
    <div className="sdsh-voice-overlay-wrap" data-superdsh-voice-overlay="">
      {showDictation && (
        <div
          className="sdsh-voice-overlay"
          data-tone={dictation.phase === 'listening' ? 'listening' : 'warning'}
          role="status"
        >
          <div className="sdsh-voice-overlay-main">
            <span className="sdsh-voice-dot" aria-hidden="true" />
            {dictation.phase === 'listening' ? (
              <>
                <span className="sdsh-voice-overlay-badge">{t('mic.listening')}</span>
                <span className="sdsh-voice-overlay-text">
                  {dictation.interimText !== '' ? dictation.interimText : t('mic.interimFallback')}
                </span>
              </>
            ) : (
              <span className="sdsh-voice-overlay-text">
                {formatNotice(dictation.noticeKey, dictation.noticeDetail)}
              </span>
            )}
          </div>
          <div className="sdsh-voice-overlay-actions">
            {dictation.phase === 'listening' ? (
              <button
                type="button"
                className="sdsh-voice-pill-btn"
                data-variant="danger"
                onClick={() => { controller.stopDictation() }}
              >
                {t('mic.stop')}
              </button>
            ) : (
              <>
                {snapshot.isDesktop && !snapshot.builtinVoiceActive && snapshot.canEnableBuiltinVoice
                  && dictation.noticeKey !== 'mic.desktopRestartRequired' && dictation.noticeKey !== 'mic.desktopEnabled' && (
                  <button type="button" className="sdsh-voice-pill-btn" disabled={snapshot.builtinVoiceActivating}
                    onClick={() => { void controller.enableBuiltinVoice(sessionId) }}>
                    {t(snapshot.builtinVoiceActivating ? 'mic.desktopEnablingBtn' : 'mic.desktopEnableAction')}
                  </button>
                )}
                {snapshot.isDesktop && !snapshot.builtinVoiceActive && snapshot.canOpenBuiltinVoiceSettings && (
                  <button type="button" className="sdsh-voice-pill-btn" onClick={() => { controller.openBuiltinVoiceSettings() }}>
                    {t('mic.desktopOpenSettings')}
                  </button>
                )}
                {dictation.pendingText !== undefined && dictation.pendingText !== '' && (
                  <button
                    type="button"
                    className="sdsh-voice-pill-btn"
                    onClick={() => {
                      if (inputActions.insertText(dictation.pendingText!, inputActions.captureInsertion())) {
                        controller.dismissDictationNotice()
                      }
                    }}
                  >
                    {t('mic.insert')}
                  </button>
                )}
                <button
                  type="button"
                  className="sdsh-voice-pill-btn"
                  onClick={() => { controller.dismissDictationNotice() }}
                >
                  {t('read.closeNotice')}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {showReadAloud && (
        <div
          className="sdsh-voice-overlay"
          data-tone={readAloud.phase === 'notice' ? 'warning' : 'speaking'}
          role="status"
        >
          <div className="sdsh-voice-overlay-main">
            <span className="sdsh-voice-dot" aria-hidden="true" />
            {readAloud.phase === 'notice' ? (
              <span className="sdsh-voice-overlay-text">
                {formatNotice(readAloud.noticeKey, readAloud.noticeDetail)}
              </span>
            ) : readAloud.phase === 'loading' ? (
              <span className="sdsh-voice-overlay-text">{t('read.loading')}</span>
            ) : (
              <>
                <span className="sdsh-voice-overlay-badge">
                  {readAloud.phase === 'paused' ? t('read.paused') : t('read.playing')}
                  {readAloud.chunkCount > 1
                    ? ` (${t('read.chunkProgress', { current: readAloud.chunkIndex, total: readAloud.chunkCount })})`
                    : ''}
                </span>
                <span className="sdsh-voice-overlay-text">{readAloud.preview}</span>
              </>
            )}
          </div>
          <div className="sdsh-voice-overlay-actions">
            {(readAloud.phase === 'playing' || readAloud.phase === 'paused') && (
              <>
                <button
                  type="button"
                  className="sdsh-voice-pill-btn"
                  title={t('read.speed')}
                  onClick={() => { controller.cycleReadRate() }}
                >
                  {`${settings.ttsRate.toFixed(2).replace(/0$/u, '')}x`}
                </button>
                <button
                  type="button"
                  className="sdsh-voice-pill-btn"
                  onClick={() => { controller.pauseOrResumeReadAloud() }}
                >
                  {readAloud.phase === 'paused' ? t('read.resume') : t('read.pause')}
                </button>
              </>
            )}
            {readAloud.phase === 'notice' ? (
              <button
                type="button"
                className="sdsh-voice-pill-btn"
                onClick={() => { controller.dismissReadNotice() }}
              >
                {t('read.closeNotice')}
              </button>
            ) : (
              <button
                type="button"
                className="sdsh-voice-pill-btn"
                data-variant="danger"
                onClick={() => { controller.stopReadAloud() }}
              >
                {t('read.stop')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
