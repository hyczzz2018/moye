import { getMarkRange, type Editor, type Range } from '@tiptap/core'
import type {} from '@tiptap/markdown'
import type { ResolvedPos } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import { CellSelection, isInTable, selectionCell } from '@tiptap/pm/tables'

const levels = [1, 2, 3, 4, 5, 6] as const
const words = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh', { granularity: 'word' })
  : undefined

// Text node offsets in ProseMirror count UTF-16 code units. Keep a single
// placeholder for each inline atom so offsets after an image still line up.
function blockText(pos: ResolvedPos): string {
  return pos.parent.textBetween(0, pos.parent.content.size, '', node =>
    node.type.name === 'hardBreak' ? '\n' : '\ufffc')
}

function lineAt(text: string, offset: number): Range {
  const to = text.indexOf('\n', offset)
  return { from: text.slice(0, offset).lastIndexOf('\n') + 1, to: to < 0 ? text.length : to }
}

function wordAt(text: string, offset: number): Range | undefined {
  const part = words?.segment(text).containing(offset)
  if (part) return { from: part.index, to: part.index + part.segment.length }
  // Some older WebKitGTK builds lack Intl.Segmenter.
  for (const match of text.matchAll(/[\p{L}\p{M}\p{N}_]+|[ \t]+|./gu)) {
    const to = match.index + match[0].length
    if (to > offset) return { from: match.index, to }
  }
}

function changeWord(editor: Editor, remove: boolean): boolean {
  const { $head, empty } = editor.state.selection
  if (remove && !empty) return editor.commands.deleteSelection()
  if (!$head.parent.isTextblock) return false
  const text = blockText($head)
  const offset = $head.parentOffset
  const start = $head.start()
  if (remove) {
    if (!offset) return false
    const before = text.slice(0, offset).replace(/[ \t]+$/, '')
    const word = wordAt(before, before.length - 1)
    const from = before.endsWith('\n') && before.length < offset ? before.length : word?.from ?? 0
    return editor.commands.deleteRange({ from: start + from, to: start + offset })
  }
  const at = offset > 0 && (!text[offset] || /\s/.test(text[offset])) ? offset - 1 : offset
  const word = wordAt(text, at)
  return !!word && editor.commands.setTextSelection({ from: start + word.from, to: start + word.to })
}

function selectRange(editor: Editor, line: boolean): boolean {
  const { state } = editor
  const { $head } = state.selection
  if (isInTable(state)) {
    const cell = selectionCell(state)
    const selection = line ? CellSelection.rowSelection(cell) : new CellSelection(cell)
    editor.view.dispatch(state.tr.setSelection(selection).scrollIntoView())
    return true
  }
  if (!$head.parent.isTextblock) return false
  if (!line) {
    // Select the innermost marked span, including adjacent nodes that carry
    // the same mark alongside additional formatting.
    const spans = $head.marks().map(mark => getMarkRange($head, mark.type, mark.attrs))
      .filter((span): span is Range => !!span)
      .sort((a, b) => (a.to - a.from) - (b.to - b.from))
    if (spans.length) return editor.commands.setTextSelection(spans[0])
    return editor.commands.setTextSelection({ from: $head.start(), to: $head.end() })
  }
  const range = lineAt(blockText($head), $head.parentOffset)
  return editor.commands.setTextSelection({ from: $head.start() + range.from, to: $head.start() + range.to })
}

function indent(editor: Editor, increase: boolean): boolean {
  const { state, commands } = editor
  const { $from, $to } = state.selection
  if ($from.parent.type.name === 'codeBlock' && $from.sameParent($to)) {
    const text = $from.parent.textContent
    const first = lineAt(text, $from.parentOffset).from
    const last = Math.max($from.parentOffset, $to.parentOffset - 1)
    const tr = state.tr
    // Let ProseMirror map both ends of the original selection through edits.
    for (let i = first; i <= last; i++) {
      if (i !== first && text[i - 1] !== '\n') continue
      const pos = tr.mapping.map($from.start() + i)
      if (increase) tr.insertText('  ', pos)
      else {
        const width = text.startsWith('  ', i) ? 2 : /[ \t]/.test(text[i] ?? '') ? 1 : 0
        if (width) tr.delete(pos, pos + width)
      }
    }
    if (tr.docChanged) editor.view.dispatch(tr.scrollIntoView())
    return true
  }
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name
    if (name === 'taskItem' || name === 'listItem') {
      return increase ? commands.sinkListItem(name) : commands.liftListItem(name)
    }
    if (name === 'blockquote') return increase ? commands.wrapIn('blockquote') : commands.lift('blockquote')
  }
  return false
}

/** Serialize the selection with the same mark and block renderers as file saves. */
export function selectionMarkdown(editor: Editor): string {
  const { selection, doc } = editor.state
  const { $from, $to, from, to } = selection
  if (selection.empty) return ''
  if (!editor.markdown) return doc.textBetween(from, to, '\n')
  let content = selection.content().content
  if (selection instanceof CellSelection) {
    if (selection.ranges.length === 1) content = $from.parent.content
    else if (content.firstChild?.type.name === 'tableRow') {
      return editor.markdown.serialize({ type: 'table', content: content.toJSON() })
    }
  } else if ($from.sameParent($to) && $from.parent.isTextblock &&
      (from !== $from.start() || to !== $to.end() || isInTable(editor.state))) {
    // A partial heading/quote or text inside one cell is an inline fragment.
    if ($from.parent.type.spec.code) return doc.textBetween(from, to)
    return editor.markdown.serialize({ type: 'paragraph', content: doc.slice(from, to).content.toJSON() })
  }
  return editor.markdown.serialize({ type: 'doc', content: content.toJSON() })
}

export function richCommand(editor: Editor, command: string): boolean {
  if (editor.isDestroyed) return false
  const { commands, state } = editor
  const { selection } = state
  if (/^heading[1-6]$/.test(command)) {
    const level = levels[Number(command.at(-1)) - 1]
    return commands.toggleHeading({ level })
  }
  switch (command) {
    case 'headingUp':
    case 'headingDown': {
      const current = Number(editor.getAttributes('heading').level || 0)
      if (command === 'headingUp') {
        return current === 1 || commands.setHeading({ level: levels[Math.max(0, current - 2)] })
      }
      return current === 6 ? commands.setParagraph() : commands.setHeading({ level: levels[current] })
    }
    case 'paragraph': return editor.isActive('paragraph') || commands.setParagraph()
    case 'table': return !isInTable(state) && commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    case 'fence': return commands.toggleCodeBlock()
    case 'quote': return commands.toggleBlockquote()
    case 'ordered': return commands.toggleOrderedList()
    case 'bullet': return commands.toggleBulletList()
    case 'indent': return indent(editor, true)
    case 'outdent': return indent(editor, false)
    case 'bold': return commands.toggleBold()
    case 'italic': return commands.toggleItalic()
    case 'underline': return !!state.schema.marks.underline && commands.toggleMark('underline')
    case 'code': return commands.toggleCode()
    case 'strike': return commands.toggleStrike()
    case 'clear':
      if (!selection.empty) return commands.unsetAllMarks()
      editor.view.dispatch(state.tr.setStoredMarks([]))
      return true
    case 'selectLine': return selectRange(editor, true)
    case 'selectScope': return selectRange(editor, false)
    case 'selectWord': return changeWord(editor, false)
    case 'deleteWord': return changeWord(editor, true)
    case 'deleteRow': return isInTable(state) && commands.deleteRow()
    case 'jumpSelection': return commands.scrollIntoView()
    case 'top':
    case 'bottom': {
      const edge = command === 'top' ? Selection.atStart(state.doc) : Selection.atEnd(state.doc)
      editor.view.dispatch(state.tr.setSelection(edge).scrollIntoView())
      return true
    }
    default: return false
  }
}
