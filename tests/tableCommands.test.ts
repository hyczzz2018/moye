// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { makeExtensions } from '../src/markdown'
import { alignColumn, currentCell, insertTablePart, revealTableCell } from '../src/tableCommands'

let editor: Editor
function open(content = '正文\n\n| 地点 | 时间 |\n| --- | ---: |\n| 桥西 | 06:00 |\n| 武林门 | 09:00 |') {
  editor = new Editor({
    extensions: makeExtensions(), content, contentType: 'markdown',
    editorProps: { handleScrollToSelection: () => true },
  })
  return editor.view.dom.querySelector('table')!
}
function select(cell: HTMLTableCellElement) {
  const pos = editor.view.posAtDOM(cell.querySelector('p')!, 0)
  editor.commands.setTextSelection(pos)
  return pos
}
function roundTrip() {
  const json = editor.getJSON()
  editor.commands.setContent(editor.getMarkdown(), { contentType: 'markdown' })
  editor.state.doc.check()
  expect(editor.getJSON()).toEqual(json)
}
afterEach(() => editor.destroy())

describe('inline table tools', () => {
  it('reveals offscreen destinations in a wide table without moving visible cells', () => {
    const table = open()
    const wrapper = table.closest('.tableWrapper')!
    Object.defineProperties(wrapper, { scrollWidth: { value: 700 }, clientWidth: { value: 400 } })
    wrapper.getBoundingClientRect = () => new DOMRect(40, 0, 400, 90)
    const target = table.rows[1].cells[0]
    select(target)
    wrapper.scrollLeft = 240
    target.getBoundingClientRect = () => new DOMRect(-80, 45, 80, 45)
    revealTableCell(editor)
    expect(wrapper.scrollLeft).toBe(119)
    target.getBoundingClientRect = () => new DOMRect(110, 45, 80, 45)
    revealTableCell(editor)
    expect(wrapper.scrollLeft).toBe(119)
    target.getBoundingClientRect = () => new DOMRect(420, 45, 80, 45)
    revealTableCell(editor)
    expect(wrapper.scrollLeft).toBe(180)
  })

  it('leaves the original spelling and history intact on a redundant left alignment', () => {
    const table = open()
    select(table.rows[2].cells[0])
    const initial = editor.state.doc
    alignColumn(editor, 'left')
    expect(editor.state.doc).toBe(initial)
    expect(editor.can().undo()).toBe(false)
  })

  it.each(['row', 'column'] as const)('keeps the caret in the new %s across undoing typing and redoing insertion', axis => {
    const table = open()
    const origin = select(table.rows[1].cells[0])
    const initial = editor.state.doc
    insertTablePart(editor, axis)
    const inserted = editor.state.doc
    const target = editor.state.selection.head
    editor.commands.insertContent('起点')
    expect(editor.commands.undo()).toBe(true)
    expect(editor.state.doc.eq(inserted)).toBe(true)
    expect(editor.commands.undo()).toBe(true)
    expect(editor.state.doc.eq(initial)).toBe(true)
    expect(editor.state.selection.head).toBe(origin)
    expect(editor.commands.redo()).toBe(true)
    expect(editor.state.selection.head).toBe(target)
    editor.commands.insertContent('改写')
    expect(table.rows[axis === 'row' ? 2 : 1].cells[axis === 'row' ? 0 : 1].textContent).toBe('改写')
    expect(table.rows[table.rows.length - 1].cells[0].textContent).toBe('武林门')
    roundTrip()
  })

  it('inherits alignment through toolbar commands and keeps Tab moving to the next row', () => {
    const table = open()
    const pos = select(table.rows[2].cells[1])
    alignColumn(editor, 'center')
    expect(editor.chain().addRowAfter().run()).toBe(true)
    expect(editor.state.selection.head).toBe(pos)
    expect(table.rows[3].cells[1].style.textAlign).toBe('center')
    select(table.rows[3].cells[1])
    // Tiptap's Tab binding appends a row, then moves to the first cell.
    expect(editor.can().addRowAfter()).toBe(true)
    expect(editor.chain().addRowAfter().goToNextCell().run()).toBe(true)
    expect(table.rows[4].cells[1].style.textAlign).toBe('center')
    editor.commands.insertContent('起点')
    expect(table.rows[4].cells[0].textContent).toBe('起点')
    expect(editor.commands.undo()).toBe(true)
    expect(table.rows[4].cells[0].textContent).toBe('')
    roundTrip()
  })

  it('formats a whole column, keeping the selection, unrelated cells, and Markdown alignment', () => {
    const table = open()
    const pos = select(table.rows[1].cells[0])
    alignColumn(editor, 'center')
    expect(editor.state.selection.head).toEqual(pos)
    expect(editor.getMarkdown()).toMatch(/:---+: \| ---+:/)
    for (const row of table.rows) {
      expect(row.cells[0].style.textAlign).toBe('center')
      expect(row.cells[1].style.textAlign).toBe('right')
    }
    expect(editor.commands.undo()).toBe(true)
    expect(table.rows[0].cells[0].style.textAlign).toBe('')
    expect(editor.commands.redo()).toBe(true)
    roundTrip()
  })

  it.each([true, false])('inserts a row, copying alignment and moving the caret into the first new cell (before=%s)', before => {
    const table = open()
    select(table.rows[1].cells[1])
    const original = editor.getMarkdown()
    insertTablePart(editor, 'row', before)
    const row = table.rows[before ? 1 : 2]
    expect(table.rows).toHaveLength(4)
    expect(row.cells[1].style.textAlign).toBe('right')
    expect(editor.state.selection.head).toBe(editor.view.posAtDOM(row.cells[0].querySelector('p')!, 0))
    expect(editor.commands.undo()).toBe(true)
    expect(editor.getMarkdown()).toBe(original)
    expect(editor.commands.redo()).toBe(true)
    editor.commands.insertContent('小河直街')
    expect(table.rows[before ? 1 : 2].cells[0].textContent).toBe('小河直街')
    roundTrip()
  })

  it.each([true, false])('inserts a column at the selected row, preserving the header (before=%s)', before => {
    const table = open()
    select(table.rows[2].cells[0])
    insertTablePart(editor, 'column', before)
    editor.commands.insertContent('回程')
    expect(table.querySelectorAll('th')).toHaveLength(3)
    expect(table.rows[2].cells[before ? 0 : 1].textContent).toBe('回程')
    roundTrip()
  })

  it('keeps a single header row intact and refuses to insert above it', () => {
    const table = open('| 地点 |\n| :---: |')
    select(table.rows[0].cells[0])
    insertTablePart(editor, 'row', true)
    expect(table.rows).toHaveLength(1)
    insertTablePart(editor, 'column')
    expect(table.querySelectorAll('th')).toHaveLength(2)
    select(table.rows[0].cells[0])
    expect(editor.commands.addColumnBefore()).toBe(true)
    expect(table.querySelectorAll('th')).toHaveLength(3)
    insertTablePart(editor, 'row')
    expect(table.querySelectorAll('td')).toHaveLength(3)
    roundTrip()
  })

  it('does not show or apply single-cell controls in prose or across multiple cells', () => {
    const table = open()
    const original = editor.getMarkdown()
    expect(currentCell(editor)).toBeNull()
    insertTablePart(editor, 'row')
    const positions = [...table.rows[1].cells].map(cell => editor.view.posAtDOM(cell, 0) - 1)
    editor.commands.setCellSelection({ anchorCell: positions[0], headCell: positions[1] })
    expect(currentCell(editor)).toBeNull()
    alignColumn(editor, 'left')
    insertTablePart(editor, 'column')
    expect(editor.getMarkdown()).toBe(original)
  })
})
