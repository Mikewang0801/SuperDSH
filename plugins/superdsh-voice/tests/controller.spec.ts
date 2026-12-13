/// <reference lib="dom" />
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceController, type BuiltinBundleEnableResult } from '../src/client/controller.ts'

function stubWindow(protocol: string) {
  const start = vi.fn()
  const stop = vi.fn()
  const recognition = vi.fn(function () { return { start, stop } })
  vi.stubGlobal('window', { location: { protocol }, webkitSpeechRecognition: recognition })
  return { recognition, start, stop }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('voice controller', () => {
  it('uses the setup notice rather than browser speech recognition on desktop', async () => {
    const { recognition } = stubWindow('dsh-app:')
    const controller = new VoiceController()
    controller.toggleDictation('chat', vi.fn())
    expect(controller.getSnapshot()).toMatchObject({ isDesktop: true, sttSupported: false,
      dictation: { phase: 'notice', sessionId: 'chat', noticeKey: 'mic.desktopNeedsBuiltin' } })
    await controller.enableBuiltinVoice('chat')
    expect(controller.getSnapshot().desktopSetupNotice?.key).toBe('mic.desktopManualEnable')
    expect(recognition).not.toHaveBeenCalled()
  })

  it.each([
    [{ ok: true, application: 'applied' }, 'mic.desktopEnabled'],
    [{ ok: true, application: 'restart-required' }, 'mic.desktopRestartRequired'],
    [{ ok: true, application: 'failed' }, 'mic.desktopEnableFailed'],
    [{ ok: true, application: 'overridden' }, 'mic.desktopEnableFailed'],
    [{ ok: false, detail: 'unavailable' }, 'mic.desktopEnableFailed'],
  ] as const)('reports the activation result %j', async (result, key) => {
    stubWindow('dsh-app:')
    const controller = new VoiceController({ enableBuiltinBundle: async () => result })
    controller.setCanEnableBuiltinVoice(true)
    await controller.enableBuiltinVoice('chat')
    expect(controller.getSnapshot()).toMatchObject({ builtinVoiceActivating: false,
      desktopSetupNotice: { key }, dictation: { noticeKey: key } })
  })

  it('reports an activation rejection and allows retry', async () => {
    stubWindow('dsh-app:')
    const controller = new VoiceController({ enableBuiltinBundle: async () => { throw new Error('test failure') } })
    controller.setCanEnableBuiltinVoice(true)
    await controller.enableBuiltinVoice()
    expect(controller.getSnapshot()).toMatchObject({ builtinVoiceActivating: false,
      desktopSetupNotice: { key: 'mic.desktopEnableFailed', detail: 'test failure' } })
  })

  it('deduplicates activation and follows the built-in service lifecycle', async () => {
    const { recognition } = stubWindow('dsh-app:')
    const { promise, resolve } = Promise.withResolvers<BuiltinBundleEnableResult>()
    const enable = vi.fn(() => promise)
    const controller = new VoiceController({ enableBuiltinBundle: enable })
    controller.setCanEnableBuiltinVoice(true)
    const enabling = controller.enableBuiltinVoice('chat')
    await controller.enableBuiltinVoice('chat')
    expect(enable).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().builtinVoiceActivating).toBe(true)
    controller.setBuiltinVoiceActive(true)
    resolve({ ok: true, application: 'applied' })
    await enabling
    controller.toggleDictation('chat', vi.fn())
    expect(controller.getSnapshot()).toMatchObject({ builtinVoiceActive: true, builtinVoiceActivating: false,
      sttSupported: true, dictation: { phase: 'idle' } })
    expect(controller.getSnapshot().desktopSetupNotice).toBeUndefined()
    controller.setBuiltinVoiceActive(false)
    expect(controller.getSnapshot()).toMatchObject({ builtinVoiceActive: false, sttSupported: false })
    expect(recognition).not.toHaveBeenCalled()
  })

  it('still starts and stops native browser dictation outside desktop', () => {
    const { recognition, start, stop } = stubWindow('http:')
    const controller = new VoiceController()
    expect(controller.getSnapshot().sttSupported).toBe(true)
    controller.toggleDictation('chat', vi.fn())
    expect(recognition).toHaveBeenCalledTimes(1)
    expect(start).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().dictation.phase).toBe('listening')
    controller.toggleDictation('chat', vi.fn())
    expect(stop).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().dictation.phase).toBe('idle')
  })
})
