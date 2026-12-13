/** Stateful browser controller managing Web Speech dictation, SpeechSynthesis playback, and settings. */

import type { VoiceLocaleKey } from './locales.ts'
import { DEFAULT_VOICE_SETTINGS, type VoiceMessagePayload, type VoiceRecognitionLang, type VoiceSettings } from '../types.ts'

export const BUILTIN_VOICE_BUNDLE = '@deepseek-ai/dsh-experimental-voice-input-bundle'

export type BuiltinBundleEnableResult =
  | { readonly ok: true; readonly application: string; readonly detail?: string }
  | { readonly ok: false; readonly detail: string }

export interface DesktopVoiceBridge {
  readonly isDesktop?: () => boolean
  readonly enableBuiltinBundle?: () => Promise<BuiltinBundleEnableResult>
  readonly openBuiltinSettings?: () => void
}

const STORAGE_KEY = 'superdsh.voice.settings.v1'
const RATE_PRESETS = [0.85, 1.05, 1.25, 1.5, 1.75] as const

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined
}

interface SpeechRecognitionResultListLike {
  readonly length: number
  readonly [index: number]: SpeechRecognitionResultLike | undefined
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number
  readonly results: SpeechRecognitionResultListLike
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string
  readonly message?: string
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

export interface BrowserVoiceOption {
  readonly voiceURI: string
  readonly name: string
  readonly lang: string
  readonly localService: boolean
}

export type DictationPhase = 'idle' | 'listening' | 'notice'

export interface DictationState {
  readonly phase: DictationPhase
  readonly sessionId?: string
  readonly interimText: string
  readonly noticeKey?: string
  readonly noticeDetail?: string
  readonly pendingText?: string
}

export type ReadPhase = 'idle' | 'loading' | 'playing' | 'paused' | 'notice'

export interface ReadAloudState {
  readonly phase: ReadPhase
  readonly sessionId?: string
  readonly messageId?: string
  readonly isSample?: boolean
  readonly chunkIndex: number
  readonly chunkCount: number
  readonly preview: string
  readonly noticeKey?: string
  readonly noticeDetail?: string
}

export interface VoiceStateSnapshot {
  readonly settings: VoiceSettings
  readonly voices: readonly BrowserVoiceOption[]
  readonly sttSupported: boolean
  readonly isDesktop: boolean
  readonly builtinVoiceActive: boolean
  readonly builtinVoiceActivating: boolean
  readonly canEnableBuiltinVoice: boolean
  readonly canOpenBuiltinVoiceSettings: boolean
  readonly desktopSetupNotice?: { readonly key: VoiceLocaleKey; readonly detail?: string }
  readonly ttsSupported: boolean
  readonly dictation: DictationState
  readonly readAloud: ReadAloudState
}

function isDesktopEnvironment(): boolean {
  return typeof window !== 'undefined' && window.location?.protocol === 'dsh-app:'
}

function getRecognitionConstructor(): SpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined
  const win = window as unknown as Record<string, unknown>
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : undefined
}

function isTtsAvailable(): boolean {
  return typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance === 'function'
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100))
}

function normalizeLang(value: unknown): VoiceRecognitionLang {
  if (value === 'zh-CN' || value === 'en-US' || value === 'ja-JP') return value
  return 'auto'
}

export function loadVoiceSettings(): VoiceSettings {
  if (typeof window === 'undefined') return DEFAULT_VOICE_SETTINGS
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return DEFAULT_VOICE_SETTINGS
    const parsed = JSON.parse(raw) as Partial<VoiceSettings> | null
    if (parsed === null || typeof parsed !== 'object') return DEFAULT_VOICE_SETTINGS
    return {
      recognitionLang: normalizeLang(parsed.recognitionLang),
      ttsVoiceUri: typeof parsed.ttsVoiceUri === 'string' ? parsed.ttsVoiceUri : '',
      ttsRate: clamp(Number(parsed.ttsRate), 0.7, 2.0, DEFAULT_VOICE_SETTINGS.ttsRate),
      ttsPitch: clamp(Number(parsed.ttsPitch), 0.7, 1.3, DEFAULT_VOICE_SETTINGS.ttsPitch),
      skipCodeBlocks: typeof parsed.skipCodeBlocks === 'boolean' ? parsed.skipCodeBlocks : true,
    }
  } catch {
    return DEFAULT_VOICE_SETTINGS
  }
}

function persistVoiceSettings(settings: VoiceSettings): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota or private-mode restriction errors.
  }
}

function listBrowserVoices(): BrowserVoiceOption[] {
  if (!isTtsAvailable()) return []
  try {
    return window.speechSynthesis.getVoices().map(voice => ({
      voiceURI: voice.voiceURI,
      name: voice.name,
      lang: voice.lang,
      localService: voice.localService,
    }))
  } catch {
    return []
  }
}

function selectSpeechVoice(
  configuredUri: string,
  sampleText: string,
): SpeechSynthesisVoice | undefined {
  if (!isTtsAvailable()) return undefined
  const rawVoices = window.speechSynthesis.getVoices()
  if (rawVoices.length === 0) return undefined
  if (configuredUri !== '') {
    const matched = rawVoices.find(voice => voice.voiceURI === configuredUri)
    if (matched !== undefined) return matched
  }
  const hasCjk = /[\u4e00-\u9fff]/u.test(sampleText)
  const preferredPrefix = hasCjk ? 'zh' : 'en'
  return rawVoices.find(voice => voice.lang.toLowerCase().startsWith(preferredPrefix))
    ?? rawVoices.find(voice => voice.default)
    ?? rawVoices[0]
}

export class VoiceController {
  private readonly listeners = new Set<() => void>()
  private snapshot: VoiceStateSnapshot
  private recognition: SpeechRecognitionLike | null = null
  private stopRequested = false
  private fetchAbort: AbortController | null = null
  private playGeneration = 0
  private startGuardTimer: ReturnType<typeof setTimeout> | null = null
  private speakDelayTimer: ReturnType<typeof setTimeout> | null = null
  private activeUtterance: SpeechSynthesisUtterance | null = null
  private readonly messageCache = new Map<string, VoiceMessagePayload>()
  private activeChunks: readonly string[] = []
  private chunkCursor = 0
  private disposeVoicesListener: (() => void) | undefined

  private disposed = false

  constructor(private readonly bridge?: DesktopVoiceBridge) {
    const isDesktop = bridge?.isDesktop?.() ?? isDesktopEnvironment()
    this.snapshot = {
      settings: loadVoiceSettings(),
      voices: listBrowserVoices(),
      isDesktop,
      builtinVoiceActive: false,
      builtinVoiceActivating: false,
      canEnableBuiltinVoice: false,
      canOpenBuiltinVoiceSettings: false,
      sttSupported: !isDesktop && getRecognitionConstructor() !== undefined,
      ttsSupported: isTtsAvailable(),
      dictation: { phase: 'idle', interimText: '' },
      readAloud: { phase: 'idle', chunkIndex: 0, chunkCount: 0, preview: '' },
    }
    this.bindVoicesChanged()
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): VoiceStateSnapshot => this.snapshot

  private update(patch: Partial<VoiceStateSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) listener()
  }

  private bindVoicesChanged(): void {
    if (!isTtsAvailable()) return
    const synth = window.speechSynthesis
    const refresh = (): void => {
      this.update({ voices: listBrowserVoices() })
    }
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refresh)
      this.disposeVoicesListener = () => {
        synth.removeEventListener('voiceschanged', refresh)
      }
    }
  }

  updateSettings(patch: Partial<VoiceSettings>): void {
    const next: VoiceSettings = {
      recognitionLang: patch.recognitionLang !== undefined ? normalizeLang(patch.recognitionLang) : this.snapshot.settings.recognitionLang,
      ttsVoiceUri: patch.ttsVoiceUri !== undefined ? patch.ttsVoiceUri : this.snapshot.settings.ttsVoiceUri,
      ttsRate: patch.ttsRate !== undefined ? clamp(patch.ttsRate, 0.7, 2.0, this.snapshot.settings.ttsRate) : this.snapshot.settings.ttsRate,
      ttsPitch: patch.ttsPitch !== undefined ? clamp(patch.ttsPitch, 0.7, 1.3, this.snapshot.settings.ttsPitch) : this.snapshot.settings.ttsPitch,
      skipCodeBlocks: patch.skipCodeBlocks !== undefined ? patch.skipCodeBlocks : this.snapshot.settings.skipCodeBlocks,
    }
    persistVoiceSettings(next)
    this.update({ settings: next })
  }

  setBuiltinVoiceActive(active: boolean): void {
    if (this.disposed || !this.snapshot.isDesktop || this.snapshot.builtinVoiceActive === active) return
    if (active) this.stopDictation()
    this.update({
      builtinVoiceActive: active,
      sttSupported: active,
      ...(active ? { builtinVoiceActivating: false, desktopSetupNotice: undefined } : {}),
    })
  }

  setCanEnableBuiltinVoice(available: boolean): void {
    if (!this.disposed) this.update({ canEnableBuiltinVoice: available })
  }

  setCanOpenBuiltinVoiceSettings(available: boolean): void {
    if (!this.disposed) this.update({ canOpenBuiltinVoiceSettings: available })
  }

  private showDesktopSetupNotice(key: VoiceLocaleKey, sessionId?: string, detail?: string): void {
    this.update({
      desktopSetupNotice: { key, detail },
      ...(sessionId === undefined ? {} : {
        dictation: { phase: 'notice', sessionId, interimText: '', noticeKey: key, noticeDetail: detail },
      }),
    })
  }

  async enableBuiltinVoice(sessionId?: string): Promise<void> {
    if (this.disposed || !this.snapshot.isDesktop || this.snapshot.builtinVoiceActive || this.snapshot.builtinVoiceActivating) return
    if (this.bridge?.enableBuiltinBundle === undefined || !this.snapshot.canEnableBuiltinVoice) {
      this.showDesktopSetupNotice('mic.desktopManualEnable', sessionId)
      return
    }
    this.update({ builtinVoiceActivating: true })
    this.showDesktopSetupNotice('mic.desktopEnabling', sessionId)
    try {
      const result = await this.bridge.enableBuiltinBundle()
      if (this.disposed || this.snapshot.builtinVoiceActive) return
      if (!result.ok) this.showDesktopSetupNotice('mic.desktopEnableFailed', sessionId, result.detail)
      else if (result.application === 'applied') this.showDesktopSetupNotice('mic.desktopEnabled', sessionId)
      else if (result.application === 'restart-required') this.showDesktopSetupNotice('mic.desktopRestartRequired', sessionId)
      else this.showDesktopSetupNotice('mic.desktopEnableFailed', sessionId, result.detail ?? result.application)
    } catch (error) {
      if (!this.disposed && !this.snapshot.builtinVoiceActive) {
        this.showDesktopSetupNotice('mic.desktopEnableFailed', sessionId, error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (!this.disposed) this.update({ builtinVoiceActivating: false })
    }
  }

  openBuiltinVoiceSettings(): void {
    this.bridge?.openBuiltinSettings?.()
  }

  dismissDesktopSetupNotice(): void {
    this.update({ desktopSetupNotice: undefined })
  }

  toggleDictation(sessionId: string, insertText: (text: string) => boolean): void {
    if (this.snapshot.isDesktop) {
      if (!this.snapshot.builtinVoiceActive) {
        this.update({ dictation: {
          phase: 'notice', sessionId, interimText: '',
          noticeKey: this.snapshot.desktopSetupNotice?.key ?? 'mic.desktopNeedsBuiltin',
          noticeDetail: this.snapshot.desktopSetupNotice?.detail,
        } })
      }
      return
    }
    if (this.snapshot.dictation.phase === 'listening' && this.snapshot.dictation.sessionId === sessionId) {
      this.stopDictation()
      return
    }
    this.stopDictation()
    const Ctor = getRecognitionConstructor()
    if (Ctor === undefined) {
      this.update({
        dictation: {
          phase: 'notice',
          sessionId,
          interimText: '',
          noticeKey: 'mic.unsupported',
        },
      })
      return
    }

    try {
      const rec = new Ctor()
      const langSetting = this.snapshot.settings.recognitionLang
      rec.lang = langSetting === 'auto'
        ? (typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'zh-CN')
        : langSetting
      rec.continuous = true
      rec.interimResults = true
      this.stopRequested = false
      this.recognition = rec

      rec.onresult = (event) => {
        if (this.recognition !== rec) return
        let interim = ''
        const finals: string[] = []
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i]
          const transcript = item?.[0]?.transcript ?? ''
          if (transcript === '') continue
          if (item?.isFinal) finals.push(transcript)
          else interim += transcript
        }
        if (finals.length > 0) {
          const joined = finals.join(' ').trim()
          if (joined !== '') {
            const accepted = insertText(joined)
            if (!accepted) {
              this.stopDictation()
              this.update({
                dictation: {
                  phase: 'notice',
                  sessionId,
                  interimText: '',
                  noticeKey: 'mic.conflict',
                  pendingText: joined,
                },
              })
              return
            }
          }
        }
        this.update({
          dictation: {
            phase: 'listening',
            sessionId,
            interimText: interim.trim(),
          },
        })
      }

      rec.onerror = (event) => {
        if (this.recognition !== rec) return
        this.recognition = null
        if (this.stopRequested || event.error === 'aborted') {
          this.update({ dictation: { phase: 'idle', interimText: '' } })
          return
        }
        const keyMap: Record<string, string> = {
          'not-allowed': 'mic.permissionDenied',
          'service-not-allowed': 'mic.permissionDenied',
          'no-speech': 'mic.noSpeech',
          'audio-capture': 'mic.audioCapture',
          network: 'mic.network',
        }
        const noticeKey = keyMap[event.error] ?? 'mic.error'
        this.update({
          dictation: {
            phase: 'notice',
            sessionId,
            interimText: '',
            noticeKey,
            noticeDetail: event.message || event.error,
          },
        })
      }

      rec.onend = () => {
        if (this.recognition !== rec) return
        this.recognition = null
        this.update({ dictation: { phase: 'idle', interimText: '' } })
      }

      this.update({
        dictation: {
          phase: 'listening',
          sessionId,
          interimText: '',
        },
      })
      rec.start()
    } catch (cause) {
      this.recognition = null
      this.update({
        dictation: {
          phase: 'notice',
          sessionId,
          interimText: '',
          noticeKey: 'mic.error',
          noticeDetail: cause instanceof Error ? cause.message : String(cause),
        },
      })
    }
  }

  stopDictation(): void {
    this.stopRequested = true
    const rec = this.recognition
    this.recognition = null
    if (rec !== null) {
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      try {
        rec.stop()
      } catch {
        try { rec.abort() } catch { /* ignore */ }
      }
    }
    if (this.snapshot.dictation.phase !== 'idle') {
      this.update({ dictation: { phase: 'idle', interimText: '' } })
    }
  }

  dismissDictationNotice(): void {
    if (this.snapshot.dictation.phase === 'notice') {
      this.update({ dictation: { phase: 'idle', interimText: '' } })
    }
  }

  async toggleReadAloud(sessionId: string, messageId: string): Promise<void> {
    const active = this.snapshot.readAloud
    if (!active.isSample && active.sessionId === sessionId && active.messageId === messageId
      && (active.phase === 'loading' || active.phase === 'playing' || active.phase === 'paused')) {
      this.stopReadAloud()
      return
    }
    if (isTtsAvailable() && window.speechSynthesis.paused) {
      try { window.speechSynthesis.resume() } catch { /* ignore */ }
    }
    this.stopReadAloud()
    const run = ++this.playGeneration
    const skipCodeBlocks = this.snapshot.settings.skipCodeBlocks ? '1' : '0'
    const cacheKey = `${sessionId}:${messageId}:${skipCodeBlocks}`
    const cached = this.messageCache.get(cacheKey)
    if (cached !== undefined) {
      this.beginPlayback(run, sessionId, messageId, cached)
      return
    }

    const controller = new AbortController()
    this.fetchAbort = controller

    this.update({
      readAloud: {
        phase: 'loading',
        sessionId,
        messageId,
        chunkIndex: 0,
        chunkCount: 0,
        preview: '',
      },
    })

    try {
      const url = `/api/superdsh-voice/message?sessionId=${encodeURIComponent(sessionId)}&messageId=${encodeURIComponent(messageId)}&skipCodeBlocks=${skipCodeBlocks}`
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' })
      if (run !== this.playGeneration) return
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({})) as { error?: string }
        this.update({
          readAloud: {
            phase: 'notice',
            sessionId,
            messageId,
            chunkIndex: 0,
            chunkCount: 0,
            preview: '',
            noticeKey: 'read.failed',
            noticeDetail: errBody.error ?? `HTTP ${res.status}`,
          },
        })
        return
      }
      const payload = await res.json() as VoiceMessagePayload
      if (run !== this.playGeneration) return
      this.messageCache.set(cacheKey, payload)
      this.beginPlayback(run, sessionId, messageId, payload)
    } catch (cause) {
      if (run !== this.playGeneration || controller.signal.aborted) return
      this.update({
        readAloud: {
          phase: 'notice',
          sessionId,
          messageId,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: 'read.failed',
          noticeDetail: cause instanceof Error ? cause.message : String(cause),
        },
      })
    } finally {
      if (this.fetchAbort === controller) this.fetchAbort = null
    }
  }

  private beginPlayback(
    run: number,
    sessionId: string,
    messageId: string,
    payload: VoiceMessagePayload,
  ): void {
    if (payload.chunks.length === 0) {
      this.update({
        readAloud: {
          phase: 'notice',
          sessionId,
          messageId,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: 'read.empty',
        },
      })
      return
    }
    if (!isTtsAvailable()) {
      this.update({
        readAloud: {
          phase: 'notice',
          sessionId,
          messageId,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: 'read.unsupported',
        },
      })
      return
    }
    this.startChunks(run, sessionId, messageId, false, payload.chunks)
  }

  toggleSample(sampleText: string): void {
    const active = this.snapshot.readAloud
    if (active.isSample && (active.phase === 'playing' || active.phase === 'paused')) {
      this.stopReadAloud()
      return
    }
    if (isTtsAvailable() && window.speechSynthesis.paused) {
      try { window.speechSynthesis.resume() } catch { /* ignore */ }
    }
    this.stopReadAloud()
    if (!isTtsAvailable()) {
      this.update({
        readAloud: {
          phase: 'notice',
          isSample: true,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: 'read.unsupported',
        },
      })
      return
    }
    const run = ++this.playGeneration
    this.startChunks(run, undefined, undefined, true, [sampleText])
  }

  private startChunks(
    run: number,
    sessionId: string | undefined,
    messageId: string | undefined,
    isSample: boolean,
    chunks: readonly string[],
  ): void {
    this.activeChunks = chunks
    this.chunkCursor = 0
    if (this.speakDelayTimer !== null) {
      clearTimeout(this.speakDelayTimer)
      this.speakDelayTimer = null
    }
    const needsReset = isTtsAvailable() && (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    if (needsReset) {
      try { window.speechSynthesis.cancel() } catch { /* ignore */ }
      this.update({
        readAloud: {
          phase: 'loading',
          sessionId,
          messageId,
          isSample,
          chunkIndex: 1,
          chunkCount: chunks.length,
          preview: chunks[0] ?? '',
        },
      })
      this.speakDelayTimer = setTimeout(() => {
        this.speakDelayTimer = null
        this.speakCurrentChunk(run, sessionId, messageId, isSample)
      }, 80)
      return
    }
    this.speakCurrentChunk(run, sessionId, messageId, isSample)
  }

  private speakCurrentChunk(
    run: number,
    sessionId: string | undefined,
    messageId: string | undefined,
    isSample: boolean,
  ): void {
    if (run !== this.playGeneration) return
    if (this.chunkCursor >= this.activeChunks.length) {
      this.activeChunks = []
      this.activeUtterance = null
      this.update({ readAloud: { phase: 'idle', chunkIndex: 0, chunkCount: 0, preview: '' } })
      return
    }
    const text = this.activeChunks[this.chunkCursor] ?? ''
    this.update({
      readAloud: {
        phase: 'playing',
        sessionId,
        messageId,
        isSample,
        chunkIndex: this.chunkCursor + 1,
        chunkCount: this.activeChunks.length,
        preview: text,
      },
    })

    if (window.speechSynthesis.paused) {
      try { window.speechSynthesis.resume() } catch { /* ignore */ }
    }

    const utterance = new window.SpeechSynthesisUtterance(text)
    this.activeUtterance = utterance
    utterance.rate = this.snapshot.settings.ttsRate
    utterance.pitch = this.snapshot.settings.ttsPitch
    const voice = selectSpeechVoice(this.snapshot.settings.ttsVoiceUri, text)
    if (voice !== undefined) {
      utterance.voice = voice
      utterance.lang = voice.lang
    } else {
      utterance.lang = /[\u4e00-\u9fff]/u.test(text) ? 'zh-CN' : 'en-US'
    }

    const spokenAt = Date.now()
    let started = false
    if (this.startGuardTimer !== null) {
      clearTimeout(this.startGuardTimer)
      this.startGuardTimer = null
    }
    this.startGuardTimer = setTimeout(() => {
      this.startGuardTimer = null
      if (run !== this.playGeneration || started || window.speechSynthesis.speaking) return
      const noVoices = window.speechSynthesis.getVoices().length === 0
      this.activeChunks = []
      this.activeUtterance = null
      this.update({
        readAloud: {
          phase: 'notice',
          sessionId,
          messageId,
          isSample,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: noVoices ? 'read.noVoices' : 'read.engineBlocked',
        },
      })
    }, 1800)

    utterance.onstart = () => {
      started = true
      if (this.startGuardTimer !== null) {
        clearTimeout(this.startGuardTimer)
        this.startGuardTimer = null
      }
    }

    utterance.onend = () => {
      if (this.startGuardTimer !== null) {
        clearTimeout(this.startGuardTimer)
        this.startGuardTimer = null
      }
      if (this.activeUtterance === utterance) this.activeUtterance = null
      if (run !== this.playGeneration) return
      if (!started && Date.now() - spokenAt < 80 && text.length >= 4) {
        const noVoices = window.speechSynthesis.getVoices().length === 0
        this.activeChunks = []
        this.update({
          readAloud: {
            phase: 'notice',
            sessionId,
            messageId,
            isSample,
            chunkIndex: 0,
            chunkCount: 0,
            preview: '',
            noticeKey: noVoices ? 'read.noVoices' : 'read.engineBlocked',
          },
        })
        return
      }
      this.chunkCursor += 1
      this.speakCurrentChunk(run, sessionId, messageId, isSample)
    }

    utterance.onerror = (event) => {
      if (this.startGuardTimer !== null) {
        clearTimeout(this.startGuardTimer)
        this.startGuardTimer = null
      }
      if (this.activeUtterance === utterance) this.activeUtterance = null
      if (run !== this.playGeneration) return
      const errCode = (event as { error?: string }).error ?? 'synthesis-failed'
      this.activeChunks = []
      const noVoices = window.speechSynthesis.getVoices().length === 0
      this.update({
        readAloud: {
          phase: 'notice',
          sessionId,
          messageId,
          isSample,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: noVoices ? 'read.noVoices' : 'read.failed',
          noticeDetail: noVoices ? undefined : errCode,
        },
      })
    }

    try {
      window.speechSynthesis.speak(utterance)
    } catch (cause) {
      if (this.startGuardTimer !== null) {
        clearTimeout(this.startGuardTimer)
        this.startGuardTimer = null
      }
      this.activeUtterance = null
      this.activeChunks = []
      this.update({
        readAloud: {
          phase: 'notice',
          sessionId,
          messageId,
          isSample,
          chunkIndex: 0,
          chunkCount: 0,
          preview: '',
          noticeKey: 'read.failed',
          noticeDetail: cause instanceof Error ? cause.message : String(cause),
        },
      })
    }
  }

  pauseOrResumeReadAloud(): void {
    if (!isTtsAvailable()) return
    const active = this.snapshot.readAloud
    if (active.phase === 'playing') {
      try { window.speechSynthesis.pause() } catch { /* ignore */ }
      this.update({ readAloud: { ...active, phase: 'paused' } })
    } else if (active.phase === 'paused') {
      try { window.speechSynthesis.resume() } catch { /* ignore */ }
      this.update({ readAloud: { ...active, phase: 'playing' } })
    }
  }

  cycleReadRate(): void {
    const currentRate = this.snapshot.settings.ttsRate
    const nextIndex = RATE_PRESETS.findIndex(rate => rate > currentRate + 0.01)
    const nextRate = nextIndex === -1 ? RATE_PRESETS[0] : (RATE_PRESETS[nextIndex] ?? RATE_PRESETS[0])
    this.updateSettings({ ttsRate: nextRate })
    const active = this.snapshot.readAloud
    if ((active.phase === 'playing' || active.phase === 'paused') && this.activeChunks.length > 0 && isTtsAvailable()) {
      const run = ++this.playGeneration
      if (this.speakDelayTimer !== null) {
        clearTimeout(this.speakDelayTimer)
        this.speakDelayTimer = null
      }
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        try { window.speechSynthesis.cancel() } catch { /* ignore */ }
        this.speakDelayTimer = setTimeout(() => {
          this.speakDelayTimer = null
          this.speakCurrentChunk(run, active.sessionId, active.messageId, Boolean(active.isSample))
        }, 80)
      } else {
        this.speakCurrentChunk(run, active.sessionId, active.messageId, Boolean(active.isSample))
      }
    }
  }

  stopReadAloud(): void {
    this.playGeneration += 1
    this.activeChunks = []
    this.chunkCursor = 0
    if (this.startGuardTimer !== null) {
      clearTimeout(this.startGuardTimer)
      this.startGuardTimer = null
    }
    if (this.speakDelayTimer !== null) {
      clearTimeout(this.speakDelayTimer)
      this.speakDelayTimer = null
    }
    if (this.activeUtterance !== null) {
      this.activeUtterance.onstart = null
      this.activeUtterance.onend = null
      this.activeUtterance.onerror = null
      this.activeUtterance = null
    }
    if (this.fetchAbort !== null) {
      this.fetchAbort.abort()
      this.fetchAbort = null
    }
    if (isTtsAvailable() && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      try { window.speechSynthesis.cancel() } catch { /* ignore */ }
    }
    if (this.snapshot.readAloud.phase !== 'idle') {
      this.update({ readAloud: { phase: 'idle', chunkIndex: 0, chunkCount: 0, preview: '' } })
    }
  }

  dismissReadNotice(): void {
    if (this.snapshot.readAloud.phase === 'notice') {
      this.update({ readAloud: { phase: 'idle', chunkIndex: 0, chunkCount: 0, preview: '' } })
    }
  }

  dispose(): void {
    this.disposed = true
    this.stopDictation()
    this.stopReadAloud()
    this.messageCache.clear()
    this.disposeVoicesListener?.()
    this.disposeVoicesListener = undefined
    this.listeners.clear()
  }
}
