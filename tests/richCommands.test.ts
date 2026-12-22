// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { CellSelection } from '@tiptap/pm/tables'
import { afterEach, describe, expect, it } from 'vitest'
import { makeExtensions } from '../src/markdown'
import { richCommand, selectionMarkdown } from '../src/richCommands'

let editor: Editor

function open(content: string) {
  editor = new Editor({
    extensions: makeExtensions(), content, contentType: 'markdown',
    editorProps: { handleScrollToSelection: () => true },
  })
}

function run(command: string) {
  expect(richCommand(editor, command), command).toBe(true)
  editor.state.doc.check()
}

function at(text: string, offset = 0) {
  let found = -1
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.text?.includes(text)) found = pos + node.text.indexOf(text)
  })
  expect(found).toBeGreaterThan(0)
  editor.commands.setTextSelection(found + offset)
}

function selected() {
  const { doc, selection: { from, to } } = editor.state
  return doc.textBetween(from, to, '\n')
}

afterEach(() => editor?.destroy())

describe('block shortcuts', () => {
  it('chooses levels, returns to plain text and steps through heading boundaries', () => {
    open('段落')
    for (let i = 1; i <= 6; ++i) {
      run('heading' + i)
      expect(editor.getMarkdown()).toBe('#'.repeat(i) + ' 段落')
    }
    run('headingDown')
    expect(editor.getMarkdown()).toBe('段落')
    run('headingUp')
    run('headingUp')
    expect(editor.getMarkdown()).toBe('# 段落')
    run('headingDown')
    expect(editor.getMarkdown()).toBe('## 段落')
    run('headingUp')
    expect(editor.getMarkdown()).toBe('# 段落')
    run('paragraph')
    expect(editor.getMarkdown()).toBe('段落')
  })

  it.each([
    ['quote', '> 文本'], ['fence', '```\n文本\n```'], ['ordered', '1. 文本'], ['bullet', '- 文本'],
  ])('toggles %s without losing the text', (command, markdown) => {
    open('文本')
    run(command)
    expect(editor.getMarkdown()).toBe(markdown)
    run(command)
    expect(editor.getMarkdown()).toBe('文本')
  })

  it.each(['- ', '1. ', '- [x] '])('nests and lifts items starting with %s', marker => {
    open(marker + '甲\n' + marker + '乙')
    const initial = editor.getMarkdown()
    at('乙')
    run('indent')
    expect(editor.getMarkdown()).toContain('\n  ')
    run('outdent')
    expect(editor.getMarkdown()).toBe(initial)
  })

  it('indents code by whole lines preserving the selected text and the fence language', () => {
    open('```js\none\ntwo\nthree\n```')
    editor.commands.setTextSelection({ from: 2, to: 9 })
    run('indent')
    expect(editor.getMarkdown()).toBe('```js\n  one\n  two\nthree\n```')
    run('outdent')
    expect(editor.getMarkdown()).toBe('```js\none\ntwo\nthree\n```')
    expect(selected()).toBe('ne\ntwo\n')
  })
})

describe('inline shortcuts', () => {
  it.each([
    ['bold', '**中**'], ['italic', '*中*'], ['underline', '<u>中</u>'],
    ['strike', '~~中~~'], ['code', '`中`'],
  ])('applies and clears %s only on the selected text', (command, markdown) => {
    open('前中后')
    editor.commands.setTextSelection({ from: 2, to: 3 })
    run(command)
    expect(selectionMarkdown(editor)).toBe(markdown)
    run('clear')
    expect(editor.getMarkdown()).toBe('前中后')
  })

  it('selects a mark range, then copies it with the file serializer', () => {
    open('# 普通 **强调文本**，结束')
    at('强调', 1)
    expect(selectionMarkdown(editor)).toBe('')
    run('selectScope')
    expect(selected()).toBe('强调文本')
    expect(selectionMarkdown(editor)).toBe('**强调文本**')
    run('selectLine')
    expect(selectionMarkdown(editor)).toBe('# 普通 **强调文本**，结束')
  })

  it('uses word boundaries across marks and keeps image offsets intact', () => {
    open('前 ![图](local.png) **rich**text 结尾')
    at('rich', 2)
    run('selectWord')
    expect(selected()).toBe('richtext')
    expect(selectionMarkdown(editor)).toBe('**rich**text')
    run('deleteWord')
    expect(editor.getMarkdown()).toBe('前 ![图](local.png)  结尾')
    expect(editor.commands.undo()).toBe(true)
    expect(editor.getMarkdown()).toContain('**rich**text')
  })

  it('deletes only the preceding word, including trailing spaces', () => {
    open('开始 test   结尾')
    at('结尾')
    run('deleteWord')
    expect(editor.getMarkdown()).toBe('开始 结尾')
  })

  it('selects one code line even when the code block has multiple lines', () => {
    open('```js\none\na < b\ntwo\n```')
    at('a < b', 2)
    run('selectLine')
    expect(selectionMarkdown(editor)).toBe('a < b')
  })
})

describe('tables and document navigation', () => {
  it('creates a 3 by 3 table and rejects nested insertion', () => {
    open('')
    run('table')
    expect(editor.view.dom.querySelectorAll('tr')).toHaveLength(3)
    expect(editor.view.dom.querySelectorAll('th')).toHaveLength(3)
    expect(richCommand(editor, 'table')).toBe(false)
  })

  it('selects a cell or table row, copies it, and deletes only the row', () => {
    open('| 任务 | 状态 |\n| --- | --- |\n| 草稿 | **完成** |\n| 复核 | 待定 |')
    at('草稿')
    run('selectScope')
    expect(editor.state.selection).toBeInstanceOf(CellSelection)
    expect(selectionMarkdown(editor)).toBe('草稿')
    run('selectLine')
    expect((editor.state.selection as CellSelection).isRowSelection()).toBe(true)
    const markdown = selectionMarkdown(editor)
    expect(markdown).toContain('草稿')
    expect(markdown).toContain('**完成**')
    expect(markdown).not.toContain('复核')
    run('deleteRow')
    expect(editor.getMarkdown()).not.toContain('草稿')
    expect(editor.getMarkdown()).toContain('复核')
  })

  it('keeps the document intact while jumping, and cannot delete a row outside a table', () => {
    open('首段\n\n- 末段')
    const before = editor.getMarkdown()
    run('bottom')
    expect(editor.state.selection.$head.parentOffset).toBe(2)
    run('selectLine')
    run('jumpSelection')
    expect(selected()).toBe('末段')
    run('top')
    expect(editor.state.selection.from).toBe(1)
    expect(richCommand(editor, 'deleteRow')).toBe(false)
    expect(richCommand(editor, 'unknown')).toBe(false)
    editor.commands.selectAll()
    expect(selectionMarkdown(editor)).toBe(before)
    expect(editor.getMarkdown()).toBe(before)
  })
})
