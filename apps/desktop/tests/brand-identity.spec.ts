/**
 * Brand identity of the shipped SuperDSH desktop application.
 *
 * The installer, window icons, welcome artwork and web shell icons are SuperDSH artwork,
 * preventing accidental reversions to upstream artwork or product names during future merges.
 */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveDesktopLocale } from '../src/locale.ts'
import { FRAME_HEIGHT, FRAME_WIDTH, STORY_COLUMNS, STORY_FRAMES } from '../scripts/render-installer-animation.ts'

const desktop = join(import.meta.dirname, '..')
const root = join(desktop, '..', '..')

/** Reviewed SuperDSH brand artwork, pinned by SHA-256. Replace a hash only with a reviewed redesign. */
const BRAND_ARTWORK: Readonly<Record<string, string>> = {
  'apps/desktop/resources/icon.svg': '7eae6a8af8bc3a831f5c93617b824bc5aa3dbc069bf08cde10625e4c99910675',
  'apps/desktop/resources/icon.png': 'd8c417dbddd74024315b5a925df1f0b0e316bf6622c1cf335e08bff4cffb88bd',
  'apps/desktop/resources/icon-windows.png': 'd8c417dbddd74024315b5a925df1f0b0e316bf6622c1cf335e08bff4cffb88bd',
  'apps/desktop/resources/icon-windows.ico': 'e21c0bc8161e30f018640042dff315f1f3c957d95793c6fdfc170ad828b0af8b',
  'apps/desktop/resources/icon-macos.png': 'd8c417dbddd74024315b5a925df1f0b0e316bf6622c1cf335e08bff4cffb88bd',
  'apps/desktop/resources/tray-windows.ico': '5d36a793452a6a3e9609cd7aa95ccdd5ab6a6c91bceb509f7ab0642c9660f70a',
  'apps/desktop/resources/tray-linux.png': 'd56dc1c6afd03b85ff03d2a0ce9799ecc81e565dc25db62652e554cb6f7fc579',
  'apps/desktop/installer/assets/brand.png': 'f5db3d180284040f645076fdcaa206adde78b0d7085a784bf96cbf5316503319',
  'apps/desktop/installer/assets/brand-dark.png': '98c35b41101ab6b2442a5dc96fbba6ebe46e077b3c090355e881fd01e49cd80f',
  'apps/desktop/installer/assets/brand-2x.png': '9c970f5672bfb8f6d7a6c5e7e87c3a0b6c31779c2d573098419b890b7bdd7125',
  'apps/desktop/installer/assets/brand-dark-2x.png': '2931e5ebabb791b32b5cd5aef0698da05f6e6e993f92d8b64fc78435cb3b354c',
  'apps/desktop/installer/assets/uninstaller-sidebar.png': '240c075d162785c9e267f5317a9a02bd63308adf2f9c986e032e0bd28b9fe78b',
  'apps/desktop/renderer/assets/welcome-brand.svg': 'd0a8c5d9abc0a4278dd220f64e3dcc47fef203c330b8db3ac57aa76c3ae49726',
  'apps/web/public/apple-touch-icon.png': '48da1ecb7b761fe74555377a24fdefedef0b54f6b980500cc604a6253fc300d4',
  'apps/web/public/favicon.svg': 'dd59d000212add87056bda57247fed6847f57863aa008e695fd657eff6c5a2bd',
  'apps/web/public/favicon-dark.svg': 'f989371c9296cc329e74b5984ece3f247a637b18d5af2397a17855da5277bd86',
  'apps/web/public/icon-192.png': '9449db15ff78ea13f133b2c947c878dccb73586381f76345a95f31d2c2b429ef',
  'apps/web/public/icon-512.png': '8c024021af51165c10fc4612d1238508fb406b483f4abfd63a3e6768434d4c9a',
  'apps/web/public/icon-maskable-512.png': '908bfb2fdc4957175ee6e2b4fa9553b37df319ebc8871a91ce79dcb8666e39ac',
  'apps/web/public/manifest.webmanifest': 'a1bf4d06aaabddfe52bc6949e839e2af80e614b47aa76e41a7eaf85809ebca7e',
}

/** Installer and desktop strings that name the product, and the languages that must say so. */
const PRODUCT_STRING_KEYS = [
  'hideApplication',
  'quitApplication',
  'openApplication',
  'quitTitle',
  'welcomeTitle',
  'welcomeBrand',
  'updateTitle',
] as const

/** Read a repository file as text. */
function text(relative: string): string {
  return readFileSync(join(root, relative), 'utf8')
}

/** Read one PNG's IHDR dimensions. */
function pngSize(relative: string): { width: number; height: number } {
  const bytes = readFileSync(join(root, relative))
  expect(bytes.subarray(1, 4).toString('latin1'), `${relative} is a PNG`).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

describe('brand artwork', () => {
  it('ships the reviewed SuperDSH artwork instead of upstream artwork', () => {
    for (const [relative, want] of Object.entries({ ...BRAND_ARTWORK })) {
      const bytes = readFileSync(join(root, relative))
      const actual = createHash('sha256').update(bytes).digest('hex')
      expect(actual, relative).toBe(want)
    }
  })

  it('ships the installer story strip at the generated grid', () => {
    expect(STORY_FRAMES % 2).toBe(0)
    const rows = Math.ceil(STORY_FRAMES / STORY_COLUMNS)
    expect(pngSize('apps/desktop/installer/assets/tile-story.png')).toEqual({
      width: STORY_COLUMNS * FRAME_WIDTH,
      height: rows * FRAME_HEIGHT,
    })
  })

  it('ships installer wordmarks at the reviewed size', () => {
    expect(pngSize('apps/desktop/installer/assets/brand.png')).toEqual({ width: 600, height: 196 })
    expect(pngSize('apps/desktop/installer/assets/brand-dark.png')).toEqual({ width: 600, height: 196 })
    expect(pngSize('apps/desktop/installer/assets/brand-2x.png')).toEqual({ width: 1200, height: 392 })
    expect(pngSize('apps/desktop/installer/assets/brand-dark-2x.png')).toEqual({ width: 1200, height: 392 })
  })

  it('marks the welcome wordmark with the DSHU release pill', () => {
    expect(text('apps/desktop/renderer/assets/welcome-brand.svg')).toContain('uncensored-pill')
  })

  it('draws the in-app wordmark with the UNCENSORED pill', () => {
    const wordmark = text('packages/client/ui-primitives/src/client/BrandWordmark.tsx')
    expect(wordmark).toContain('UNCENSORED_PATH')
    expect(wordmark).toMatch(/d=\{UNCENSORED_PATH\}/u)
  })
})

describe('product naming', () => {
  it('names SuperDSH, not DSHU, in the shipped installer locales', () => {
    const locales = statSync(join(root, 'apps/desktop/installer/locales')).isDirectory()
    expect(locales).toBe(true)
    for (const name of ['en_US', 'zh_CN']) {
      const copy = text(`apps/desktop/installer/locales/${name}.json`)
      expect(copy, name).toContain('SuperDSH')
      expect(copy.match(/DeepSeek Harness Uncensored/gu) ?? [], name).toEqual([])
    }
  })

  it('names SuperDSH in the desktop menu, welcome and update copy', () => {
    for (const lang of ['en', 'zh-CN'] as const) {
      const { messages } = resolveDesktopLocale(lang)
      for (const key of PRODUCT_STRING_KEYS) {
        expect(messages[key], `${lang}:${key}`).toContain('SuperDSH')
      }
    }
  })

  it('titles the web shell and its installable manifest as SuperDSH', () => {
    expect(text('apps/web/index.html')).toContain('<title>SuperDSH</title>')
    expect(text('apps/web/index.html')).toContain('content="SuperDSH"')
    const manifest = JSON.parse(text('apps/web/public/manifest.webmanifest')) as { name?: string; short_name?: string }
    expect(manifest.name).toBe('SuperDSH')
    expect(manifest.short_name).toBe('SuperDSH')
  })

  it('keeps the artwork generator that recreates the web shell icons', () => {
    expect(statSync(join(root, 'apps/desktop/scripts/render-uncensored-artwork.ts')).size).toBeGreaterThan(0)
  })
})
