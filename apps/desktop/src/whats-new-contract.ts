/** Shared IPC channel constants and view contracts for the isolated What's New dialog. */

export const WHATS_NEW_IPC = {
  status: 'dsh-whats-new:status',
  changed: 'dsh-whats-new:changed',
  dismiss: 'dsh-whats-new:dismiss',
  openRepo: 'dsh-whats-new:open-repo',
} as const

export const SUPERDSH_REPOSITORY_URL = 'https://github.com/Mikewang0801/SuperDSH'

export interface WhatsNewItem {
  readonly badge: string
  readonly title: string
  readonly description: string
}

export interface WhatsNewLocalizedContent {
  readonly headline: string
  readonly starLabel: string
  readonly dismissLabel: string
  readonly closeLabel: string
  readonly items: readonly WhatsNewItem[]
}

export interface WhatsNewDocument {
  readonly version: string
  readonly repositoryUrl: string
  readonly zh: WhatsNewLocalizedContent
  readonly en: WhatsNewLocalizedContent
}

export interface WhatsNewView extends WhatsNewLocalizedContent {
  readonly revision: number
  readonly locale: string
  readonly version: string
  readonly repositoryUrl: string
}

export interface WhatsNewApi {
  status(): Promise<WhatsNewView | null>
  dismiss(revision: number): Promise<void>
  openRepository(revision: number): Promise<void>
  subscribe(listener: (view: WhatsNewView | null) => void): () => void
}
