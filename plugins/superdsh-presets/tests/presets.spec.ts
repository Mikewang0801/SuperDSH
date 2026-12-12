import { expect, it } from 'vitest'
import { entryListProblem, type PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry'
import { SUPERDSH_PRESETS as modes } from '../src/presets.ts'
import { dependencies } from '../package.json'

type Row = PresetDefinition['plugins'][number]
function flatten(rows: readonly Row[]): Row[] {
  return rows.flatMap(row => row.group && Array.isArray(row.config) ? flatten(row.config) : [row])
}

it('appends three visible Chinese modes after the shipped four', () => {
  expect(modes.map(({ id, order, name }) => [id, order, name])).toEqual([
    ['research', 5, '深度研究'], ['review', 6, '代码审查'], ['chat', 7, '纯对话'],
  ])
  for (const mode of modes) {
    expect(mode.hidden).not.toBe(true)
    expect(mode.description).toMatch(/\p{Script=Han}/u)
  }
})

it.each(modes)('$id has valid rows and declares every nested dependency', mode => {
  expect(entryListProblem(mode.plugins)).toBeUndefined()
  for (const row of flatten(mode.plugins)) {
    expect(Object.keys(dependencies)).toContain(row.name.split('/').slice(0, 2).join('/'))
  }
})

it.each(modes.slice(0, 2))('$id allows research without shell or file edits', mode => {
  const rows = flatten(mode.plugins)
  expect(rows.filter(row => row.name === '@deepseek-ai/dsh-tool-fs').map(row => row.config)).toEqual([
    { read: true, readImage: true, write: false, edit: false },
  ])
  expect(rows.some(row => /dsh-tool-(bash|pwsh)$/.test(row.name))).toBe(false)
  expect(rows.find(row => row.id === 'memory-agent')?.config).toEqual({ mode: mode.id })
  expect(rows.find(row => row.id === 'tool-web')?.config).toMatchObject({ fetch: true })
})

it('chat keeps only its persona, image reader and basic compaction', () => {
  const rows = flatten(modes[2].plugins)
  expect(rows.map(row => row.name)).toEqual([
    '@deepseek-ai/dsh-persona', '@deepseek-ai/dsh-tool-fs',
    '@deepseek-ai/dsh-compaction-basic', '@deepseek-ai/dsh-command-compact',
  ])
  expect(rows[0].config).toMatchObject({ complete: true, includeRuntimeContext: false })
  expect(rows[1].config).toEqual({ read: false, readImage: true, write: false, edit: false })
})
