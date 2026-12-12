/** Public GitHub release feed shared by packaging and release records. */
import { resolveDesktopAutoUpdateTarget } from './desktop-auto-update-environment.mjs'

const DEFAULT_RELEASE_REPO = 'Water-Run/deepseek-harness-uncensored'
const SAFE_REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u

/**
 * Resolve the fork's update feed without upstream deployment credentials.
 * @param {NodeJS.Platform} platform - Packaged operating system.
 * @param {string} arch - Packaged architecture.
 * @returns {{ environment: 'github', channel: 'latest', target: string, publicUrl: string }} Release destination.
 */
export function uncensoredUpdateConfig(platform, arch) {
  const configuredRepo = process.env.SUPERDSH_RELEASE_REPO?.trim()
  const releaseRepo = configuredRepo && SAFE_REPO_PATTERN.test(configuredRepo)
    ? configuredRepo
    : DEFAULT_RELEASE_REPO
  return {
    environment: 'github', channel: 'latest', target: resolveDesktopAutoUpdateTarget(platform, arch),
    publicUrl: `https://github.com/${releaseRepo}/releases/latest/download/`,
  }
}
