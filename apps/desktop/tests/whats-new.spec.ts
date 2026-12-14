import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveDesktopLocale } from '../src/locale.ts'
import { DesktopUpdateOverlays } from '../src/update-overlay.ts'
import {
  DesktopWhatsNewDialog,
  markWhatsNewVersionSeen,
  readLastSeenWhatsNewVersion,
  readWhatsNewDocument,
  shouldShowWhatsNewForVersion,
  SUPERDSH_REPOSITORY_URL,
  WHATS_NEW_IPC,
} from '../src/whats-new.ts'

const fixture = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const views: FakeView[] = []
  class FakeParent extends EventEmitter {
    destroyed = false
    readonly focus = vi.fn()
    readonly isFocused = vi.fn(() => true)
    readonly contentView = { addChildView: vi.fn(), removeChildView: vi.fn() }
    readonly webContents = Object.assign(new EventEmitter(), { focus: vi.fn() })
    getContentBounds() { return { x: 0, y: 0, width: 960, height: 700 } }
    isDestroyed() { return this.destroyed }
  }
  class FakeView {
    destroyed = false
    readonly webContents = Object.assign(new EventEmitter(), {
      send: vi.fn(),
      focus: vi.fn(),
      mainFrame: { url: 'dsh-app://shell/whats-new.html' },
      setWindowOpenHandler: vi.fn(),
      isDestroyed: () => this.destroyed,
      loadURL: vi.fn(async () => { this.webContents.emit('did-finish-load') }),
      close: vi.fn(() => { this.destroyed = true; this.webContents.emit('destroyed') }),
    })
    readonly setBackgroundColor = vi.fn()
    readonly setBounds = vi.fn()
    constructor(readonly options: unknown) { views.push(this) }
  }
  return { handlers, views, FakeParent, FakeView }
})

vi.mock('electron', () => ({
  WebContentsView: fixture.FakeView,
  ipcMain: {
    handle: (name: string, fn: (...args: unknown[]) => unknown) => fixture.handlers.set(name, fn),
    removeHandler: (name: string) => fixture.handlers.delete(name),
  },
}))

const tempRoots: string[] = []
let dialog: DesktopWhatsNewDialog | undefined

afterEach(async () => {
  dialog?.dispose()
  dialog = undefined
  fixture.views.length = 0
  fixture.handlers.clear()
  vi.restoreAllMocks()
  while (tempRoots.length > 0) {
    const dir = tempRoots.pop()!
    await rm(dir, { recursive: true, force: true })
  }
})

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'superdsh-whats-new-'))
  tempRoots.push(dir)
  return dir
}

describe('DesktopWhatsNewDialog & store', () => {
  it('detects unseen release versions cleanly and persists seen state', async () => {
    expect(shouldShowWhatsNewForVersion('2026.12.14.0', undefined)).toBe(true)
    expect(shouldShowWhatsNewForVersion('2026.12.14.0', '2026.12.13.2')).toBe(true)
    expect(shouldShowWhatsNewForVersion('2026.12.14.0', '2026.12.14.0')).toBe(false)
    expect(shouldShowWhatsNewForVersion('', undefined)).toBe(false)

    const dir = await createTempDir()
    const statePath = join(dir, 'nested', 'state.json')
    expect(await readLastSeenWhatsNewVersion(statePath)).toBeUndefined()
    await markWhatsNewVersionSeen(statePath, '2026.12.14.0')
    expect(await readLastSeenWhatsNewVersion(statePath)).toBe('2026.12.14.0')
    expect(JSON.parse(await readFile(statePath, 'utf8'))).toEqual({ lastSeenVersion: '2026.12.14.0' })
  })

  it('shows once per unseen version, validates IPC sender ownership, opens GitHub Star URL, and persists dismiss', async () => {
    const dir = await createTempDir()
    const docPath = join(dir, 'whats-new.json')
    const statePath = join(dir, 'superdsh-whats-new.json')
    await writeFile(docPath, JSON.stringify({
      version: '2026.12.14.0',
      repositoryUrl: SUPERDSH_REPOSITORY_URL,
      zh: {
        headline: '更新说明',
        starLabel: '去 GitHub 点亮 Star',
        dismissLabel: '知道了',
        closeLabel: '关闭',
        items: [{ badge: '!!', title: '改进项', description: '详细说明' }],
      },
      en: {
        headline: 'Release Notes',
        starLabel: 'Star on GitHub',
        dismissLabel: 'Got it',
        closeLabel: 'Close',
        items: [{ badge: '!!', title: 'Improvement', description: 'Details' }],
      },
    }), 'utf8')

    const parsed = await readWhatsNewDocument(docPath)
    expect(parsed?.version).toBe('2026.12.14.0')

    const openExternal = vi.fn(async () => {})
    const parent = new fixture.FakeParent()
    const owner = parent as unknown as BrowserWindow
    dialog = new DesktopWhatsNewDialog({
      preload: 'preload-whats-new.cjs',
      locale: () => resolveDesktopLocale('zh-CN'),
      overlays: new DesktopUpdateOverlays(),
      openExternal,
      documentPath: docPath,
      statePath,
    })

    const shownPromise = dialog.showIfUnseen(owner, false)
    await vi.waitFor(() => { expect(fixture.views).toHaveLength(1) })
    expect(dialog.isOpen).toBe(true)

    const view = fixture.views[0]!
    const ownerEvent = { sender: view.webContents, senderFrame: view.webContents.mainFrame }
    const foreignEvent = { sender: parent.webContents, senderFrame: view.webContents.mainFrame }

    const statusHandler = fixture.handlers.get(WHATS_NEW_IPC.status)!
    expect(() => statusHandler(foreignEvent)).toThrow(/unowned/u)

    const payload = statusHandler(ownerEvent) as { revision: number; starLabel: string; version: string }
    expect(payload.starLabel).toBe('去 GitHub 点亮 Star')
    expect(payload.version).toBe('2026.12.14.0')

    // Stale revision or foreign sender cannot open repository URL or dismiss.
    const openRepoHandler = fixture.handlers.get(WHATS_NEW_IPC.openRepo)!
    await expect(openRepoHandler(foreignEvent, payload.revision)).rejects.toThrow(/unowned/u)
    await expect(openRepoHandler(ownerEvent, payload.revision + 1)).rejects.toThrow(/stale/u)

    await openRepoHandler(ownerEvent, payload.revision)
    expect(openExternal).toHaveBeenCalledExactlyOnceWith(SUPERDSH_REPOSITORY_URL)
    expect(dialog.isOpen).toBe(true)

    const dismissHandler = fixture.handlers.get(WHATS_NEW_IPC.dismiss)!
    await dismissHandler(ownerEvent, payload.revision)
    expect(await shownPromise).toBe(true)
    expect(dialog.isOpen).toBe(false)
    expect(await readLastSeenWhatsNewVersion(statePath)).toBe('2026.12.14.0')

    // Reopening manually always works even after seen.
    const manualPromise = dialog.openManually(owner)
    await vi.waitFor(() => { expect(dialog?.isOpen).toBe(true) })
    const nextView = fixture.views.at(-1)!
    const nextEvent = { sender: nextView.webContents, senderFrame: nextView.webContents.mainFrame }
    const nextStatus = statusHandler(nextEvent) as { revision: number }
    await dismissHandler(nextEvent, nextStatus.revision)
    expect(await manualPromise).toBe(true)
  })
})
