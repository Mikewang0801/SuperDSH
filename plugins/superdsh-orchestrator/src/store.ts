/** Validates and atomically replaces owner-local orchestration preferences. */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModelRouteRef, OrchestratorConfig, SessionOrchestratorOverride } from './types.ts'

export const DEFAULT_CONFIG: Readonly<OrchestratorConfig> = Object.freeze({
  schemaVersion: 1, enabled: false, planner: null, executor: null,
  handoffMode: 'auto', autoReview: true, maxAutoRounds: 3, syncSubagentDefaultModel: true,
})
export class OrchestratorError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status }
}
export function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !keys.includes(key))) throw new OrchestratorError('invalid_fields')
  return value as Record<string, unknown>
}
function identifier(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > 128 || input.trim() !== input
    || /[\u0000-\u001f\u007f]/u.test(input)) throw new OrchestratorError('invalid_identifier')
  return input
}
export function sessionId(input: unknown): string {
  const id = identifier(input)
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/u.test(id) || id === 'constructor' || id === 'prototype') {
    throw new OrchestratorError('invalid_session_id')
  }
  return id
}
export function modelRoute(input: unknown): ModelRouteRef | null {
  if (input === null) return null
  const { provider, model, reasoningEffort } = fields(input, ['provider', 'model', 'reasoningEffort'])
  return { provider: identifier(provider), model: identifier(model),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort: identifier(reasoningEffort) }) }
}
const overrideKeys = ['enabled', 'planner', 'executor', 'handoffMode', 'autoReview', 'maxAutoRounds'] as const
function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new OrchestratorError('invalid_boolean')
  return value
}
export function parseOverride(input: unknown): SessionOrchestratorOverride {
  const row = fields(input, overrideKeys)
  const result: SessionOrchestratorOverride = {}
  if ('enabled' in row) result.enabled = boolean(row.enabled)
  if ('autoReview' in row) result.autoReview = boolean(row.autoReview)
  if ('planner' in row) result.planner = modelRoute(row.planner)
  if ('executor' in row) result.executor = modelRoute(row.executor)
  if ('handoffMode' in row) {
    if (row.handoffMode !== 'auto' && row.handoffMode !== 'manual_confirm') throw new OrchestratorError('invalid_handoff_mode')
    result.handoffMode = row.handoffMode
  }
  if ('maxAutoRounds' in row) {
    const n = row.maxAutoRounds
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 10) throw new OrchestratorError('invalid_round_limit')
    result.maxAutoRounds = n
  }
  return result
}
export function parseConfigPatch(input: unknown): Partial<OrchestratorConfig> {
  const { syncSubagentDefaultModel, ...override } = fields(input, [...overrideKeys, 'syncSubagentDefaultModel'])
  return {
    ...parseOverride(override),
    ...(syncSubagentDefaultModel === undefined ? {} : { syncSubagentDefaultModel: boolean(syncSubagentDefaultModel) }),
  }
}
export interface SubagentSyncRecord {
  previous: ModelRouteRef | null
  installed: ModelRouteRef
  pending?: ModelRouteRef
}
export interface StoredConfig {
  config: OrchestratorConfig
  sync?: SubagentSyncRecord
}
export const SESSION_LIMIT = 200
export class OrchestratorStore {
  private readonly root: string
  private readonly onInvalid: () => void
  constructor(root: string, onInvalid: () => void = () => {}) { this.root = root; this.onInvalid = onInvalid }

  private async read(file: string): Promise<unknown> {
    try { return JSON.parse(await readFile(join(this.root, file), 'utf8')) }
    catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) this.onInvalid()
      return undefined
    }
  }

  async readConfig(): Promise<StoredConfig> {
    const input = await this.read('config.json')
    if (input !== undefined) try {
      const row = fields(input, [...overrideKeys, 'syncSubagentDefaultModel', 'schemaVersion', 'subagentSync'])
      const { schemaVersion, subagentSync, ...patch } = row
      if (schemaVersion !== 1) throw new OrchestratorError('invalid_schema')
      const config = { ...DEFAULT_CONFIG, ...parseConfigPatch(patch) }
      if (subagentSync !== undefined) {
        const { installed, previous, pending } = fields(subagentSync, ['installed', 'previous', 'pending'])
        const saved = modelRoute(installed)
        if (!saved) throw new OrchestratorError('invalid_sync_record')
        return { config, sync: { installed: saved, previous: modelRoute(previous),
          ...(pending === undefined ? {} : { pending: modelRoute(pending) ?? undefined }) } }
      }
      return { config }
    } catch { this.onInvalid() }
    return { config: { ...DEFAULT_CONFIG } }
  }

  async readSessions(): Promise<Map<string, SessionOrchestratorOverride>> {
    const saved = new Map<string, SessionOrchestratorOverride>()
    const input = await this.read('sessions.json')
    if (!Array.isArray(input)) return saved
    for (const entry of input.slice(-SESSION_LIMIT)) try {
      const { id, override } = fields(entry, ['id', 'override'])
      saved.set(sessionId(id), parseOverride(override))
    } catch { this.onInvalid() }
    return saved
  }

  writeConfig(config: OrchestratorConfig, sync?: SubagentSyncRecord): Promise<void> {
    return this.write('config.json', { ...config, subagentSync: sync })
  }

  writeSessions(sessions: Map<string, SessionOrchestratorOverride>): Promise<void> {
    return this.write('sessions.json', Array.from(sessions, ([id, override]) => ({ id, override })))
  }

  private async write(file: string, data: unknown): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const tmp = join(this.root, file + '.' + randomUUID())
    try {
      await writeFile(tmp, JSON.stringify(data) + '\n', { mode: 0o600, flag: 'wx' })
      await rename(tmp, join(this.root, file))
    } catch (error) {
      await rm(tmp, { force: true })
      throw error
    }
  }
}
