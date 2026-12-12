/** Shared contract types between superdsh-voice host and browser client. */

export type VoiceRecognitionLang = 'auto' | 'zh-CN' | 'en-US' | 'ja-JP'

export interface VoiceSettings {
  readonly recognitionLang: VoiceRecognitionLang
  readonly ttsVoiceUri: string
  readonly ttsRate: number
  readonly ttsPitch: number
  readonly skipCodeBlocks: boolean
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  recognitionLang: 'auto',
  ttsVoiceUri: '',
  ttsRate: 1.05,
  ttsPitch: 1.0,
  skipCodeBlocks: true,
}

export interface VoiceMessagePayload {
  readonly sessionId: string
  readonly messageId: string
  readonly markdown: string
  readonly speakableText: string
  readonly chunks: readonly string[]
}
