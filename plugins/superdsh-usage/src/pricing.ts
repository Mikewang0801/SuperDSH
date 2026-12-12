/** Published CNY/1M-token pricing helpers aligned with dsh-spend-limit. */

import type { RawTokenCounts } from './types.ts'

export interface ModelRatePerMillion {
  readonly providers: readonly string[]
  readonly models: readonly string[]
  readonly input: number
  readonly cachedInput: number
  readonly cacheWrite: number
  readonly output: number
}

const KNOWN_RATES: readonly ModelRatePerMillion[] = [
  {
    providers: ['deepseek-official', 'deepseek-account', 'deepseek'],
    models: [
      'deepseek-flash',
      'deepseek-v4-flash',
      'deepseek-v4-flash-vision-exp',
      'deepseek-v4.1-flash',
      'deepseek-v4.1-pro',
      'deepseek-v4-pro',
      'deepseek-chat',
      'deepseek-reasoner',
    ],
    input: 2,
    cachedInput: 0.04,
    cacheWrite: 2,
    output: 8,
  },
]

const MICRO_PER_MILLION = 1_000_000

/**
 * Look up a published rate entry by provider and model id (case-insensitive).
 * @param provider - provider route key.
 * @param model - model identifier.
 * @returns matching rate card, or undefined when unpriced.
 */
export function findRate(provider: string, model: string): ModelRatePerMillion | undefined {
  const normProvider = provider.trim().toLowerCase()
  const normModel = model.trim().toLowerCase()
  return KNOWN_RATES.find(
    rate => rate.providers.includes(normProvider) && rate.models.includes(normModel),
  )
}

/**
 * Estimate request cost and cache savings in CNY from disjoint token buckets.
 * Models without a configured rate return `costCny: null` instead of guessing.
 */
export function estimateRecordCostCny(
  provider: string,
  model: string,
  counts: Pick<RawTokenCounts, 'uncachedInputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'outputTokens'>,
): { readonly costCny: number | null; readonly cacheSavedCny: number } {
  const rate = findRate(provider, model)
  if (rate === undefined) {
    return { costCny: null, cacheSavedCny: 0 }
  }
  const totalCostCny =
    (counts.uncachedInputTokens * rate.input
      + counts.cacheReadTokens * rate.cachedInput
      + counts.cacheWriteTokens * rate.cacheWrite
      + counts.outputTokens * rate.output)
    / MICRO_PER_MILLION
  const savedPerToken = Math.max(0, rate.input - rate.cachedInput)
  const cacheSavedCny = (counts.cacheReadTokens * savedPerToken) / MICRO_PER_MILLION
  return {
    costCny: totalCostCny,
    cacheSavedCny,
  }
}
