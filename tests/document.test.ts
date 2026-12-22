import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { makeExtensions } from '../src/markdown'
import { outline, richText, sourceFirst, wordCount } from '../src/document'
import sample from './sample-zh.md?raw'

describe('document editing', () => {
  it('recognises the Chinese sample written by the native host', () => {
    const editor = new Editor({ extensions: makeExtensions(), content: sample, contentType: 'markdown' })
    expect(editor.view.dom.querySelector('h1 strong')?.textContent).toBe('中文')
    expect(outline(editor.state.doc)).toEqual([{ title: '一页中文笔记', level: 1, pos: 1 }])
    expect(wordCount(editor.getText())).toBe(18)
    editor.destroy()
  })

  it('returns the original spelling and whitespace until rich content really changes', () => {
    const text = '标题\n===\n\n*   中文\n\n'
    const editor = new Editor({ extensions: makeExtensions(), content: text, contentType: 'markdown' })
    const initial = { node: editor.state.doc, text }
    expect(richText(editor, initial)).toBe(text)
    editor.commands.insertContent('新')
    expect(richText(editor, initial)).toContain('新标题')
    expect(richText(editor, initial)).toMatch(/\n$/)
    editor.commands.undo()
    expect(richText(editor, initial)).toBe(text)
    editor.destroy()
  })

  it('keeps source outline offsets and skips nested code examples', () => {
    const text = '# 文章\n\n````md\n```\n# 示例\n```\n````\n\n## 结尾 ##'
    expect(outline(text)).toEqual([
      { title: '文章', level: 1, pos: 0 },
      { title: '结尾', level: 2, pos: text.indexOf('## 结尾') },
    ])
    expect(sourceFirst('note.txt', text)).toBe(true)
    expect(sourceFirst('note.md', text)).toBe(false)
    expect(sourceFirst('large.md', '字'.repeat(500001))).toBe(true)
  })
})
