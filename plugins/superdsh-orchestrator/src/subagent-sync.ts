/** Coordinates the owner setting for default subagent routing. */
import { modelRoute } from './store.ts'
import type { SubagentSyncRecord } from './store.ts'
import type { ModelRouteRef, SubagentSyncStatus } from './types.ts'

const namespace = 'subagent-model-selection-settings'
export interface SubagentSettings {
  describe(options?: { redactSecrets?: boolean }): readonly { ns: string; value: unknown; revision: number }[]
  mutate(ns: string, ops: readonly ({ op: 'set'; path: string[]; value: { provider: string; model: string } }
    | { op: 'unset'; path: string[] })[], revision: number): Promise<void>
}
function same(a: ModelRouteRef | null, b: ModelRouteRef | null): boolean {
  return a?.provider === b?.provider && a?.model === b?.model
}
export async function syncSubagentDefault(
  settings: SubagentSettings | undefined,
  target: ModelRouteRef | null,
  initial: SubagentSyncRecord | undefined,
  record: (state: SubagentSyncRecord | undefined) => Promise<void>,
): Promise<SubagentSyncStatus> {
  if (!target && !initial) return 'disabled'
  if (!settings) return 'unavailable'
  const route = target && { provider: target.provider, model: target.model }
  for (let attempt = 0; attempt < 2; attempt++) {
    const descriptor = settings.describe({ redactSecrets: true }).find(row => row.ns === namespace)
    if (!descriptor || !descriptor.value || typeof descriptor.value !== 'object') return 'unavailable'
    const current = modelRoute((descriptor.value as { defaultModel?: unknown }).defaultModel ?? null)
    const owned = initial && (same(current, initial.installed) || (initial.pending && same(current, initial.pending)))
    if (initial && !owned && !same(current, initial.previous)) {
      if (route) return 'unavailable'
      await record(undefined)
      return 'disabled'
    }
    if (route && same(current, route)) {
      if (initial) await record({ previous: initial.previous, installed: route })
      return 'synced'
    }
    const next = route ?? (owned ? initial.previous : current)
    if (same(current, next)) {
      await record(undefined)
      return 'disabled'
    }
    if (route) {
      // The persisted intent allows recovery if the settings write succeeds before shutdown.
      await record(owned && current ? { previous: initial.previous, installed: current, pending: route }
        : { previous: current, installed: route })
    }
    try {
      await settings.mutate(namespace, [next
        ? { op: 'set', path: ['defaultModel'], value: { provider: next.provider, model: next.model } }
        : { op: 'unset', path: ['defaultModel'] }], descriptor.revision)
    } catch (error) {
      if (attempt === 0 && error instanceof Error && 'code' in error && error.code === 'SETTINGS_CONFLICT') continue
      throw error
    }
    await record(route ? { previous: owned ? initial.previous : current, installed: route } : undefined)
    return route ? 'synced' : 'disabled'
  }
  return 'unavailable'
}
