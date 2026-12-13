import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AppUpdater } from 'electron-updater'
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js'
import { load } from 'js-yaml'
import { expect, it, onTestFinished, vi } from 'vitest'
import { generateSuperdshUpdateMetadata } from '../scripts/generate-superdsh-update-metadata.mjs'
import { feedUpdateInfo, GithubInstallerProvider, installerUpdateInfo } from '../src/updates/github-release.ts'

const tag = 'v2026.12.13.1', version = '2026.1213.1', older = '2026.1211.0'
const base = `https://github.com/Mikewang0801/SuperDSH/releases/download/${tag}/`
const name = (suffix: string) => `SuperDSH-${tag}-${suffix}`
const targets = [
  ['win32', 'x64', 'latest.yml', ['win-x64-setup.exe']],
  ['darwin', 'arm64', 'latest-mac.yml', ['mac-arm64.dmg']],
  ['darwin', 'x64', 'latest-mac.yml', ['mac-x64.dmg']],
  ['linux', 'x64', 'latest-linux.yml', ['linux-x64.deb', 'linux-x64.rpm']],
  ['linux', 'arm64', 'latest-linux-arm64.yml', ['linux-arm64.deb']],
] as const

function checksum(algorithm: 'sha256' | 'sha512', content: string) {
  return createHash(algorithm).update(content).digest(algorithm === 'sha256' ? 'hex' : 'base64')
}

async function fixture(full = true) {
  const dir = await mkdtemp(join(tmpdir(), 'superdsh-update-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const notesFile = join(dir, 'RELEASE_NOTES.md')
  await writeFile(notesFile, '# Beta release\n')
  const suffixes = targets.flatMap(target => [...target[3]])
  const assets = await Promise.all((full ? suffixes : []).map(async (suffix) => {
    const filename = name(suffix)
    await writeFile(join(dir, filename), suffix)
    return { name: filename, size: Buffer.byteLength(suffix), state: 'uploaded',
      digest: `sha256:${checksum('sha256', suffix)}`, browser_download_url: base + filename }
  }))
  return { dir, notesFile, assets, read: (file: string) => readFile(join(dir, file), 'utf8') }
}

async function published() {
  const files = await fixture()
  await generateSuperdshUpdateMetadata({ ...files, tag, requireAll: true })
  const release = { tag_name: tag, published_at: '2026-12-13T12:00:00Z', draft: false, prerelease: false,
    body: await files.read('RELEASE_NOTES.md'), assets: files.assets }
  return { ...files, release }
}

it('publishes four indexes and one receipt and resolves all five platform targets', async () => {
  const { read, release, dir } = await published()
  expect((await readdir(dir)).filter(file => file.endsWith('.yml')).sort())
    .toEqual([...new Set(targets.map(target => target[2]))].sort())
  expect(release.body.match(/^<!-- dshu-installers-v1 /gmu)).toHaveLength(1)
  for (const [platform, arch, index, suffixes] of targets) {
    const feed = load(await read(index))
    const expected = suffixes.map(suffix => ({ url: base + name(suffix), size: Buffer.byteLength(suffix), sha512: checksum('sha512', suffix) }))
    for (const lookup of [installerUpdateInfo, feedUpdateInfo]) {
      const doc = lookup === installerUpdateInfo ? release : feed
      expect(lookup(doc, older, platform, arch)).toMatchObject({ version, files: expected })
      expect(lookup(doc, version, platform, arch).files).toEqual([])
      expect(lookup(doc, '2026.1213.2', platform, arch).files).toEqual([])
    }
  }
})

it('rejects foreign URLs, mixed tags, duplicates, and inconsistent static feed version', async () => {
  const { read } = await published()
  const feed = load(await read('latest.yml')) as { version: string; files: { url: string; size: number; sha512: string }[] }
  const [original] = feed.files
  if (original === undefined) throw new Error('missing feed entry')
  const validate = (doc: unknown) => feedUpdateInfo(doc, older, 'win32', 'x64')
  for (const url of [original.url.replace('Mikewang0801/SuperDSH', 'Water-Run/other'),
    original.url.replace('github.com', 'example.invalid'), original.url + '?unexpected=1',
    original.url.replace('/v2026.12.13.1/', '/v2026.12.13.2/')]) {
    expect(() => validate({ ...feed, files: [...feed.files, { ...original, url }] })).toThrow()
  }
  expect(() => validate({ ...feed, files: [...feed.files, original] })).toThrow()
  expect(() => validate({ ...feed, version: '2026.1213.2' })).toThrow()
})

function mockProvider() {
  const arch = process.arch
  const platform: ProviderRuntimeOptions['platform'] = arch === 'arm64' ? 'darwin' : 'win32'
  const provider = new GithubInstallerProvider({ provider: 'custom', updateProvider: GithubInstallerProvider },
    { currentVersion: { version: older } } as AppUpdater, { platform } as ProviderRuntimeOptions)
  const request = vi.fn<(url: URL) => Promise<string>>()
  Object.assign(provider, { httpRequest: request })
  return { provider, request, index: platform === 'win32' ? 'latest.yml' : 'latest-mac.yml' }
}

it.each([403, 429, 503, undefined])('uses the same transport for fallback on HTTP %s or network failure', async (statusCode) => {
  const { read } = await published()
  const { provider, request, index } = mockProvider()
  request.mockRejectedValueOnce(Object.assign(new Error('API error'), { statusCode })).mockResolvedValueOnce(await read(index))
  expect((await provider.getLatestVersion()).version).toBe(version)
  expect(request.mock.calls.map(([url]) => url.href)).toEqual([
    'https://api.github.com/repos/Mikewang0801/SuperDSH/releases/latest',
    `https://github.com/Mikewang0801/SuperDSH/releases/latest/download/${index}`,
  ])
})

it.each([401, 404])('does not fall back on API HTTP %s', async (statusCode) => {
  const { provider, request } = mockProvider()
  request.mockRejectedValueOnce(Object.assign(new Error('API error'), { statusCode }))
  await expect(provider.getLatestVersion()).rejects.toThrow('API error')
  expect(request).toHaveBeenCalledTimes(1)
})

it('does not fall back on a successful response with invalid checksums, URLs or receipts', async () => {
  const { release } = await published()
  for (const change of [{ body: null }, { assets: release.assets.map(asset => ({ ...asset, digest: 'sha256:bad' })) },
    { assets: release.assets.map(asset => ({ ...asset, browser_download_url: 'https://example.invalid/update' })) }]) {
    const { provider, request } = mockProvider()
    request.mockResolvedValueOnce(JSON.stringify({ ...release, ...change }))
    await expect(provider.getLatestVersion()).rejects.toThrow(/installer checksum/u)
    expect(request).toHaveBeenCalledTimes(1)
  }
})

it('preserves the sibling macOS architecture and other receipts on a partial refresh', async () => {
  const full = await published()
  const partial = await fixture(false)
  const suffix = 'mac-arm64.dmg'
  await writeFile(join(partial.dir, name(suffix)), 'new ARM64 bytes')
  await generateSuperdshUpdateMetadata({ ...partial, tag, existingNotesFile: full.notesFile })
  const notes = await partial.read('RELEASE_NOTES.md')
  for (const asset of full.assets) expect(notes).toContain(asset.name)
  expect(notes).toContain(checksum('sha512', 'new ARM64 bytes'))
  const feed = load(await partial.read('latest-mac.yml'))
  expect(feedUpdateInfo(feed, older, 'darwin', 'x64').files[0]?.sha512).toBe(checksum('sha512', 'mac-x64.dmg'))
  expect((await readdir(partial.dir)).filter(file => file.endsWith('.yml'))).toEqual(['latest-mac.yml'])
})

it('refuses to write metadata when a required installer is missing or empty', async () => {
  const fixtureFiles = await fixture()
  await unlink(join(fixtureFiles.dir, name('mac-x64.dmg')))
  await writeFile(join(fixtureFiles.dir, name('linux-arm64.deb')), '')
  await expect(generateSuperdshUpdateMetadata({ ...fixtureFiles, tag, requireAll: true }))
    .rejects.toThrow(/mac-x64\.dmg.*linux-arm64\.deb/u)
  expect((await readdir(fixtureFiles.dir)).some(file => file.endsWith('.yml'))).toBe(false)
  expect(await fixtureFiles.read('RELEASE_NOTES.md')).toBe('# Beta release\n')
})
