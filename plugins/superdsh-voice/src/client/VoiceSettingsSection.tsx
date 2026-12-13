/** Settings panel page for browser-native speech recognition and read-aloud preferences. */

import { useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { VoiceRecognitionLang } from '../types.ts'
import type { VoiceController } from './controller.ts'
import type { VoiceLocaleKey } from './locales.ts'

export type VoiceSettingsSectionProps = PropsRuntime<'settings.section'>
  & PropsLocale<'superdsh.voice'>
  & { readonly controller: VoiceController }

export function VoiceSettingsSection({ controller, t }: VoiceSettingsSectionProps) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const { settings, voices, sttSupported, ttsSupported, readAloud } = snapshot

  const setupNotice = snapshot.desktopSetupNotice
  const sttStatusLabel = snapshot.isDesktop
    ? t(snapshot.builtinVoiceActive ? 'settings.status.desktopActive' : 'settings.status.desktopNeedsBuiltin')
    : t(sttSupported ? 'settings.status.supported' : 'settings.status.unsupported')

  const samplePlaying = Boolean(readAloud.isSample)
    && (readAloud.phase === 'playing' || readAloud.phase === 'paused')
  const sampleNotice = readAloud.isSample && readAloud.phase === 'notice'

  const ttsStatusLabel = !ttsSupported
    ? t('settings.status.unsupported')
    : voices.length > 0
      ? t('settings.status.voicesCount', { count: voices.length })
      : t('settings.status.noVoices')

  return (
    <div className="sdsh-voice-settings" data-superdsh-voice-settings="">
      <div>
        <h2 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 600 }}>{t('settings.title')}</h2>
        <p className="sdsh-voice-settings-desc">{t(snapshot.isDesktop ? 'settings.desktop.subtitle' : 'settings.subtitle')}</p>
      </div>

      <div className="sdsh-voice-status-row">
        <div className="sdsh-voice-status-card">
          <span className="sdsh-voice-status-title">{t('settings.status.sttLabel')}</span>
          <span className="sdsh-voice-status-value" data-ok={sttSupported ? 'true' : 'false'}>
            {sttStatusLabel}
          </span>
        </div>
        <div className="sdsh-voice-status-card">
          <span className="sdsh-voice-status-title">{t('settings.status.ttsLabel')}</span>
          <span className="sdsh-voice-status-value" data-ok={ttsSupported && voices.length > 0 ? 'true' : 'false'}>
            {ttsStatusLabel}
          </span>
        </div>
      </div>

      {snapshot.isDesktop ? (
        <div className="sdsh-voice-row">
          <div className="sdsh-voice-row-copy">
            <span className="sdsh-voice-row-title">{t('settings.desktop.label')}</span>
            <span className="sdsh-voice-row-hint">{t('settings.desktop.desc')}</span>
            {setupNotice !== undefined && (
              <span className="sdsh-voice-row-hint" role="status">
                {setupNotice.detail === undefined ? t(setupNotice.key) : t(setupNotice.key, { detail: setupNotice.detail })}
              </span>
            )}
          </div>
          <div className="sdsh-voice-overlay-actions">
            {!snapshot.builtinVoiceActive && snapshot.canEnableBuiltinVoice
              && setupNotice?.key !== 'mic.desktopRestartRequired' && setupNotice?.key !== 'mic.desktopEnabled' && (
              <button type="button" className="sdsh-voice-pill-btn" disabled={snapshot.builtinVoiceActivating}
                onClick={() => { void controller.enableBuiltinVoice() }}>
                {t(snapshot.builtinVoiceActivating ? 'mic.desktopEnablingBtn' : 'mic.desktopEnableAction')}
              </button>
            )}
            {snapshot.canOpenBuiltinVoiceSettings && (
              <button type="button" className="sdsh-voice-pill-btn" onClick={() => { controller.openBuiltinVoiceSettings() }}>
                {t('mic.desktopOpenSettings')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="sdsh-voice-row">
          <div className="sdsh-voice-row-copy">
            <label htmlFor="sdsh-voice-stt-lang" className="sdsh-voice-row-title">
              {t('settings.recognitionLang.label')}
            </label>
            <span className="sdsh-voice-row-hint">{t('settings.recognitionLang.desc')}</span>
          </div>
          <select
            id="sdsh-voice-stt-lang"
            className="sdsh-voice-select"
            value={settings.recognitionLang}
            onChange={(event) => {
              controller.updateSettings({ recognitionLang: event.target.value as VoiceRecognitionLang })
            }}
          >
            <option value="auto">{t('settings.recognitionLang.auto')}</option>
            <option value="zh-CN">{t('settings.recognitionLang.zh')}</option>
            <option value="en-US">{t('settings.recognitionLang.en')}</option>
            <option value="ja-JP">{t('settings.recognitionLang.ja')}</option>
          </select>
        </div>
      )}

      <div className="sdsh-voice-row">
        <div className="sdsh-voice-row-copy">
          <label htmlFor="sdsh-voice-tts-voice" className="sdsh-voice-row-title">
            {t('settings.voice.label')}
          </label>
          <span className="sdsh-voice-row-hint">{t('settings.voice.desc')}</span>
        </div>
        <select
          id="sdsh-voice-tts-voice"
          className="sdsh-voice-select"
          value={settings.ttsVoiceUri}
          onChange={(event) => {
            controller.updateSettings({ ttsVoiceUri: event.target.value })
          }}
        >
          <option value="">{t('settings.voice.default')}</option>
          {voices.map(voice => (
            <option key={voice.voiceURI} value={voice.voiceURI}>
              {`${voice.name} (${voice.lang})`}
            </option>
          ))}
        </select>
      </div>

      <div className="sdsh-voice-row">
        <div className="sdsh-voice-row-copy">
          <label htmlFor="sdsh-voice-rate" className="sdsh-voice-row-title">
            {t('settings.rate.label')}
          </label>
          <span className="sdsh-voice-row-hint">{t('settings.rate.desc')}</span>
        </div>
        <div className="sdsh-voice-range-wrap">
          <input
            id="sdsh-voice-rate"
            type="range"
            className="sdsh-voice-range"
            min={0.7}
            max={2.0}
            step={0.05}
            value={settings.ttsRate}
            onChange={(event) => {
              controller.updateSettings({ ttsRate: Number(event.target.value) })
            }}
          />
          <span className="sdsh-voice-range-val">{`${settings.ttsRate.toFixed(2)}x`}</span>
        </div>
      </div>

      <div className="sdsh-voice-row">
        <div className="sdsh-voice-row-copy">
          <label htmlFor="sdsh-voice-pitch" className="sdsh-voice-row-title">
            {t('settings.pitch.label')}
          </label>
          <span className="sdsh-voice-row-hint">{t('settings.pitch.desc')}</span>
        </div>
        <div className="sdsh-voice-range-wrap">
          <input
            id="sdsh-voice-pitch"
            type="range"
            className="sdsh-voice-range"
            min={0.7}
            max={1.3}
            step={0.05}
            value={settings.ttsPitch}
            onChange={(event) => {
              controller.updateSettings({ ttsPitch: Number(event.target.value) })
            }}
          />
          <span className="sdsh-voice-range-val">{settings.ttsPitch.toFixed(2)}</span>
        </div>
      </div>

      <div className="sdsh-voice-row">
        <div className="sdsh-voice-row-copy">
          <span className="sdsh-voice-row-title">{t('settings.skipCode.label')}</span>
          <span className="sdsh-voice-row-hint">{t('settings.skipCode.desc')}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.skipCodeBlocks}
          aria-label={t('settings.skipCode.label')}
          className="sdsh-voice-toggle"
          onClick={() => { controller.updateSettings({ skipCodeBlocks: !settings.skipCodeBlocks }) }}
        >
          <span className="sdsh-voice-toggle-thumb" />
        </button>
      </div>

      <div className="sdsh-voice-row">
        <div className="sdsh-voice-row-copy">
          <span className="sdsh-voice-row-title">{t('settings.sample.label')}</span>
          <span className="sdsh-voice-row-hint">
            {sampleNotice
              ? (readAloud.noticeDetail
                ? t((readAloud.noticeKey ?? 'read.failed') as VoiceLocaleKey, { detail: readAloud.noticeDetail })
                : t((readAloud.noticeKey ?? 'read.noVoices') as VoiceLocaleKey))
              : t('settings.sample.desc')}
          </span>
        </div>
        <button
          type="button"
          className="sdsh-voice-pill-btn"
          data-variant={samplePlaying ? 'danger' : undefined}
          onClick={() => { controller.toggleSample(t('settings.sample.text')) }}
        >
          {samplePlaying ? t('settings.sample.stop') : t('settings.sample.play')}
        </button>
      </div>

      <div className="sdsh-voice-tip">
        <div className="sdsh-voice-tip-title">{t('settings.tip.title')}</div>
        <div className="sdsh-voice-tip-body">{t(snapshot.isDesktop ? 'settings.desktop.tip' : 'settings.tip.body')}</div>
      </div>
    </div>
  )
}
