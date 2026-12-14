/** Isolated bridge for the post-upgrade What's New & Star prompt dialog. */
import { contextBridge, ipcRenderer } from 'electron'
import { WHATS_NEW_IPC, type WhatsNewApi, type WhatsNewView } from './whats-new-contract.ts'

const api: WhatsNewApi = {
  status: () => ipcRenderer.invoke(WHATS_NEW_IPC.status) as Promise<WhatsNewView | null>,
  dismiss: revision => ipcRenderer.invoke(WHATS_NEW_IPC.dismiss, revision) as Promise<void>,
  openRepository: revision => ipcRenderer.invoke(WHATS_NEW_IPC.openRepo, revision) as Promise<void>,
  subscribe: (listener) => {
    const receive = (_event: Electron.IpcRendererEvent, view: WhatsNewView | null): void => { listener(view) }
    ipcRenderer.on(WHATS_NEW_IPC.changed, receive)
    return () => { ipcRenderer.removeListener(WHATS_NEW_IPC.changed, receive) }
  },
}

if (location.href === 'dsh-app://shell/whats-new.html') contextBridge.exposeInMainWorld('dshWhatsNew', api)
