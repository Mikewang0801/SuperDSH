/** Generate SuperDSH update indexes from the files that will actually be uploaded. */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { parseCalendarVersion } from '../../../packages/util/product-version/src/calendar.mjs'

const feeds = {
  'latest.yml': ['win-x64-setup.exe'],
  'latest-mac.yml': ['mac-arm64.dmg', 'mac-x64.dmg'],
  'latest-linux.yml': ['linux-x64.deb', 'linux-x64.rpm'],
  'latest-linux-arm64.yml': ['linux-arm64.deb'],
}
const marker = /^<!-- dshu-installers-v1 (.*) -->$/gmu

/** @typedef {{ name: string, size: number, sha256: string, sha512: string }} Receipt */

/** @param {string} path @param {string} name @returns {Promise<Receipt | undefined>} */
async function digestInstaller(path, name) {
  const stat = await lstat(path).catch(error => {
    if (error?.code === 'ENOENT') return undefined
    throw error
  })
  if (!stat?.isFile() || stat.size <= 0) return undefined
  const sha256 = createHash('sha256'), sha512 = createHash('sha512')
  for await (const chunk of createReadStream(path)) { sha256.update(chunk); sha512.update(chunk) }
  return { name, size: stat.size, sha256: sha256.digest('hex'), sha512: sha512.digest('base64') }
}

/** @param {string | undefined} path @param {Set<string>} expected */
async function previousReceipts(path, expected) {
  /** @type {Map<string, Receipt>} */
  const result = new Map()
  if (!path) return result
  const notes = await readFile(path, 'utf8').catch(error => {
    if (error?.code === 'ENOENT') return ''
    throw error
  })
  const matches = [...notes.replace(/\r\n?/gu, '\n').matchAll(marker)]
  const encoded = matches[0]?.[1]
  if (matches.length !== 1 || encoded === undefined) return result
  let entries
  try { entries = JSON.parse(encoded) } catch { return result }
  if (!Array.isArray(entries)) return result
  for (const entry of entries) {
    if (entry && expected.has(entry.name) && Number.isSafeInteger(entry.size) && entry.size > 0
      && typeof entry.sha256 === 'string' && /^[a-f0-9]{64}$/u.test(entry.sha256)
      && typeof entry.sha512 === 'string' && /^[A-Za-z0-9+/]{85}[AQgw]==$/u.test(entry.sha512)) {
      const { name, size, sha256, sha512 } = entry
      result.set(name, { name, size, sha256, sha512 })
    }
  }
  return result
}

/** @param {{ dir: string, tag: string, repo?: string, notesFile: string, existingNotesFile?: string, requireAll?: boolean, releaseDate?: string }} options */
export async function generateSuperdshUpdateMetadata({ dir, tag, repo = 'Mikewang0801/SuperDSH', notesFile,
  existingNotesFile, requireAll = false, releaseDate = new Date().toISOString() }) {
  const version = parseCalendarVersion(tag.slice(1))
  if (!version || tag !== `v${version.display}`) throw new Error(`SuperDSH update metadata: invalid calendar tag ${tag}`)
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repo) || repo.split('/').some(part => part === '.' || part === '..')) {
    throw new Error('SuperDSH update metadata: invalid repository')
  }
  const timestamp = new Date(releaseDate)
  if (!Number.isFinite(timestamp.valueOf())) throw new Error('SuperDSH update metadata: invalid release date')
  const name = (suffix) => `SuperDSH-${tag}-${suffix}`
  const expected = new Set(Object.values(feeds).flat().map(name))
  const merged = await previousReceipts(existingNotesFile, expected)
  const fresh = new Set(), missing = []
  for (const filename of expected) {
    const receipt = await digestInstaller(join(dir, filename), filename)
    if (!receipt) missing.push(filename)
    else { fresh.add(filename); merged.set(filename, receipt) }
  }
  if (requireAll && missing.length) throw new Error(`SuperDSH update metadata: missing or empty installers: ${missing.join(', ')}`)
  const notes = (await readFile(notesFile, 'utf8')).replace(/\r\n?/gu, '\n').replace(marker, '').trimEnd()
  const base = `https://github.com/${repo}/releases/download/${tag}/`
  for (const [feedName, suffixes] of Object.entries(feeds)) {
    const names = suffixes.map(name)
    if (!names.some(filename => fresh.has(filename))) continue
    const entries = names.flatMap(filename => {
      const entry = merged.get(filename)
      return entry ? [entry] : []
    })
    const [primary] = entries
    if (!primary) continue
    const lines = [`version: ${version.runtime}`, 'files:']
    for (const entry of entries) {
      lines.push(`  - url: ${base}${entry.name}`, `    sha512: ${entry.sha512}`, `    size: ${entry.size}`)
    }
    lines.push(`path: ${base}${primary.name}`, `sha512: ${primary.sha512}`, `releaseDate: '${timestamp.toISOString()}'`, '')
    await writeFile(join(dir, feedName), lines.join('\n'), 'utf8')
  }
  const receipts = [...merged.values()].sort((a, b) => a.name.localeCompare(b.name))
  await writeFile(notesFile, `${notes}\n\n<!-- dshu-installers-v1 ${JSON.stringify(receipts)} -->\n`, 'utf8')
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { values } = parseArgs({ options: {
    dir: { type: 'string' }, tag: { type: 'string' }, repo: { type: 'string' },
    'notes-file': { type: 'string' }, 'existing-notes': { type: 'string' },
    'require-all': { type: 'boolean' }, 'release-date': { type: 'string' },
  } })
  if (!values.dir || !values.tag || !values['notes-file']) {
    throw new Error('Usage: generate-superdsh-update-metadata --dir DIR --tag TAG --notes-file FILE')
  }
  await generateSuperdshUpdateMetadata({ dir: values.dir, tag: values.tag, repo: values.repo, notesFile: values['notes-file'],
    existingNotesFile: values['existing-notes'], requireAll: values['require-all'], releaseDate: values['release-date'] })
}
