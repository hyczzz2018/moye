import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Editor } from '@tiptap/core'
import { afterEach, expect, it, vi } from 'vitest'
import { makeExtensions } from '../src/markdown'
import { TableControls } from '../src/TableControls'

let editor: Editor
let root: ReturnType<typeof createRoot>
afterEach(() => {
  act(() => root.unmount())
  editor.destroy()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

function setup(width: number, content = '| 地点 | 时间 |\n| --- | --- |\n| 桥西 | 06:00 |\n\n正文') {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const scroll = document.createElement('div')
  scroll.className = 'scroll'
  const tools = document.createElement('div')
  document.body.append(scroll, tools)
  editor = new Editor({
    element: scroll, extensions: makeExtensions(), contentType: 'markdown',
    content,
    editorProps: { handleScrollToSelection: () => true },
  })
  Object.defineProperty(scroll, 'clientHeight', { value: 500 })
  scroll.getBoundingClientRect = () => new DOMRect(0, 110, width + 60, 500)
  const wrapper = scroll.querySelector('.tableWrapper')!
  wrapper.getBoundingClientRect = () => new DOMRect(30, 190, width, 90)
  const target = scroll.querySelector('td')!
  target.getBoundingClientRect = () => new DOMRect(30, 235, width / 2, 45)
  root = createRoot(tools)
  act(() => root.render(<TableControls editor={editor} />))
  act(() => { editor.commands.setTextSelection(editor.view.posAtDOM(target.querySelector('p')!, 0)) })
  return { scroll, tools }
}

it('anchors plus buttons to the cell boundaries and removes them on leaving the table', () => {
  const { scroll, tools } = setup(500)
  const row = tools.querySelector<HTMLButtonElement>('.table-add.insert-row')!
  const column = tools.querySelector<HTMLButtonElement>('.table-add.insert-column')!
  expect(row.style.top).toBe('159px')
  expect(column.style.left).toBe('269px')
  expect(tools.querySelector('.table-strip [title="列居中"]')).not.toBeNull()
  act(() => row.click())
  expect(scroll.querySelectorAll('tr')).toHaveLength(3)
  act(() => { editor.commands.setTextSelection(editor.state.doc.content.size - 1) })
  expect(tools.querySelector('.table-controls')).toBeNull()
})

it('keeps alignment and insertion accessible from the side menu on narrow tables', () => {
  const { scroll, tools } = setup(240)
  expect(tools.querySelector('.table-strip [title="列居中"]')).toBeNull()
  act(() => tools.querySelector<HTMLButtonElement>('[aria-label="更多表格操作"]')!.click())
  expect(tools.querySelector('.popover [title="列居中"]')).not.toBeNull()
  act(() => tools.querySelector<HTMLButtonElement>('.popover .insert-column')!.click())
  expect(scroll.querySelectorAll('th')).toHaveLength(3)
})

it('uses the side menu for a quoted table so the preceding paragraph remains visible', () => {
  const { tools } = setup(500, '前面的段落\n\n> | 地点 | 时间 |\n> | --- | --- |\n> | 桥西 | 06:00 |')
  expect(tools.querySelector('.table-strip')?.getAttribute('data-compact')).toBe('true')
  expect(tools.querySelector('.table-add.insert-row')).not.toBeNull()
})
