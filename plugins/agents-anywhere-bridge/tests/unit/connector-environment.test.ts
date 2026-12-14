import assert from 'node:assert/strict'
import test from 'node:test'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { ensureExecutable, launchDetached, materializeUnpackedBinary, mergeConnectorNoProxy, resolveUv, withPackageIndexes } from '../../src/host/connector/environment.js'
import { DEFAULT_CONNECTOR_SETTINGS } from '../../src/contracts/connector.js'

const config = { stateRoot: '/unused', connectorSourceDir: '/unused', uvPath: 'uv', apiBaseUrl: 'https://example.test' }
test('npm uv resolves its native optional dependency with install scripts disabled', async () => {
  const binary = await resolveUv(config, DEFAULT_CONNECTOR_SETTINGS)
  assert.ok(binary)
  // pnpm may put the native package in the workspace store rather than the plugin.
  const provider = createRequire(import.meta.url).resolve('@dataiku/uv/package.json')
  const binaryPackage = createRequire(provider).resolve(`@dataiku/uv-${process.platform}-${process.arch}/package.json`)
  assert.ok(resolve(binary).startsWith(`${resolve(dirname(binaryPackage), 'bin')}${sep}`))
  const roots = ['../../node_modules', '../../../../node_modules'].map(path => fileURLToPath(new URL(path, import.meta.url)))
  assert.ok(roots.some(root => resolve(binary).startsWith(root + sep)), `expected a bundled uv, got ${binary}`)
  const { stdout } = await promisify(execFile)(binary, ['--version'], { timeout: 10_000 })
  assert.match(stdout, /^uv 0\.12\.0\b/)
})
test('explicit uv overrides take priority over the npm dependency', async () => {
  assert.equal(await resolveUv(config, { ...DEFAULT_CONNECTOR_SETTINGS, uvPath: process.execPath }), process.execPath)
  assert.equal(await resolveUv({ ...config, uvPath: process.execPath }, DEFAULT_CONNECTOR_SETTINGS), process.execPath)
})

test('the chosen PyPI mirror comes first and the official PyPI is the fallback', () => {
  const inherited = { PATH: '/bin', UV_INDEX: 'https://inherited.example/simple', UV_DEFAULT_INDEX: 'https://inherited.example/simple' }
  const pypi = 'https://pypi.org/simple'
  // TUNA carries no openai-codex: uv resolves it from the PyPI fallback.
  assert.deepEqual(withPackageIndexes(inherited, 'https://pypi.tuna.tsinghua.edu.cn/simple/'), {
    PATH: '/bin', UV_DEFAULT_INDEX: pypi, UV_INDEX_URL: pypi,
    UV_INDEX: 'https://pypi.tuna.tsinghua.edu.cn/simple', PIP_INDEX_URL: 'https://pypi.tuna.tsinghua.edu.cn/simple',
  })
  for (const official of ['', 'https://pypi.org/simple/']) {
    const environment = withPackageIndexes(inherited, official)
    assert.equal('UV_INDEX' in environment, false, `${official || 'default'} drops an inherited UV_INDEX`)
    assert.deepEqual(environment, { PATH: '/bin', UV_DEFAULT_INDEX: pypi, UV_INDEX_URL: pypi, PIP_INDEX_URL: pypi })
  }
})

test('a bundled uv without its executable bit is repaired, or copied when it cannot be', { skip: process.platform === 'win32' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'aa-plugin-uv-mode-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const executable = async (path: string) => { await access(path, constants.X_OK); return path }
  const unpacked = join(root, 'uv')
  await writeFile(unpacked, '#!/bin/sh\n', { mode: 0o644 })
  assert.equal(await executable(await ensureExecutable(unpacked, join(root, 'bin'))), unpacked)
  // Already executable: left alone, and its mode is not touched.
  assert.equal(await ensureExecutable(unpacked, join(root, 'bin'), async () => { throw new Error('unexpected') }), unpacked)

  const readOnly = join(root, 'readonly-uv')
  await writeFile(readOnly, '#!/bin/sh\necho copy\n', { mode: 0o644 })
  const copied = await ensureExecutable(readOnly, join(root, 'bin'), async () => { throw new Error('EPERM') })
  assert.equal(copied, join(root, 'bin', 'readonly-uv'))
  await executable(copied)
  assert.equal(await readFile(copied, 'utf8'), await readFile(readOnly, 'utf8'))

  await assert.rejects(ensureExecutable(join(root, 'missing'), join(root, 'bin')))
})

test('folder openers launched detached succeed regardless of their exit code', async () => {
  // explorer.exe exits with code 1 after handing the folder to the running shell.
  await launchDetached(process.execPath, ['-e', 'process.exit(1)'])
  await assert.rejects(launchDetached(join(tmpdir(), 'missing-file-manager-binary'), []))
})

test('materializeUnpackedBinary prefers app.asar.unpacked and copies virtual asar binaries to disk', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aa-plugin-asar-bin-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const packedDir = join(root, 'resources', 'app.asar', 'bin')
  const unpackedDir = join(root, 'resources', 'app.asar.unpacked', 'bin')
  await mkdir(packedDir, { recursive: true })
  await mkdir(unpackedDir, { recursive: true })
  const packedFile = join(packedDir, 'uv')
  const unpackedFile = join(unpackedDir, 'uv')
  await writeFile(packedFile, '#!/bin/sh\necho packed\n', { mode: 0o755 })
  await writeFile(unpackedFile, '#!/bin/sh\necho unpacked\n', { mode: 0o755 })
  assert.equal(await materializeUnpackedBinary(packedFile, join(root, 'fallback')), unpackedFile)

  await rm(unpackedFile)
  const copied = await materializeUnpackedBinary(packedFile, join(root, 'fallback'))
  assert.equal(copied, join(root, 'fallback', 'uv'))
  assert.equal(await readFile(copied, 'utf8'), '#!/bin/sh\necho packed\n')
})

test('mergeConnectorNoProxy keeps custom entries and guarantees loopback and LAN bypasses', () => {
  const merged = mergeConnectorNoProxy({
    NO_PROXY: 'internal.corp,[::1],localhost',
    no_proxy: '.example.org, 192.168.0.0/16',
  })
  assert.equal(merged.NO_PROXY, merged.no_proxy)
  const items = merged.NO_PROXY.split(',')
  assert.ok(items.includes('internal.corp'))
  assert.ok(items.includes('.example.org'))
  assert.ok(items.includes('127.0.0.1'))
  assert.ok(items.includes('10.0.0.0/8'))
  assert.ok(items.includes('172.16.0.0/12'))
  assert.ok(items.includes('192.168.0.0/16'))
  assert.equal(items.filter(item => item === '::1').length, 1)
  assert.equal(items.filter(item => item === 'localhost').length, 1)
})
