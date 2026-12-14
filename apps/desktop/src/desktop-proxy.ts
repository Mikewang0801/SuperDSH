/** Resolve Electron session proxy settings from shell/environment variables while exempting loopback and LAN hosts. */

export interface DesktopSessionProxyConfig {
  readonly mode: 'fixed_servers'
  readonly proxyRules: string
  readonly proxyBypassRules: string
}

const DEFAULT_BYPASS_RULES = [
  '<-loopback>',
  'localhost',
  '127.0.0.1',
  '::1',
  '.local',
  '10.*',
  '172.16.*',
  '192.168.*',
] as const

const SUPPORTED_PROXY_SCHEMES = new Set(['http:', 'https:', 'socks:', 'socks4:', 'socks5:'])

function envValue(env: NodeJS.ProcessEnv, ...names: string[]): string | undefined {
  for (const name of names) {
    for (const key of [name, name.toLowerCase()]) {
      const value = env[key]?.trim()
      if (value !== undefined && value !== '') return value
    }
  }
  return undefined
}

function validProxyUrl(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  try {
    const parsed = new URL(raw)
    if (!SUPPORTED_PROXY_SCHEMES.has(parsed.protocol) || parsed.hostname === '') return undefined
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return undefined
  }
}

function mergeBypassRules(env: NodeJS.ProcessEnv): string {
  const seen = new Set<string>(DEFAULT_BYPASS_RULES.map(rule => rule.toLowerCase()))
  const rules: string[] = [...DEFAULT_BYPASS_RULES]
  for (const raw of [env.NO_PROXY, env.no_proxy]) {
    if (typeof raw !== 'string') continue
    for (const token of raw.split(',')) {
      const rule = token.trim().replaceAll('[::1]', '::1')
      if (rule === '' || seen.has(rule.toLowerCase())) continue
      seen.add(rule.toLowerCase())
      rules.push(rule)
    }
  }
  return rules.join(';')
}

/**
 * Derive an Electron `session.setProxy` configuration when explicit proxy variables exist.
 * Returns `undefined` when no proxy is configured so OS-level Chromium proxy resolution remains untouched.
 */
export function resolveDesktopSessionProxyConfig(env: NodeJS.ProcessEnv = process.env): DesktopSessionProxyConfig | undefined {
  if (env.DSH_DESKTOP_IGNORE_ENV_PROXY === '1') return undefined
  const allProxy = validProxyUrl(envValue(env, 'ALL_PROXY'))
  const httpsProxy = validProxyUrl(envValue(env, 'HTTPS_PROXY')) ?? allProxy
  const httpProxy = validProxyUrl(envValue(env, 'HTTP_PROXY')) ?? allProxy
  if (httpsProxy === undefined && httpProxy === undefined) return undefined
  const rules: string[] = []
  if (httpsProxy !== undefined) rules.push(`https=${httpsProxy}`)
  if (httpProxy !== undefined) rules.push(`http=${httpProxy}`)
  return {
    mode: 'fixed_servers',
    proxyRules: rules.join(';'),
    proxyBypassRules: mergeBypassRules(env),
  }
}
