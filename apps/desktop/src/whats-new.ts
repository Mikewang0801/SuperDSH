/** Post-upgrade "What's New + GitHub Star" modal and seen-version persistence. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type { DesktopLocale } from './locale.ts'
import type { DesktopUpdateOverlay, DesktopUpdateOverlays } from './update-overlay.ts'
import {
  SUPERDSH_REPOSITORY_URL,
  WHATS_NEW_IPC,
  type WhatsNewApi,
  type WhatsNewDocument,
  type WhatsNewItem,
  type WhatsNewLocalizedContent,
  type WhatsNewView,
} from './whats-new-contract.ts'

export {
  SUPERDSH_REPOSITORY_URL,
  WHATS_NEW_IPC,
  type WhatsNewApi,
  type WhatsNewDocument,
  type WhatsNewItem,
  type WhatsNewLocalizedContent,
  type WhatsNewView,
}

interface WhatsNewStateFile {
  readonly lastSeenVersion?: string
}

const page = 'dsh-app://shell/whats-new.html'

export async function readWhatsNewDocument(filePath: string): Promise<WhatsNewDocument | undefined> {
  try {
    const raw = JSON.parse(await readFile(filePath, 'utf8')) as Partial<WhatsNewDocument>
    if (typeof raw.version !== 'string' || raw.version.trim() === '' || !raw.zh || !raw.en) return undefined
    return {
      version: raw.version.trim(),
      repositoryUrl: typeof raw.repositoryUrl === 'string' && raw.repositoryUrl.startsWith('https://')
        ? raw.repositoryUrl
        : SUPERDSH_REPOSITORY_URL,
      zh: raw.zh,
      en: raw.en,
    }
  } catch {
    return undefined
  }
}

export async function readLastSeenWhatsNewVersion(statePath: string): Promise<string | undefined> {
  try {
    const raw = JSON.parse(await readFile(statePath, 'utf8')) as WhatsNewStateFile
    return typeof raw.lastSeenVersion === 'string' && raw.lastSeenVersion.trim() !== ''
      ? raw.lastSeenVersion.trim()
      : undefined
  } catch {
    return undefined
  }
}

export async function markWhatsNewVersionSeen(statePath: string, version: string): Promise<void> {
  await mkdir(dirname(statePath), { recursive: true })
  await writeFile(statePath, `${JSON.stringify({ lastSeenVersion: version }, null, 2)}\n`, 'utf8')
}

export function shouldShowWhatsNewForVersion(currentVersion: string, lastSeenVersion: string | undefined): boolean {
  const normalized = currentVersion.trim()
  if (normalized === '') return false
  return lastSeenVersion !== normalized
}

export interface DesktopWhatsNewOptions {
  readonly preload: string
  readonly locale: DesktopLocale | (() => DesktopLocale)
  readonly overlays: Pick<DesktopUpdateOverlays, 'create'>
  readonly openExternal: (url: string) => Promise<void> | void
  readonly documentPath: string
  readonly statePath: string
}

export class DesktopWhatsNewDialog {
  private disposed = false
  private revision = 0
  private view: DesktopUpdateOverlay | undefined
  private parent: BrowserWindow | undefined
  private closing: ReturnType<typeof setTimeout> | undefined
  private checkedAutomatic = false
  private active: {
    readonly view: WhatsNewView
    readonly finish: () => void
  } | undefined

  constructor(private readonly options: DesktopWhatsNewOptions) {
    ipcMain.handle(WHATS_NEW_IPC.status, (event) => {
      this.owned(event)
      return this.active?.view ?? null
    })
    ipcMain.handle(WHATS_NEW_IPC.dismiss, async (event, revision: unknown) => {
      this.owned(event)
      const active = this.active
      if (active === undefined || revision !== active.view.revision) {
        throw new Error('desktop whats-new: stale dismiss response')
      }
      await markWhatsNewVersionSeen(this.options.statePath, active.view.version).catch(() => undefined)
      active.finish()
    })
    ipcMain.handle(WHATS_NEW_IPC.openRepo, async (event, revision: unknown) => {
      this.owned(event)
      const active = this.active
      if (active === undefined || revision !== active.view.revision) {
        throw new Error('desktop whats-new: stale repository click')
      }
      await this.options.openExternal(active.view.repositoryUrl)
    })
  }

  get isOpen(): boolean {
    return this.active !== undefined
  }

  private isDisposed(): boolean {
    return this.disposed
  }

  async showIfUnseen(parent: BrowserWindow, blocked = false): Promise<boolean> {
    if (this.isDisposed() || this.checkedAutomatic || blocked || parent.isDestroyed()) return false
    this.checkedAutomatic = true
    const doc = await readWhatsNewDocument(this.options.documentPath)
    if (doc === undefined || this.isDisposed() || parent.isDestroyed()) return false
    const seen = await readLastSeenWhatsNewVersion(this.options.statePath)
    if (this.isDisposed() || parent.isDestroyed() || !shouldShowWhatsNewForVersion(doc.version, seen)) return false
    await this.show(parent, doc)
    return true
  }

  async openManually(parent: BrowserWindow): Promise<boolean> {
    if (this.disposed || parent.isDestroyed()) return false
    const doc = await readWhatsNewDocument(this.options.documentPath)
    if (doc === undefined) return false
    await this.show(parent, doc)
    return true
  }

  private show(parent: BrowserWindow, doc: WhatsNewDocument): Promise<void> {
    if (this.disposed || parent.isDestroyed()) return Promise.resolve()
    const locale = typeof this.options.locale === 'function' ? this.options.locale() : this.options.locale
    const content = locale.id === 'zh-CN' ? doc.zh : doc.en
    if (this.parent !== parent) this.close()
    this.active?.finish()
    clearTimeout(this.closing)
    this.closing = undefined

    const existing = this.view
    const surface = existing ?? this.options.overlays.create(parent, this.options.preload)
    this.view = surface
    this.parent = parent

    const view: WhatsNewView = {
      revision: ++this.revision,
      locale: locale.id,
      version: doc.version,
      repositoryUrl: doc.repositoryUrl,
      ...content,
    }

    return new Promise<void>((resolve) => {
      let settled = false
      const finish = (): void => {
        if (settled) return
        settled = true
        if (this.active?.view === view) this.active = undefined
        if (!surface.webContents.isDestroyed()) {
          surface.webContents.send(WHATS_NEW_IPC.changed, null)
          this.closing = setTimeout(() => { this.close() }, 150)
        } else {
          this.close()
        }
        resolve()
      }
      this.active = { view, finish }
      if (existing !== undefined && !surface.webContents.isDestroyed()) {
        surface.webContents.send(WHATS_NEW_IPC.changed, view)
        return
      }
      const failed = (): void => {
        if (this.view === surface) {
          finish()
          this.close()
        }
      }
      surface.webContents.once('destroyed', failed)
      surface.webContents.once('render-process-gone', failed)
      surface.webContents.once('preload-error', failed)
      surface.webContents.on('will-navigate', (event, url) => { if (url !== page) event.preventDefault() })
      surface.webContents.on('will-redirect', (event) => { event.preventDefault() })
      surface.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      void surface.loadURL(page).catch(failed)
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active?.finish()
    this.close()
    ipcMain.removeHandler(WHATS_NEW_IPC.status)
    ipcMain.removeHandler(WHATS_NEW_IPC.dismiss)
    ipcMain.removeHandler(WHATS_NEW_IPC.openRepo)
  }

  private close(): void {
    clearTimeout(this.closing)
    this.closing = undefined
    const surface = this.view
    this.view = undefined
    this.parent = undefined
    surface?.destroy()
  }

  private owned(event: IpcMainInvokeEvent): void {
    const surface = this.view
    if (
      surface === undefined
      || event.sender !== surface.webContents
      || event.senderFrame !== surface.webContents.mainFrame
      || event.senderFrame.url !== page
    ) {
      throw new Error('desktop whats-new: rejected unowned dialog renderer')
    }
  }
}
