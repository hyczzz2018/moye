// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { insertMathBlock, makeExtensions, prefersSource } from '../src/markdown'

let editor: Editor

function open(content: string) {
  editor = new Editor({ extensions: makeExtensions(), content, contentType: 'markdown' })
  return editor.view.dom
}

function press(key: string) {
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

afterEach(() => editor?.destroy())

function roundTrip() {
  const original = editor.getJSON()
  const markdown = editor.getMarkdown()
  expect(prefersSource(markdown)).toBe(false)
  editor.commands.setContent(markdown, { contentType: 'markdown', errorOnInvalidContent: true })
  editor.state.doc.check()
  expect(editor.getJSON()).toEqual(original)
  return markdown
}

describe('underline', () => {
  it('toggles a selection using Typora underline syntax', () => {
    const dom = open('文字强调。')
    editor.chain().setTextSelection({ from: 3, to: 5 }).toggleUnderline().run()
    expect(dom.querySelector('u')?.textContent).toBe('强调')
    expect(roundTrip()).toBe('文字<u>强调</u>。')
    editor.chain().setTextSelection({ from: 3, to: 5 }).toggleUnderline().run()
    expect(editor.getMarkdown()).toBe('文字强调。')
  })

  it('accepts the default Ctrl+U shortcut in the editor', () => {
    const dom = open('下划线')
    editor.commands.setTextSelection({ from: 1, to: 4 })
    dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true }))
    expect(roundTrip()).toBe('<u>下划线</u>')
  })

  it('supports multiple underlines mixed with bold and italic', () => {
    const dom = open('前<u>第一段 **粗体** 和 *斜体*</u>后，<u>第二段</u>')
    const text = Array.from(dom.querySelectorAll('u'), node => node.textContent).join('')
    expect(text).toBe('第一段 粗体 和 斜体第二段')
    roundTrip()
  })

  it.each(['<u>不完整', '</u>', '<u>\n文字\n</u>', '<u style="color:red">字</u>',
    '<u><script>1</script></u>', '<u>$x$</u>', '<u>`a`</u>', '<u>![图](file.png)</u>'])(
    'keeps unsupported inline content in source mode: %s', text => expect(prefersSource(text)).toBe(true))
})

describe('math blocks', () => {
  it('preserves TeX whitespace, backslashes and literal HTML without creating executable DOM', () => {
    const body = '\\begin{aligned}\n  x_1 &< y^2 \\\\\n  y &= \\frac{1}{2}  \n\\end{aligned}\n\n<script>test()</script>'
    const input = `前一段\n\n$$\n${body}\n$$\n\n后一段`
    expect(prefersSource(input)).toBe(false)
    const dom = open(input)
    expect(dom.querySelector('script')).toBeNull()
    expect(dom.querySelector('.math-block')?.textContent).toBe(body)
    expect(roundTrip()).toBe(input)
  })

  it('accepts CRLF documents and adjacent formulas', () => {
    const input = '$$\r\nx < y\r\n$$\r\n$$\r\na^2 + b^2\r\n$$'
    expect(prefersSource(input)).toBe(false)
    expect(open(input).querySelectorAll('.math-block')).toHaveLength(2)
    roundTrip()
  })

  it.each([['', 1], ['文字', 1], ['文字', 2], ['文字', 3]] as const)(
    'inserts into %s at %d with caret inside and supports undo', (input, pos) => {
      open(input)
      editor.commands.setTextSelection(pos)
      const before = editor.getJSON()
      expect(insertMathBlock(editor)).toBe(true)
      expect(editor.isActive('mathBlock')).toBe(true)
      expect(editor.getMarkdown()).toContain('$$\n\n$$')
      editor.commands.undo()
      expect(editor.getJSON()).toEqual(before)
    })

  it('converts selected text and retains the surrounding paragraph text', () => {
    open('前x^2后')
    editor.commands.setTextSelection({ from: 2, to: 5 })
    expect(insertMathBlock(editor)).toBe(true)
    expect(editor.isActive('mathBlock')).toBe(true)
    editor.commands.insertContent(' + 1')
    expect(roundTrip()).toBe('前\n\n$$\nx^2 + 1\n$$\n\n后')
  })

  it('allows leaving a formula at the end of a document', () => {
    open('$$\nx\n$$')
    editor.commands.setTextSelection(2)
    expect(editor.isActive('mathBlock')).toBe(true)
    press('ArrowDown')
    expect(editor.isActive('paragraph')).toBe(true)
  })

  it.each(['', '$$'])('supports typing $$ followed by Enter and closing with %s', close => {
    open('$$')
    editor.commands.setTextSelection(3)
    press('Enter')
    expect(editor.isActive('mathBlock')).toBe(true)
    editor.commands.insertContent('a^2')
    press('Enter')
    if (close) editor.commands.insertContent(close)
    press('Enter')
    expect(editor.isActive('paragraph')).toBe(true)
    editor.commands.insertContent('正文')
    expect(roundTrip()).toBe('$$\na^2\n$$\n\n正文')
  })

  it('does not drop images when the selection cannot become math', () => {
    const source = '前![图](image.png)后'
    open(source)
    editor.commands.setTextSelection({ from: 1, to: 4 })
    expect(insertMathBlock(editor)).toBe(false)
    expect(editor.getMarkdown()).toBe(source)
  })

  it.each(['$$\na', '$$a$$', '$x$', '  $$\na\n  $$', '$$\na\n$$ 后续',
    '> 引用\n$$\nx\n$$', '- 列表\n$$\nx\n$$', 'a|b\n---|---\n$$\nx\n$$',
    '$$\nx\n$$\n\n$unsupported$', '\\(x\\)', '\\begin{equation}'])(
    'keeps unsupported formulas in source mode: %s', text => expect(prefersSource(text)).toBe(true))
})
