import { userInfo } from 'node:os'
import { isAbsolute } from 'node:path'

/** Optional isolated home shared with the bundled Connector. */
export function agentsAnywhereHome(env: Record<string, string | undefined> = process.env): string {
  const override = env['AGENTS_ANYWHERE_HOME']?.trim()
  if (override && isAbsolute(override)) return override
  return userInfo().homedir
}
