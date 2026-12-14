import { describe, expect, it } from 'vitest'
import { resolveDesktopSessionProxyConfig } from '../src/desktop-proxy.js'

describe('resolveDesktopSessionProxyConfig', () => {
  it('returns undefined when no proxy env variables are set or explicit ignore flag is enabled', () => {
    expect(resolveDesktopSessionProxyConfig({})).toBeUndefined()
    expect(resolveDesktopSessionProxyConfig({
      HTTPS_PROXY: 'http://127.0.0.1:7890',
      DSH_DESKTOP_IGNORE_ENV_PROXY: '1',
    })).toBeUndefined()
  })

  it('builds fixed_servers rules for HTTPS/HTTP/ALL proxies and preserves loopback + LAN exemptions', () => {
    const config = resolveDesktopSessionProxyConfig({
      https_proxy: 'http://127.0.0.1:7890',
      ALL_PROXY: 'socks5://127.0.0.1:7891',
      NO_PROXY: '[::1], .internal.corp, localhost',
    })
    expect(config).toBeDefined()
    expect(config?.mode).toBe('fixed_servers')
    expect(config?.proxyRules).toBe('https=http://127.0.0.1:7890;http=socks5://127.0.0.1:7891')
    const bypass = config?.proxyBypassRules.split(';') ?? []
    expect(bypass).toContain('<-loopback>')
    expect(bypass).toContain('127.0.0.1')
    expect(bypass).toContain('::1')
    expect(bypass).toContain('192.168.*')
    expect(bypass).toContain('.internal.corp')
    expect(bypass.filter(rule => rule.toLowerCase() === '::1')).toHaveLength(1)
    expect(bypass.filter(rule => rule.toLowerCase() === 'localhost')).toHaveLength(1)
  })
})
