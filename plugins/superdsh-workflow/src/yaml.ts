import { COMPLETE, RUNNER_IDS } from './types.ts'
import type { RunnerId, StepSelection, StepTransition, WorkflowStepDef, WorkflowTemplate } from './types.ts'

export const ID = /^[A-Za-z0-9_-]{1,64}$/u
export function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Expected an object')
  const row = value as Record<string, unknown>
  for (const key of Object.keys(row)) if (!keys.includes(key)) throw new Error(`Unknown field: ${key.slice(0, 100)}`)
  return row
}
export function text(value: unknown, limit: number, label: string): string {
  if (typeof value !== 'string' || value.length > limit || value.trim() === '') throw new Error(`Invalid ${label}`)
  return value
}
function identifier(value: unknown): string {
  const id = text(value, 64, 'identifier')
  if (!ID.test(id)) throw new Error('Invalid identifier')
  return id
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`Expected integer in ${min}..${max}`)
  return value
}
export function runnerId(value: unknown): RunnerId {
  if (!RUNNER_IDS.some(id => id === value)) throw new Error('Unknown runner')
  return value as RunnerId
}
export function selection(value: unknown, allowOverride = false): StepSelection {
  const row = fields(value, allowOverride ? ['runnerId', 'provider', 'model', 'overrideDifferentConstraint'] : ['runnerId', 'provider', 'model'])
  const result: StepSelection = { runnerId: runnerId(row.runnerId) }
  if (row.provider !== undefined) result.provider = text(row.provider, 128, 'provider').trim()
  if (row.model !== undefined) result.model = text(row.model, 128, 'model').trim()
  if (row.overrideDifferentConstraint !== undefined) {
    if (typeof row.overrideDifferentConstraint !== 'boolean') throw new Error('Invalid override')
    if (row.overrideDifferentConstraint) result.overrideDifferentConstraint = true
  }
  return result
}
function transition(value: unknown): StepTransition {
  const row = fields(value, ['outcome', 'targetStepId', 'label', 'isReturn', 'maxRetries'])
  const edge: StepTransition = { outcome: identifier(row.outcome), targetStepId: identifier(row.targetStepId), label: text(row.label, 150, 'edge label') }
  if (row.isReturn !== undefined && typeof row.isReturn !== 'boolean') throw new Error('Invalid return flag')
  if (row.isReturn !== undefined) edge.isReturn = row.isReturn
  if (edge.isReturn) edge.maxRetries = integer(row.maxRetries, 1, 20)
  else if (row.maxRetries !== undefined) throw new Error('Retry limit requires a return edge')
  return edge
}
function readStep(value: unknown): WorkflowStepDef {
  const row = fields(value, ['id', 'title', 'description', 'prompt', 'agentPolicy', 'pinned', 'differentFromStep', 'reviewGate', 'timeoutMs', 'transitions'])
  const { agentPolicy, reviewGate } = row
  if (agentPolicy !== 'pick_at_start' && agentPolicy !== 'follow_task' && agentPolicy !== 'pinned' && agentPolicy !== 'human'
    && agentPolicy !== 'orchestrator_planner' && agentPolicy !== 'orchestrator_executor') throw new Error('Invalid agent policy')
  if (reviewGate !== undefined && reviewGate !== 'human_review' && reviewGate !== 'none') throw new Error('Invalid review gate')
  if (!Array.isArray(row.transitions) || row.transitions.length < 1 || row.transitions.length > 30) throw new Error('Expected 1..30 transitions')
  const step: WorkflowStepDef = {
    id: identifier(row.id), title: text(row.title, 150, 'step title'), description: text(row.description, 2500, 'step description'),
    prompt: text(row.prompt, 8000, 'step prompt'), agentPolicy, transitions: row.transitions.map(transition),
  }
  if (new Set(step.transitions.map(edge => edge.outcome)).size !== step.transitions.length) throw new Error('Duplicate outcome')
  if (agentPolicy === 'pinned') step.pinned = selection(row.pinned)
  else if (row.pinned !== undefined) throw new Error('Unexpected pinned selection')
  if (row.differentFromStep !== undefined) step.differentFromStep = identifier(row.differentFromStep)
  if (reviewGate !== undefined) step.reviewGate = reviewGate
  if (row.timeoutMs !== undefined) step.timeoutMs = integer(row.timeoutMs, 1, 1_800_000)
  if (agentPolicy === 'human' && (step.differentFromStep || reviewGate === 'human_review')) throw new Error('Invalid human step configuration')
  return step
}
export function validateWorkflowTemplate(value: unknown): WorkflowTemplate {
  const row = fields(value, ['schemaVersion', 'id', 'name', 'description', 'builtin', 'entryStepId', 'maxTotalTurns', 'steps'])
  if (row.schemaVersion !== 1) throw new Error('Unsupported schema version')
  if (!Array.isArray(row.steps) || row.steps.length < 1 || row.steps.length > 30) throw new Error('Expected 1..30 steps')
  const steps = row.steps.map(readStep)
  const byId = new Map(steps.map(step => [step.id, step]))
  if (byId.size !== steps.length || byId.has(COMPLETE)) throw new Error('Duplicate or reserved step id')
  const entryStepId = identifier(row.entryStepId)
  if (!byId.has(entryStepId)) throw new Error('Invalid entry step')
  for (const step of steps) {
    if (step.differentFromStep !== undefined && (step.differentFromStep === step.id || !byId.has(step.differentFromStep) || byId.get(step.differentFromStep)?.agentPolicy === 'human')) throw new Error('Invalid comparison step')
    for (const edge of step.transitions) {
      if (edge.targetStepId === COMPLETE ? edge.isReturn : !byId.has(edge.targetStepId)) throw new Error('Invalid transition target')
    }
  }
  const visiting = new Set<string>()
  const done = new Map<string, boolean>()
  const reachesEnd = (id: string): boolean => {
    if (id === COMPLETE) return true
    if (visiting.has(id)) throw new Error('Cycles require an explicit limited return edge')
    if (done.has(id)) return done.get(id) === true
    visiting.add(id)
    let finishes = false
    for (const edge of byId.get(id)!.transitions) if (!edge.isReturn && reachesEnd(edge.targetStepId)) finishes = true
    visiting.delete(id)
    done.set(id, finishes)
    return finishes
  }
  if (!reachesEnd(entryStepId)) throw new Error('No reachable completion')
  for (const step of steps) reachesEnd(step.id)
  const canComplete = new Set([COMPLETE])
  for (let previous = 0; previous < canComplete.size;) {
    previous = canComplete.size
    for (const step of steps) if (step.transitions.some(edge => canComplete.has(edge.targetStepId))) canComplete.add(step.id)
  }
  if (canComplete.size !== steps.length + 1) throw new Error('Step cannot reach completion')
  const template: WorkflowTemplate = {
    schemaVersion: 1, id: identifier(row.id), name: text(row.name, 150, 'template name'),
    description: text(row.description, 2500, 'template description'), entryStepId, maxTotalTurns: integer(row.maxTotalTurns, 1, 200), steps,
  }
  if (row.builtin !== undefined) {
    if (typeof row.builtin !== 'boolean') throw new Error('Invalid builtin flag')
    template.builtin = row.builtin
  }
  return template
}

// Deliberately small YAML subset: no tags, anchors, aliases or flow maps.
function splitOutside(source: string, separator: string): string[] {
  let quote = ''; let start = 0
  const parts: string[] = []
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (quote === '"' && c === '\\') { i++; continue }
    if (quote === "'" && c === "'" && source[i + 1] === "'") { i++; continue }
    if (quote) { if (c === quote) quote = ''; continue }
    if ((c === '"' || c === "'") && (i === 0 || /[\s[:,]/u.test(source[i - 1]!))) quote = c
    else if (c === separator && (c !== '#' || i === 0 || /\s/u.test(source[i - 1]!))) {
      parts.push(source.slice(start, i)); start = i + 1
      if (c === '#') return parts
    }
  }
  if (quote) throw new Error('Unclosed YAML quote')
  parts.push(source.slice(start))
  return parts
}
function scalar(source: string, nested = false): unknown {
  if (source.startsWith('"')) return JSON.parse(source)
  if (source.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/u.test(source)) throw new Error('Invalid quoted YAML value')
    return source.slice(1, -1).replaceAll("''", "'")
  }
  if (source.startsWith('[') && source.endsWith(']') && !nested) {
    const inner = source.slice(1, -1).trim()
    return inner ? splitOutside(inner, ',').map(value => scalar(value.trim(), true)) : []
  }
  if (!source || /^[&*!>{}\[\]%@`]/u.test(source)) throw new Error('Unsupported YAML value')
  if (source === 'true' || source === 'false' || source === 'null') return JSON.parse(source)
  if (/^-?(?:0|[1-9]\d*)$/u.test(source)) return Number(source)
  return source
}
function readYaml(raw: string): unknown {
  const lines = raw.replace(/\r\n?/gu, '\n').split('\n')
  if (raw.endsWith('\n')) lines.pop()
  let i = 0
  const indent = (line: string) => /^ */u.exec(line)![0].length
  const clean = (line: string) => splitOutside(line.trim(), '#')[0]!.trimEnd()
  const skip = () => { while (i < lines.length && /^(?: *| *#.*)$/u.test(lines[i]!)) i++ }
  const parse = (width: number, depth: number): unknown => {
    if (depth > 20 || width > 120 || i >= lines.length) throw new Error('Invalid YAML nesting')
    const list = /^-(?: |$)/u.test(clean(lines[i]!))
    const out: unknown[] = []
    const row: Record<string, unknown> = Object.create(null)
    for (skip(); i < lines.length && indent(lines[i]!) === width; skip()) {
      const line = clean(lines[i]!)
      if (list) {
        if (!/^-(?: |$)/u.test(line)) throw new Error('Mixed YAML collection')
        const value = line.slice(1).trimStart()
        if (/^[A-Za-z][A-Za-z0-9_-]*:(?:\s|$)/u.test(value)) {
          lines[i] = ' '.repeat(width + 2) + lines[i]!.slice(width + 2)
          out.push(parse(width + 2, depth + 1))
        } else {
          i++
          if (value) out.push(scalar(value))
          else { skip(); if (i >= lines.length || indent(lines[i]!) <= width) throw new Error('Empty list item'); out.push(parse(indent(lines[i]!), depth + 1)) }
        }
      } else {
        const match = /^([A-Za-z][A-Za-z0-9_-]*):(?:\s+(.*)|$)/u.exec(line)
        if (!match) throw new Error(`Invalid YAML mapping at line ${i + 1}`)
        const key = match[1]!; const value = match[2] ?? ''
        if (Object.hasOwn(row, key)) throw new Error(`Duplicate YAML key: ${key}`)
        i++
        if (value === '|') {
          const block: string[] = []
          let blockWidth: number | undefined
          while (i < lines.length && (!lines[i]!.trim() || indent(lines[i]!) > width)) {
            const source = lines[i++]!
            if (source.trim()) blockWidth ??= indent(source)
            if (source.trim() && indent(source) < blockWidth!) throw new Error('Invalid YAML block indentation')
            block.push(source.trim() ? source.slice(blockWidth) : '')
          }
          row[key] = block.join('\n').replace(/\n*$/u, '\n')
        } else if (value) row[key] = scalar(value)
        else {
          skip()
          if (i >= lines.length || indent(lines[i]!) <= width) throw new Error('Missing YAML value')
          row[key] = parse(indent(lines[i]!), depth + 1)
        }
      }
    }
    return list ? out : row
  }
  skip()
  const result = parse(0, 0)
  if (i !== lines.length) throw new Error(`Unexpected YAML indentation at line ${i + 1}`)
  return result
}
export function parseWorkflowDocument(raw: string): WorkflowTemplate {
  if (raw.length > 512 * 1024) throw new Error('Workflow document is too large')
  let value: unknown
  try { value = JSON.parse(raw) } catch { value = readYaml(raw) }
  return validateWorkflowTemplate(value)
}
export function serializeWorkflowYaml(template: WorkflowTemplate): string {
  const emit = (value: object, width: number): string => Object.entries(value)
    .filter(([, child]) => child !== undefined)
    .map(([key, child]) => {
      const pad = ' '.repeat(width)
      if (Array.isArray(child)) return `${pad}${key}:\n${child.map((item: object) => `${pad}  -\n${emit(item, width + 4)}`).join('')}`
      if (typeof child === 'object' && child !== null) return `${pad}${key}:\n${emit(child, width + 2)}`
      return `${pad}${key}: ${JSON.stringify(child)}\n`
    }).join('')
  return emit(validateWorkflowTemplate(template), 0)
}
