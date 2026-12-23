import { Editor } from '@tiptap/core'
import { afterEach, expect, it, vi } from 'vitest'
import { makeExtensions } from '../src/markdown'
import { richText } from '../src/document'
import type { DiagramResult } from '../src/diagramRenderer'
import { requestDiagram } from '../src/diagramQueue'

vi.mock('../src/diagramQueue', () => ({ requestDiagram: vi.fn() }))
const cancel = vi.fn()
const result: DiagramResult = { svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>内容</text></svg>', width: 220, height: 100 }
let editor: Editor
function open(content: string) {
  vi.useFakeTimers()
  vi.mocked(requestDiagram).mockImplementation((_request, done) => {
    done(result)
    return cancel
  })
  editor = new Editor({ extensions: makeExtensions(), content, contentType: 'markdown' })
  vi.advanceTimersByTime(300)
  return editor.view.dom
}
afterEach(() => {
  editor?.destroy()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('keeps preview markup out of Markdown, history and the document model', () => {
  const input = '~~~mermaid\nflowchart LR\nA[开始] --> B[结束]\n~~~\n\n正文\n'
  const dom = open(input)
  const original = { node: editor.state.doc, text: input }
  const pre = dom.querySelector('pre')!
  expect(pre.hidden).toBe(true)
  expect(dom.querySelector('img')?.src).toMatch(/^data:image\/svg\+xml/)
  expect(dom.querySelector('.diagram-canvas svg')).toBeNull()
  expect(editor.can().undo()).toBe(false)
  editor.commands.setTextSelection(3)
  expect(pre.hidden).toBe(false)
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  expect(pre.hidden).toBe(true)
  expect(richText(editor, original)).toBe(input)
  expect(editor.getMarkdown()).toContain('A[开始] --> B[结束]')
  expect(editor.getMarkdown()).not.toContain('<svg')
})

it('preserves legacy syntax after editing other text and keeps JS highlighting', () => {
  const input = '~~~flow\nst=>start: 开始\ne=>end: 结束\nst->e\n~~~\n\n~~~js\nconst x = 1\n~~~\n\n文'
  const dom = open(input)
  expect(dom.querySelectorAll('.diagram')).toHaveLength(1)
  expect(dom.querySelector('.language-js .hljs-keyword')?.textContent).toBe('const')
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, '字')
  expect(editor.getMarkdown()).toBe(input.replaceAll('~~~', '```') + '字')
  expect(requestDiagram).toHaveBeenCalledTimes(1)
})

it('coalesces edits, displays syntax errors as plain text and recovers', () => {
  const dom = open('~~~mermaid\ngraph LR\nA-->B\n~~~')
  vi.mocked(requestDiagram).mockImplementationOnce((_request, done) => {
    done({ error: '<b>语法错误</b>' })
    return cancel
  })
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, '--')
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, '>')
  vi.advanceTimersByTime(300)
  expect(requestDiagram).toHaveBeenCalledTimes(2)
  expect(cancel).toHaveBeenCalled()
  expect(dom.querySelector('pre')?.hidden).toBe(false)
  expect(dom.querySelector('.diagram-preview b')).toBeNull()
  expect(dom.querySelector('[role=status]')?.textContent).toContain('语法错误')
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, 'C')
  vi.advanceTimersByTime(300)
  expect(dom.querySelector('.diagram.has-error')).toBeNull()
  expect(dom.querySelector('img')?.hidden).toBe(false)
  expect(editor.getMarkdown()).toContain('A-->B-->C')
})

it('pastes a complete fenced diagram as one code block and leaves ordinary pastes alone', () => {
  const dom = open('')
  const paste = (text: string, plain = false) => {
    const clipboardData = { getData: (type: string) => type === 'text/plain' ? text : '' }
    return editor.view.someProp('handlePaste', handler =>
      handler(editor.view, { clipboardData } as ClipboardEvent, editor.state.selection.content(), plain))
  }
  expect(paste('~~~js\nconst x = 1\n~~~')).toBeFalsy()
  expect(paste('~~~mermaid\ngraph TD\n A-->B\n~~~', true)).toBeFalsy()
  expect(paste('~~~mermaid\r\ngraph TD\r\n A-->B\r\n~~~')).toBeTruthy()
  expect(dom.querySelectorAll('.diagram')).toHaveLength(1)
  expect(editor.state.doc.firstChild?.textContent).toBe('graph TD\n A-->B')
  expect(paste('~~~flow\nA-->B\n~~~')).toBeFalsy()
})

function diagramControls(dom: HTMLElement) {
  const canvas = dom.querySelector<HTMLElement>('.diagram-canvas')!
  Object.defineProperties(canvas, { clientWidth: { value: 700 }, clientHeight: { value: 300 } })
  const image = canvas.querySelector('img')!
  const button = (title: string) => dom.querySelector<HTMLButtonElement>('button[title="' + title + '"]')!
  button('重置视图').click()
  return { canvas, image, button }
}

it('zooms and pans each diagram independently without changing Markdown or history', () => {
  const input = '~~~mermaid\ngraph LR\nA-->B\n~~~\n\n~~~flow\na=>start: 开始\n~~~'
  const dom = open(input)
  const original = { node: editor.state.doc, text: input }
  const [first, second] = Array.from(dom.querySelectorAll<HTMLElement>('.diagram'), diagramControls)
  expect(first.image.style.width).toBe('220px')
  first.button('放大图表').click()
  expect(first.image.style.width).toBe('275px')
  for (const direction of ['左', '上', '右', '下']) {
    const previous = first.image.style.transform
    first.button('向' + direction + '移动').click()
    expect(first.image.style.transform).not.toBe(previous)
  }
  expect(second.image.style.width).toBe('220px')
  second.button('缩小图表').click()
  expect(second.image.style.width).toBe('176px')
  first.button('重置视图').click()
  expect(first.image.style.width).toBe('220px')
  expect(first.image.style.transform).toContain('translate(0px, 0px)')
  expect(requestDiagram).toHaveBeenCalledTimes(2)
  expect(editor.can().undo()).toBe(false)
  expect(richText(editor, original)).toBe(input)
})

it('leaves page scrolling alone and zooms around the pointer with Ctrl or Command', () => {
  const { canvas, image, button } = diagramControls(open('~~~flowchart\nA-->B\n~~~'))
  const wheel = (options: WheelEventInit) => canvas.dispatchEvent(new WheelEvent('wheel', {
    cancelable: true, clientX: 25, clientY: 50, deltaY: -100, ...options,
  }))
  expect(wheel({})).toBe(true)
  expect(image.style.width).toBe('220px')
  expect(wheel({ ctrlKey: true })).toBe(false)
  expect(parseFloat(image.style.width)).toBeGreaterThan(220)
  expect(image.style.transform).not.toContain('translate(0px, 0px)')
  expect(wheel({ metaKey: true, deltaY: 100 })).toBe(false)
  expect(parseFloat(image.style.width)).toBeCloseTo(220)
  for (const title of ['放大图表', '缩小图表']) {
    for (let i = 0; i < 30; i++) button(title).click()
    expect(button(title).disabled).toBe(true)
  }
  button('重置视图').click()
  expect(image.style.width).toBe('220px')
})

it('copies only the current chart source, including recent edits', () => {
  const dom = open('~~~mermaid\ngraph TD\nA-->B\n~~~')
  const { button } = diagramControls(dom)
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, '-->C')
  const setData = vi.fn()
  const copy = () => {
    const event = new Event('copy', { cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { setData } })
    document.dispatchEvent(event)
  }
  Object.defineProperty(document, 'execCommand', { configurable: true, value: copy })
  try {
    button('复制图表源码').click()
    expect(setData).toHaveBeenCalledWith('text/plain', 'graph TD\nA-->B-->C')
  } finally { Reflect.deleteProperty(document, 'execCommand') }
})
