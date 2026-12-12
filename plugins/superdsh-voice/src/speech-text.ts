/** Pure Markdown-to-speech cleaning and sentence chunking helpers for superdsh-voice. */

import type { SessionEvent } from '@deepseek-ai/dsh-session'

export interface SpeakableTextOptions {
  readonly skipCodeBlocks?: boolean
  readonly codePlaceholder?: string
}

const DEFAULT_CODE_PLACEHOLDER = '代码片段。'

/**
 * Scan session events backwards to locate an assistant message by ID and return
 * its joined text blocks in original Markdown form.
 */
export function extractAssistantMessageMarkdown(
  events: readonly SessionEvent[],
  messageId: string,
): string | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined || event.type !== 'assistant/message') continue
    const data = event.data as {
      readonly message?: {
        readonly id?: unknown
        readonly content?: ReadonlyArray<{ readonly type?: unknown; readonly text?: unknown }>
      }
    } | undefined
    const message = data?.message
    if (message === undefined || message.id !== messageId || !Array.isArray(message.content)) continue
    const parts: string[] = []
    for (const block of message.content) {
      if (block.type === 'text' && typeof block.text === 'string') {
        parts.push(block.text)
      }
    }
    return parts.join('')
  }
  return undefined
}

/**
 * Convert Markdown reply text into clean spoken prose suitable for browser SpeechSynthesis.
 */
export function markdownToSpeakableText(
  markdown: string,
  options: SpeakableTextOptions = {},
): string {
  const skipCodeBlocks = options.skipCodeBlocks ?? true
  const placeholder = options.codePlaceholder ?? DEFAULT_CODE_PLACEHOLDER
  let text = markdown.replace(/\r\n?/gu, '\n')

  // Replace fenced code blocks first so inner symbols are not re-interpreted as Markdown.
  text = text.replace(/```[^\n`]*\n([\s\S]*?)```|~~~[^\n~]*\n([\s\S]*?)~~~/gu, (_match, backtickBody, tildeBody) => {
    if (skipCodeBlocks) return `\n${placeholder}\n`
    const inner = typeof backtickBody === 'string' ? backtickBody : (tildeBody ?? '')
    return `\n${inner}\n`
  })

  // Block math formulas ($$ ... $$) add raw LaTeX noise if read verbatim; keep inline text short.
  text = text.replace(/\$\$[\s\S]+?\$\$/gu, ' ')
  text = text.replace(/\$([^$\n]+?)\$/gu, '$1')

  // Images -> alt text if present; Markdown links -> label only; bare URLs -> stripped.
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/gu, (_m, alt: string) => alt.trim())
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
  text = text.replace(/https?:\/\/[^\s)<>]+/gu, ' ')

  // Inline code backticks -> keep content.
  text = text.replace(/`+([^`]+)`+/gu, '$1')

  // Strip HTML comments and tags cleanly.
  text = text.replace(/<!--[\s\S]*?-->/gu, ' ')
  text = text.replace(/<\/?[a-zA-Z][^>\n]*>/gu, ' ')

  // Markdown table divider rows and column pipes.
  text = text.replace(/^[ \t]*\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+[ \t]*:?-{0,}:?[ \t]*$/gmu, '')
  text = text.replace(/^[ \t]*\|/gmu, '').replace(/\|[ \t]*$/gmu, '')
  text = text.replace(/[ \t]*\|[ \t]*/gu, '，')

  // Headings, blockquotes, horizontal rules, and list bullets.
  text = text.replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gmu, '')
  text = text.replace(/^[ \t]*#{1,6}[ \t]+/gmu, '')
  text = text.replace(/^[ \t]*>[ \t]?/gmu, '')
  text = text.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gmu, '')

  // Emphasis and strikethrough markers.
  text = text.replace(/\*\*|__|~~|[*_]/gu, '')

  // Collapse middle-dot separators just in case incoming text contains them, and normalize spacing.
  text = text.replace(/\u00b7/gu, ' ')
  text = text.replace(/[ \t]+/gu, ' ')
  text = text.replace(/[ \t]*\n[ \t]*/gu, '\n')
  text = text.replace(/\n{2,}/gu, '\n')

  return text.trim()
}

function hardSplitSegment(segment: string, maxChars: number): string[] {
  const out: string[] = []
  let start = 0
  while (start < segment.length) {
    let end = Math.min(start + maxChars, segment.length)
    if (end < segment.length) {
      // Prefer splitting near a comma or space inside the window.
      let cut = -1
      for (let i = end; i > start + Math.floor(maxChars * 0.45); i -= 1) {
        const ch = segment[i - 1]
        if (ch === '，' || ch === ',' || ch === '、' || ch === ' ' || ch === ':') {
          cut = i
          break
        }
      }
      if (cut > start) end = cut
    }
    const slice = segment.slice(start, end).trim()
    if (slice !== '') out.push(slice)
    start = end
  }
  return out
}

/**
 * Split speakable text into bounded sentence chunks so browser `speechSynthesis`
 * remains responsive and supports pause/stop/progress tracking across long replies.
 */
export function splitSpeechChunks(text: string, maxChars = 220): string[] {
  const normalized = text.trim()
  if (normalized === '') return []
  const limit = Math.max(20, Math.trunc(maxChars))
  const lines = normalized.split(/\n+/u).map(line => line.trim()).filter(Boolean)
  const sentences: string[] = []

  for (const line of lines) {
    const matches = line.match(/[^。！？.!?；;]+[。！？.!?；;]*/gu)
    if (matches === null) {
      sentences.push(line)
    } else {
      for (const piece of matches) {
        const trimmed = piece.trim()
        if (trimmed !== '') sentences.push(trimmed)
      }
    }
  }

  const chunks: string[] = []
  let buffer = ''

  const flush = (): void => {
    if (buffer !== '') {
      chunks.push(buffer)
      buffer = ''
    }
  }

  for (const sentence of sentences) {
    if (sentence.length > limit) {
      flush()
      chunks.push(...hardSplitSegment(sentence, limit))
      continue
    }
    if (buffer === '') {
      buffer = sentence
    } else if (buffer.length + 1 + sentence.length <= limit) {
      buffer = `${buffer} ${sentence}`
    } else {
      flush()
      buffer = sentence
    }
  }
  flush()

  return chunks
}
