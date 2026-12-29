import type { Command, Editor } from '@tiptap/core'
import { closeHistory, isHistoryTransaction } from '@tiptap/pm/history'
import type { Node } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { addColumn, addRow, cellAround, CellSelection, isInTable, selectedRect, TableMap } from '@tiptap/pm/tables'
import { ReplaceStep } from '@tiptap/pm/transform'

// A drag across multiple cells should keep ProseMirror's selection UI. Never
// interpret it as a request to insert or delete the row at just one end.
export function currentCell(editor: Editor) {
  const selection = editor.state.selection
  const cell = selection instanceof CellSelection ? selection.$headCell : cellAround(selection.$head)
  const anchor = selection instanceof CellSelection ? selection.$anchorCell : cellAround(selection.$anchor)
  if (!cell || cell.pos !== anchor?.pos) return null
  return {
    pos: cell.pos, align: cell.nodeAfter!.attrs.align ?? 'left',
    header: cell.nodeAfter!.type.name === 'tableHeader', onlyColumn: cell.parent.childCount === 1,
  }
}

// Wide tables scroll independently. History restores the document's vertical
// position, so only pan the table if the destination cell is out of view.
export function revealTableCell(editor: Editor) {
  const cell = currentCell(editor)
  if (!cell) return
  const element = editor.view.nodeDOM(cell.pos)
  if (!(element instanceof HTMLTableCellElement)) return
  const wrapper = element.closest('.tableWrapper')
  if (!wrapper || wrapper.scrollWidth <= wrapper.clientWidth) return
  const bounds = wrapper.getBoundingClientRect()
  const rect = element.getBoundingClientRect()
  if (rect.left < bounds.left) wrapper.scrollLeft += rect.left - bounds.left - 1
  else if (rect.right > bounds.right) wrapper.scrollLeft += rect.right - bounds.right + 1
}

export function alignColumn(editor: Editor, align: 'left' | 'center' | 'right') {
  if (!currentCell(editor)) return
  const { state, view } = editor
  const { left, tableStart, table, map } = selectedRect(state)
  const tr = closeHistory(state.tr)
  // Markdown stores alignment once per column. Keep the header and every
  // body cell in sync without replacing the user's text selection.
  for (let row = 0; row < map.height; row++) {
    const offset = map.map[row * map.width + left]
    // An unmarked Markdown column is already left aligned.
    if ((table.nodeAt(offset)?.attrs.align ?? 'left') !== align) tr.setNodeAttribute(tableStart + offset, 'align', align)
  }
  if (tr.docChanged) view.dispatch(tr)
  view.focus()
}

export function tableInsertHistory() {
  // After two undos, history can infer the redo caret from the end of a
  // deleted row, landing in the next row. A whole node is reused in the
  // inverse step's slice. Remember the caret only for its history lifetime.
  const offsets = new WeakMap<Node, number>()
  return new Plugin({
    appendTransaction(transactions, old, state) {
      // Keep the structural change separate from typing, including after Tab.
      if (transactions.some(tr => tr.getMeta('moyeTableInsert'))) return closeHistory(state.tr)
      const tr = transactions.find(isHistoryTransaction)
      if (!tr || !old.selection.empty || !state.selection.empty) return
      let pos = old.selection.head
      for (const [i, step] of tr.steps.entries()) {
        const caret = pos
        pos = tr.mapping.maps[i].map(pos)
        if (!(step instanceof ReplaceStep)) continue
        const { from, to, slice } = step
        if (!slice.size && from < caret && caret < to) {
          const node = tr.docs[i].nodeAt(from)
          if (node?.nodeSize === to - from && ['tableRow', 'tableCell', 'tableHeader'].includes(node.type.name)) {
            offsets.set(node, caret - from)
          }
        } else if (from === to && slice.content.childCount === 1) {
          const offset = offsets.get(slice.content.firstChild!)
          if (offset === undefined) continue
          const target = tr.mapping.slice(i + 1).map(from + offset)
          if (target !== state.selection.head) return state.tr.setSelection(TextSelection.near(state.doc.resolve(target)))
        }
      }
    },
  })
}

type Axis = 'row' | 'column'

// The toolbar and Tab retain their own cursor movement. Inline + buttons
// immediately position the caret in the inserted row or column.
export function tableInsert(axis: Axis, before = false, move = false): Command {
  return ({ state, dispatch, tr }) => {
    if (!isInTable(state)) return false
    const rect = selectedRect(state)
    if (axis === 'row' && before && rect.top === 0) return false
    if (!dispatch) return true
    const { tableStart } = rect
    const row = axis === 'column' || before ? rect.top : rect.bottom
    const col = axis === 'row' ? 0 : before ? rect.left : rect.right
    closeHistory(tr).setMeta('moyeTableInsert', true)
    if (axis === 'row') addRow(tr, rect, row)
    else addColumn(tr, rect, col)

    const table = tr.doc.nodeAt(tableStart - 1)!
    const map = TableMap.get(table)
    if (axis === 'row') {
      // ProseMirror creates plain cells. Copy alignment from the header.
      for (let i = 0; i < map.width; i++) {
        const align = table.nodeAt(map.map[i])?.attrs.align
        if (align) tr.setNodeAttribute(tableStart + map.map[row * map.width + i], 'align', align)
      }
    } else if (map.height === 1 && rect.table.firstChild?.firstChild?.type === state.schema.nodes.tableHeader) {
      // In a header-only table, ProseMirror may create a td at the outer edge.
      tr.setNodeMarkup(tableStart + map.map[col], state.schema.nodes.tableHeader)
    }
    if (move) {
      const pos = tableStart + map.map[row * map.width + col]
      tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))).scrollIntoView()
    }
    return true
  }
}

export function insertTablePart(editor: Editor, axis: Axis, before = false) {
  if (currentCell(editor) && editor.commands.command(tableInsert(axis, before, true))) editor.view.focus()
}
