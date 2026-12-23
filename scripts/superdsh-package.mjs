/**
 * Verify all SuperDSH modular plugin tarballs and optionally assemble a portable
 * Web/CLI plugin archive in `dist/SuperDSH-plugins-bundle.tar.gz`.
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

const SUPERDSH_PLUGINS = [
  { name: 'dsh-community-market', dir: 'plugins/dsh-community-market', dualFace: true },
  { name: '@agents-anywhere/dsh-bridge-next', dir: 'plugins/agents-anywhere-bridge', dualFace: true },
  { name: 'superdsh-brand', dir: 'plugins/superdsh-brand', dualFace: true },
  { name: 'superdsh-presets', dir: 'plugins/superdsh-presets', dualFace: false },
  { name: 'superdsh-usage', dir: 'plugins/superdsh-usage', dualFace: true },
  { name: 'superdsh-voice', dir: 'plugins/superdsh-voice', dualFace: true },
  { name: 'superdsh-workflow', dir: 'plugins/superdsh-workflow', dualFace: true },
  { name: 'superdsh-orchestrator', dir: 'plugins/superdsh-orchestrator', dualFace: true },
]

function pnpmExecutable() {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
}

function listTarMembers(tarballPath) {
  const out = execFileSync('tar', ['-tzf', tarballPath], { encoding: 'utf8' })
  return out.split(/\r?\n/u).filter(Boolean)
}

function packPlugin(plugin, destinationDir) {
  const out = execFileSync(
    pnpmExecutable(),
    ['--filter', plugin.name, 'pack', '--pack-destination', destinationDir],
    { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const lines = out.split(/\r?\n/u).map(line => line.trim()).filter(Boolean)
  const tgzLine = [...lines].reverse().find(line => line.endsWith('.tgz'))
  if (!tgzLine) {
    throw new Error(`pnpm pack produced no .tgz path for ${plugin.name}:\n${out}`)
  }
  const candidate = tgzLine.startsWith('/') || tgzLine.includes(':\\')
    ? tgzLine
    : join(destinationDir, tgzLine.split(/[\\/]/u).pop())
  return candidate
}

function verifyPlugins() {
  const tempRoot = mkdtempSync(join(tmpdir(), 'superdsh-pack-verify-'))
  try {
    const results = []
    for (const plugin of SUPERDSH_PLUGINS) {
      const tarballPath = packPlugin(plugin, tempRoot)
      if (!existsSync(tarballPath)) {
        throw new Error(`missing packed tarball for ${plugin.dir}: ${tarballPath}`)
      }
      const members = new Set(listTarMembers(tarballPath))
      for (const required of ['package/package.json', 'package/lib/index.js']) {
        if (!members.has(required)) {
          throw new Error(`${plugin.dir} tarball omits required entry ${required}`)
        }
      }
      if (plugin.dualFace && !members.has('package/lib/client.js')) {
        throw new Error(`${plugin.dir} dual-face tarball omits required entry package/lib/client.js`)
      }
      const bytes = statSync(tarballPath).size
      results.push({ dir: plugin.dir, tarballPath, bytes })
      console.log(`verified ${plugin.name} (${plugin.dir}): ${bytes} bytes (${members.size} entries)`)
    }
    return results
  } finally {
    if (!process.argv.includes('--keep-temp')) {
      rmSync(tempRoot, { recursive: true, force: true })
    }
  }
}

function buildPortableBundle(skipBuild = false) {
  if (!skipBuild) {
    for (const plugin of SUPERDSH_PLUGINS) {
      execFileSync(pnpmExecutable(), ['--filter', plugin.name, 'run', 'build'], {
        cwd: ROOT,
        stdio: ['ignore', 'inherit', 'inherit'],
      })
    }
  }
  const stageRoot = mkdtempSync(join(tmpdir(), 'superdsh-portable-'))
  const bundleDir = join(stageRoot, 'SuperDSH-plugins-bundle')
  mkdirSync(join(bundleDir, 'tarballs'), { recursive: true })
  try {
    const checksumLines = []
    for (const plugin of SUPERDSH_PLUGINS) {
      const fullPath = packPlugin(plugin, join(bundleDir, 'tarballs'))
      const file = fullPath.split(/[\\/]/u).pop()
      const members = new Set(listTarMembers(fullPath))
      if (!members.has('package/lib/index.js') || (plugin.dualFace && !members.has('package/lib/client.js'))) {
        throw new Error(`tarball ${file} failed entry verification`)
      }
      const digest = createHash('sha256').update(readFileSync(fullPath)).digest('hex')
      checksumLines.push(`${digest}  tarballs/${file}`)
    }

    writeFileSync(join(bundleDir, 'SHA256SUMS.txt'), `${checksumLines.join('\n')}\n`, 'utf8')
    writeFileSync(
      join(bundleDir, 'start-superdsh-web.sh'),
      [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        'ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"',
        'cd "$ROOT_DIR"',
        'pnpm run build:plugins',
        'pnpm run dsh web --no-open --host 127.0.0.1 --port 58612',
        '',
      ].join('\n'),
      { encoding: 'utf8', mode: 0o755 },
    )

    const distDir = resolve(ROOT, 'dist')
    mkdirSync(distDir, { recursive: true })
    const outArchive = join(distDir, 'SuperDSH-plugins-bundle.tar.gz')
    execFileSync('tar', ['-czf', outArchive, '-C', stageRoot, 'SuperDSH-plugins-bundle'], { cwd: ROOT })
    const size = statSync(outArchive).size
    console.log(`created ${outArchive} (${size} bytes)`)
  } finally {
    rmSync(stageRoot, { recursive: true, force: true })
  }
}

function main() {
  const args = new Set(process.argv.slice(2))
  if (args.has('--portable-web')) {
    buildPortableBundle(args.has('--skip-build'))
    return
  }
  verifyPlugins()
}

main()
