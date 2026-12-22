import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export type Hit = { from: number; to: number }

export function findHits(doc: string | Node, query: string): Hit[] {
  if (!query) return []
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(literal, 'giu')
  const hits: Hit[] = []
  function scan(text: string, offset: number) {
    for (const match of text.matchAll(pattern)) {
      const from = offset + match.index
      hits.push({ from, to: from + match[0].length })
    }
  }
  if (typeof doc === 'string') {
    scan(doc, 0)
  } else {
    // Bold, links and other marks split text nodes without breaking a word.
    // A gap in document positions means an image, a break or a block boundary.
    let run = ''
    let start = 0
    doc.descendants((node, pos) => {
      if (!node.text) return
      if (start + run.length !== pos) {
        scan(run, start)
        start = pos
        run = ''
      }
      run += node.text
    })
    scan(run, start)
  }
  return hits
}

export function replaceHits(editor: Editor, source: HTMLTextAreaElement | null, hits: Hit[], value: string) {
  if (!hits.length) return
  if (source) {
    const text = source.value
    let end = hits[0].from
    let updated = ''
    for (const hit of hits) {
      updated += text.slice(end, hit.from) + value
      end = hit.to
    }
    source.setRangeText(updated, hits[0].from, end, 'end')
    source.dispatchEvent(new Event('input', { bubbles: true }))
  } else {
    // One undo step. Work backwards to keep positions stable and insert literal
    // text, never parsed HTML or Markdown, in the original surrounding marks.
    const tr = editor.state.tr.setStoredMarks(null)
    for (let i = hits.length - 1; i >= 0; --i) {
      tr.insertText(value, hits[i].from, hits[i].to)
    }
    editor.view.dispatch(tr)
  }
}

// The native editor selection is invisible while typing in the find box.
const current = new PluginKey<DecorationSet>('moyeFind')
export const findPlugin = new Plugin<DecorationSet>({
  key: current,
  state: {
    init: () => DecorationSet.empty,
    apply: (tr, previous) => tr.getMeta(current) ?? (tr.docChanged ? DecorationSet.empty : previous),
  },
  props: { decorations: state => current.getState(state) },
})

export function revealHit(editor: Editor, source: HTMLTextAreaElement | null, hit?: Hit) {
  if (source) {
    if (!hit || document.activeElement === source) return
    const previous = document.activeElement as HTMLElement | null
    source.focus({ preventScroll: true })
    source.setSelectionRange(hit.from, hit.to)
    previous?.focus({ preventScroll: true })
    return
  }
  if (editor.isFocused || editor.isDestroyed) return
  const tr = editor.state.tr
  if (hit) {
    tr.setSelection(TextSelection.create(tr.doc, hit.from, hit.to))
    const mark = Decoration.inline(hit.from, hit.to, { class: 'find-hit' })
    tr.setMeta(current, DecorationSet.create(tr.doc, [mark]))
  } else {
    tr.setMeta(current, DecorationSet.empty)
  }
  editor.view.dispatch(tr)
  editor.view.dom.querySelector('.find-hit')?.scrollIntoView?.({ block: 'center' })
}
