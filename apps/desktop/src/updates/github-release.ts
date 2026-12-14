/** Discover installers in the latest public SuperDSH release. */
import { parseCalendarVersion, runtimeProductVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import type { CustomPublishOptions, UpdateInfo } from 'builder-util-runtime'
import type { AppUpdater, ResolvedUpdateFileInfo } from 'electron-updater'
import { Provider, type ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js'
import { load } from 'js-yaml'
import { gt } from 'semver'
import { z } from 'zod'

const repository = 'Mikewang0801/SuperDSH'
const releaseSchema = z.object({
  tag_name: z.string(), published_at: z.iso.datetime(), draft: z.literal(false), prerelease: z.literal(false),
  body: z.string().nullable(), assets: z.array(z.object({
    name: z.string(), size: z.number().int().positive(), state: z.string(),
    browser_download_url: z.string(), digest: z.string().nullable().optional(),
  })),
})
const hashes = z.array(z.object({
  name: z.string(), size: z.number().int().positive(),
  sha512: z.string().regex(/^[A-Za-z0-9+/]{85}[AQgw]==$/u), sha256: z.string().regex(/^[a-f0-9]{64}$/u),
}))

/** electron-updater still requires the primary download fields alongside the full file list. */
function updateInfo(version: string, releaseDate: string, files: UpdateInfo['files']) {
  const [primary] = files
  return { version, releaseDate, files, path: primary?.url ?? '', sha512: primary?.sha512 ?? '' }
}

/**
 * Select tag-pinned installer URLs for one GitHub release.
 * @param document - Raw JSON returned by the public latest release endpoint.
 * @param installedVersion - Local runtime version used to exclude downgrades.
 * @param platform - Platform of the installed application.
 * @param arch - Architecture of the installed application.
 * @returns Update metadata for electron-updater, including size and SHA-512 for each target.
 */
export function installerUpdateInfo(document: unknown, installedVersion: string,
  platform: ProviderRuntimeOptions['platform'], arch: string): UpdateInfo {
  const release = releaseSchema.parse(document)
  const version = parseCalendarVersion(release.tag_name.slice(1))
  if (!version || release.tag_name !== 'v' + version.display) throw new Error('desktop update: invalid SuperDSH release tag')
  if (!gt(version.runtime, runtimeProductVersion(installedVersion))) return updateInfo(version.runtime, release.published_at, [])
  const markers = [...(release.body ?? '').matchAll(/^<!-- dshu-installers-v1 (.+) -->$/gmu)]
  const marker = markers[0]?.[1]
  if (markers.length !== 1 || marker === undefined) throw new Error('desktop update: expected one installer checksum list in the release notes')
  const receipts = hashes.parse(JSON.parse(marker))
  const files = installerAssetNames(release.tag_name, platform, arch).map((name) => {
    const entries = receipts.filter(item => item.name === name)
    const assets = release.assets.filter(item => item.name === name)
    const asset = assets[0], receipt = entries[0]
    const url = 'https://github.com/' + repository + '/releases/download/' + release.tag_name + '/' + name
    if (assets.length !== 1 || entries.length !== 1 || !asset || !receipt || asset.state !== 'uploaded'
      || asset.size !== receipt.size || asset.browser_download_url !== url || asset.digest !== 'sha256:' + receipt.sha256) {
      throw new Error('desktop update: release asset and installer checksums disagree for ' + name)
    }
    return { url, size: receipt.size, sha512: receipt.sha512 }
  })
  return updateInfo(version.runtime, release.published_at, files)
}

/** One installer entry of the release feed electron-builder publishes beside the assets. */
const feedSchema = z.object({
  version: z.string(),
  files: z.array(z.object({
    url: z.string(),
    sha512: z.string().regex(/^[A-Za-z0-9+/]{85}[AQgw]==$/u),
    size: z.number().int().positive(),
  })).min(1),
})

/** Exact public asset names for the running platform and architecture. */
function installerAssetNames(tag: string, platform: ProviderRuntimeOptions['platform'], arch: string): string[] {
  const prefix = `SuperDSH-${tag}-`
  if (platform === 'win32' && arch === 'x64') return [prefix + 'win-x64-setup.exe']
  if (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')) return [prefix + `mac-${arch}.dmg`]
  if (platform === 'linux' && arch === 'x64') return [prefix + 'linux-x64.deb', prefix + 'linux-x64.rpm']
  if (platform === 'linux' && arch === 'arm64') return [prefix + 'linux-arm64.deb']
  throw new Error(`desktop update: unsupported installer target ${platform}-${arch}`)
}

/**
 * Read one static release feed into updater metadata without trusting URLs outside the public SuperDSH release.
 * @param document - Parsed `latest*.yml` published with the current release.
 * @param installedVersion - Local runtime version used to exclude downgrades.
 * @param platform - Platform of the installed application.
 * @param arch - Architecture of the installed application.
 * @returns Tag-pinned installers, or empty files when already up to date.
 * @throws Error for malformed versions, missing installers, duplicates or mismatched download URLs.
 */
export function feedUpdateInfo(document: unknown, installedVersion: string,
  platform: ProviderRuntimeOptions['platform'], arch: string): UpdateInfo {
  const feed = feedSchema.parse(document)
  const tags = new Set(feed.files.map((file) => {
    const url = new URL(file.url)
    const tag = /^\/Mikewang0801\/SuperDSH\/releases\/download\/([^/]+)\/[^/]+$/u.exec(url.pathname)?.[1]
    if (tag === undefined || url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port !== ''
      || url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
      throw new Error('desktop update: untrusted installer URL in release feed')
    }
    return tag
  }))
  const [tag] = tags
  const version = tag === undefined ? undefined : parseCalendarVersion(tag.slice(1))
  if (tags.size !== 1 || !version || tag !== 'v' + version.display || feed.version !== version.runtime) {
    throw new Error('desktop update: inconsistent release feed version')
  }
  if (!gt(version.runtime, runtimeProductVersion(installedVersion))) return updateInfo(version.runtime, '', [])
  const base = `https://github.com/${repository}/releases/download/${tag}/`
  const files = installerAssetNames(tag, platform, arch).map((name) => {
    const matches = feed.files.filter(file => file.url === base + name)
    const [file] = matches
    if (matches.length !== 1 || !file) throw new Error('desktop update: expected one release feed installer for ' + name)
    return file
  })
  return updateInfo(version.runtime, '', files)
}

function isFallbackApiError(error: unknown): boolean {
  const status = typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number'
    ? error.statusCode : undefined
  return status === undefined || status === 403 || status === 429 || (status >= 500 && status < 600)
}

/** Resolve only tag-pinned installers for the checked public release and running platform. */
export class GithubInstallerProvider extends Provider<UpdateInfo> {
  constructor(_options: CustomPublishOptions, private readonly updater: AppUpdater, private readonly runtime: ProviderRuntimeOptions) {
    super({ ...runtime, isUseMultipleRangeRequest: false })
  }

  override async getLatestVersion(): Promise<UpdateInfo> {
    const installed = this.updater.currentVersion.version
    const { platform } = this.runtime
    const arch = process.arch
    const headers = { 'User-Agent': 'SuperDSH-Desktop-Updater' }
    const url = new URL(`https://api.github.com/repos/${repository}/releases/latest`)
    let raw: string | null
    try {
      raw = await this.httpRequest(url, { ...headers, Accept: 'application/vnd.github+json' })
    } catch (error) {
      if (!isFallbackApiError(error)) throw error
      // The static asset is served without the REST API quota. Use the same Electron transport.
      const feedName = platform === 'win32' ? 'latest.yml' : platform === 'darwin' ? 'latest-mac.yml'
        : `latest-linux${arch === 'arm64' ? '-arm64' : ''}.yml`
      const feedUrl = new URL(`https://github.com/${repository}/releases/latest/download/${feedName}`)
      return feedUpdateInfo(load(await this.httpRequest(feedUrl, headers) ?? ''), installed, platform, arch)
    }
    // A response with an invalid checksum must fail even if a second source is available.
    return installerUpdateInfo(JSON.parse(raw ?? 'null'), installed, platform, arch)
  }

  override resolveFiles(info: UpdateInfo): ResolvedUpdateFileInfo[] {
    return info.files.map(file => ({ url: new URL(file.url), info: file }))
  }
}
