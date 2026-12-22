import { Node, type Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

// A text block keeps TeX editable with normal cursor, IME and undo behavior.
// The code flag tells both ProseMirror and Markdown to preserve literal text.
export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  parseHTML: () => [{ tag: 'div[data-type="mathBlock"]', preserveWhitespace: 'full' }],
  renderHTML: () => ['div', { class: 'math-block', 'data-type': 'mathBlock' }, 0],
  markdownTokenizer: {
    name: 'mathBlock',
    level: 'block',
    start: source => source.search(/^\$\$[ \t]*$/m),
    tokenize(source) {
      const open = /^\$\$[ \t]*\n/.exec(source)
      if (!open) return
      const body = source.slice(open[0].length)
      const close = /^\$\$[ \t]*$/m.exec(body)
      if (!close) return
      return {
        type: 'mathBlock',
        raw: source.slice(0, open[0].length + close.index + close[0].length),
        text: body.slice(0, close.index).replace(/\n$/, ''),
      }
    },
  },
  parseMarkdown(token, helpers) {
    const text = token.text ? [helpers.createTextNode(token.text)] : []
    return helpers.createNode('mathBlock', undefined, text)
  },
  renderMarkdown(node, helpers) {
    return `$$\n${helpers.renderChildren(node.content ?? [])}\n$$`
  },
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parent.type !== this.type || $from.parent.content.size) return false
        return editor.commands.setParagraph()
      },
      ArrowDown: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parent.type !== this.type || $from.pos !== $from.end()) return false
        if ($from.after() !== editor.state.doc.content.size) return false
        return editor.commands.exitCode()
      },
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.pos !== $from.end()) return false
        const text = $from.parent.textContent
        if ($from.depth === 1 && $from.parent.type.name === 'paragraph' && text === '$$') {
          return editor.chain().deleteRange({ from: $from.start(), to: $from.pos }).setNode(this.name).run()
        }
        if ($from.parent.type !== this.type) return false
        // Finish the block with a second Enter or by typing the closing fence.
        const end = /(?:\n|^)\$\$$|\n$/.exec(text)
        if (!end) return false
        return editor.chain().deleteRange({ from: $from.pos - end[0].length, to: $from.pos }).exitCode().run()
      },
    }
  },
})

export function insertMathBlock(editor: Editor): boolean {
  const { state } = editor
  const { $from, $to, from, to } = state.selection
  // Preserve nested lists, images, tables and existing code blocks.
  if ($from.depth !== 1 || $to.depth !== 1 || $from.parent.type.spec.code || $to.parent.type.spec.code) return false
  let plain = true
  state.doc.nodesBetween(from, to, node => {
    if (node.type.spec.code || (!node.isText && !node.isTextblock && node.type.name !== 'hardBreak')) plain = false
  })
  if (!plain) return false
  const text = state.doc.textBetween(from, to, '\n', '\n')
  if (/^\$\$[ \t]*$/m.test(text)) return false
  const block = state.schema.nodes.mathBlock.create(null, text ? state.schema.text(text) : null)
  const tr = state.tr.replaceSelectionWith(block)
  let cursor = 0
  tr.doc.forEach((node, offset) => {
    if (node === block) cursor = offset + 1 + text.length
  })
  if (!cursor) return false
  tr.setSelection(TextSelection.create(tr.doc, cursor))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}
