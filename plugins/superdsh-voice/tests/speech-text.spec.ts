import { describe, expect, it } from 'vitest'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { extractAssistantMessageMarkdown, markdownToSpeakableText, splitSpeechChunks } from '../src/speech-text.ts'
import { en, zh } from '../src/client/locales.ts'

describe('markdownToSpeakableText', () => {
  it('replaces fenced code blocks with brief cue by default and strips Markdown syntax', () => {
    const md = [
      '# 架构说明',
      '',
      '查看 [详细文档](https://example.com/docs) 或 `config.json` 文件：',
      '',
      '```ts',
      'const secret = "ignored";',
      'console.log(secret);',
      '```',
      '',
      '- **重点一**：支持语音输入。',
      '> 引用内容 https://raw.example.com/file.txt',
      '',
      '| 模块 | 状态 |',
      '| :--- | :--- |',
      '| 语音 | 就绪 |',
    ].join('\n')

    const clean = markdownToSpeakableText(md, { skipCodeBlocks: true })
    expect(clean).toContain('架构说明')
    expect(clean).toContain('查看 详细文档 或 config.json 文件：')
    expect(clean).toContain('代码片段。')
    expect(clean).not.toContain('console.log')
    expect(clean).not.toContain('https://')
    expect(clean).not.toContain('**')
    expect(clean).not.toContain(':---')
    expect(clean).toContain('语音，就绪')
  })

  it('retains fenced code body without backticks when skipCodeBlocks is false', () => {
    const md = '示例：\n```js\nhelloWorld()\n```\n结束。'
    const clean = markdownToSpeakableText(md, { skipCodeBlocks: false })
    expect(clean).toContain('helloWorld()')
    expect(clean).not.toContain('代码片段')
    expect(clean).not.toContain('```')
  })
})

describe('splitSpeechChunks', () => {
  it('splits along Chinese and English sentence boundaries within maxChars', () => {
    const text = '第一句话完成。第二句话接着说！Third sentence ends here? 第四句继续；第五句收尾。'
    const chunks = splitSpeechChunks(text, 28)
    expect(chunks.length).toBeGreaterThanOrEqual(2)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(28)
    }
    expect(chunks.join(' ')).toContain('第一句话完成。')
    expect(chunks.join(' ')).toContain('第五句收尾。')
  })

  it('hard-splits long unbroken segments safely and handles empty input', () => {
    expect(splitSpeechChunks('   \n\t  ')).toEqual([])
    const longLine = 'A'.repeat(130)
    const chunks = splitSpeechChunks(longLine, 50)
    expect(chunks).toEqual(['A'.repeat(50), 'A'.repeat(50), 'A'.repeat(30)])
  })
})

describe('extractAssistantMessageMarkdown', () => {
  it('extracts and joins text blocks from matching assistant/message event', () => {
    const events = [
      {
        seq: 1,
        time: 1000,
        type: 'assistant/message',
        data: {
          message: {
            id: 'msg-1',
            content: [{ type: 'text', text: '旧消息' }],
          },
        },
      },
      {
        seq: 2,
        time: 2000,
        type: 'assistant/message',
        data: {
          message: {
            id: 'msg-2',
            content: [
              { type: 'reasoning', text: '内部思考' },
              { type: 'text', text: '第一段。' },
              { type: 'text', text: '第二段。' },
            ],
          },
        },
      },
    ] as unknown as SessionEvent[]

    expect(extractAssistantMessageMarkdown(events, 'msg-2')).toBe('第一段。第二段。')
    expect(extractAssistantMessageMarkdown(events, 'missing')).toBeUndefined()
  })
})

describe('voice locale dictionaries audit', () => {
  it('keeps zh and en keys aligned, uses single braces, and contains zero middle dots', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
    for (const dict of [zh, en]) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value, `middle dot found in ${key}`).not.toContain('\u00b7')
        expect(value, `double-brace placeholder found in ${key}`).not.toMatch(/\{\{|\}\}/u)
      }
    }
  })
})
