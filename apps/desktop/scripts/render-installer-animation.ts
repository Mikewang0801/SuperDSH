/**
 * Frame generator for SuperDSH's installer and welcome brand tile.
 *
 * Keeps the 12x6 sprite sheet contract (72 frames of 208x208 px) used by the native
 * Windows installer and first-run WelcomeNotice, smoothly illuminating SuperDSH's
 * geometric blue-indigo-cyan emblem from a soft outline into the finished icon.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'

/** Source pixels per frame; the native pages draw one frame into the 104 logical pixel tile. */
export const TILE_FRAME = 208
/** Frames of the story strip; the last frame is the finished logo. */
export const STORY_FRAMES = 72
export const STORY_COLUMNS = 12

/** Installation progress in percent paired with the story frame shown there. */
export const STORY_BREAKPOINTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [2, 12],
  [94, 64],
  [100, 71],
]

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value))
}

function smooth(value: number): number {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

function superdshFrameSvg(iconSource: string, frame: number): string {
  const glyph = /<g id="tray-glyph">([\s\S]*?)<\/g><\/g>/u.exec(iconSource)?.[1] ?? ''
  const fillProgress = smooth(frame / (STORY_FRAMES - 8))
  const glowProgress = frame >= STORY_FRAMES - 12 ? Math.sin(clamp((frame - (STORY_FRAMES - 12)) / 12) * Math.PI) : 0
  const glyphScale = 0.92 + 0.08 * fillProgress
  const offset = 512 * (1 - glyphScale)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
  <linearGradient id="brand" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#2563EB"/>
    <stop offset="0.54" stop-color="#4F46E5"/>
    <stop offset="1" stop-color="#06B6D4"/>
  </linearGradient>
</defs>
<rect x="64" y="64" width="896" height="896" rx="256" fill="#151517" fill-opacity="${(0.18 + 0.2 * fillProgress).toFixed(3)}"/>
<rect x="64" y="64" width="896" height="896" rx="256" fill="url(#brand)" fill-opacity="${fillProgress.toFixed(3)}"/>
<rect x="80" y="80" width="864" height="864" rx="240" fill="none" stroke="white" stroke-opacity="${(0.16 + 0.06 * fillProgress + 0.14 * glowProgress).toFixed(3)}" stroke-width="16"/>
<g opacity="${(0.45 + 0.55 * fillProgress).toFixed(3)}" transform="translate(${offset.toFixed(2)} ${offset.toFixed(2)}) scale(${glyphScale.toFixed(4)})">${glyph}</g></g>
</svg>`
}

/**
 * Render the 72-frame SuperDSH story strip for the installer progress page and WelcomeNotice emblem.
 * @param icon - Repository-owned SuperDSH SVG icon.
 * @returns PNG sprite sheet matching {@link STORY_COLUMNS} by ceil({@link STORY_FRAMES} / {@link STORY_COLUMNS}).
 */
export async function renderInstallerStory(icon: Buffer): Promise<Buffer> {
  const source = icon.toString('utf8')
  const rows = Math.ceil(STORY_FRAMES / STORY_COLUMNS)
  const frames = await Promise.all(
    Array.from({ length: STORY_FRAMES }, (_, frame) =>
      sharp(Buffer.from(superdshFrameSvg(source, frame)), { density: 144 }).resize(TILE_FRAME, TILE_FRAME).png().toBuffer()),
  )
  return sharp({
    create: { width: STORY_COLUMNS * TILE_FRAME, height: rows * TILE_FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite(frames.map((input, index) => ({
    input,
    left: (index % STORY_COLUMNS) * TILE_FRAME,
    top: Math.floor(index / STORY_COLUMNS) * TILE_FRAME,
  }))).png({ compressionLevel: 9 }).toBuffer()
}

/** Preview entry for generating individual review sheets outside production builds. */
async function main(): Promise<void> {
  const destination = resolve('.artifacts/installer-animation')
  const { readFile } = await import('node:fs/promises')
  const sheet = await renderInstallerStory(await readFile(new URL('../resources/icon.svg', import.meta.url)))
  await mkdir(destination, { recursive: true })
  await writeFile(resolve(destination, 'storyboard.png'), sheet)
  console.log(`SuperDSH installer story preview written to ${destination}`)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
