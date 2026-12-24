import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { WorkflowRun, WorkflowSettings, WorkflowSuggestion, WorkflowTemplate } from './types.ts'

export const RUN_ID = /^[A-Za-z0-9_-]{1,80}$/u
export class WorkflowStore {
  private root: string
  private warn: (message: string) => void
  private tail: Promise<unknown> = Promise.resolve()
  constructor(dataDir: string, warn = (message: string) => console.warn(message)) {
    this.root = resolve(dataDir)
    this.warn = warn
  }
  private runPath(id: string): string {
    if (!RUN_ID.test(id)) throw new Error('Invalid run id')
    return join(this.root, 'runs', `${id}.json`)
  }
  private async read(path: string): Promise<unknown> {
    try {
      if ((await stat(path)).size > 8 * 1024 * 1024) throw new Error('Record too large')
      return JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) this.warn('Workflow storage: skipped an unreadable record')
      return undefined
    }
  }
  private write(path: string, value: unknown): Promise<void> {
    const payload = JSON.stringify(value)
    const task = this.tail.then(async () => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      const tmp = `${path}.tmp-${process.pid}-${randomUUID()}`
      try {
        await writeFile(tmp, payload, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
        await rename(tmp, path)
      } finally { await rm(tmp, { force: true }) }
    })
    this.tail = task.catch(() => undefined)
    return task
  }
  readTemplates(): Promise<unknown> { return this.read(join(this.root, 'workflows.json')) }
  readSettings(): Promise<unknown> { return this.read(join(this.root, 'settings.json')) }
  readSuggestions(): Promise<unknown> { return this.read(join(this.root, 'suggestions.json')) }
  readRun(id: string): Promise<unknown> { return this.read(this.runPath(id)) }
  async readRuns(): Promise<unknown[]> {
    let names: string[]
    try { names = await readdir(join(this.root, 'runs')) } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
      throw error
    }
    const runs: unknown[] = []
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      const id = name.slice(0, -5)
      if (!RUN_ID.test(id)) continue
      const value = await this.readRun(id)
      if (value && typeof value === 'object' && 'id' in value && value.id === id) runs.push(value)
    }
    return runs
  }
  writeTemplates(templates: WorkflowTemplate[]): Promise<void> { return this.write(join(this.root, 'workflows.json'), templates) }
  writeSettings(settings: WorkflowSettings): Promise<void> { return this.write(join(this.root, 'settings.json'), settings) }
  writeSuggestions(suggestions: WorkflowSuggestion[]): Promise<void> { return this.write(join(this.root, 'suggestions.json'), suggestions) }
  writeRun(run: WorkflowRun): Promise<void> { return this.write(this.runPath(run.id), run) }
}
