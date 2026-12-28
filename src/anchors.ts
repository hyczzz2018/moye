import type { EditorView } from '@tiptap/pm/view'
import { Node } from '@tiptap/core'
import { Plugin, TextSelection } from '@tiptap/pm/state'

// Recognize only an empty, named anchor on its own line. Never insert the
// user's tag as HTML or assign a global ID: tabs can use the same anchor.
const anchor = /^ {0,3}<a[ \t]+(?:id|name)[ \t]*=[ \t]*(["'])([\p{L}\p{N}\p{M}_.:-]+)\1[ \t]*>[ \t]*<\/a>[ \t]*(?=\n|$)/iu

export function isAnchorLine(line: string) {
  return anchor.test(line)
}

export function isFragment(href: string) {
  return /^#[^\s<>"']+$/.test(href)
}

export function jumpToAnchor(view: EditorView, href: string) {
  let label: string
  try { label = decodeURIComponent(href.slice(1)) } catch { return false }
  const { doc } = view.state
  let pos: number | undefined
  doc.descendants((node, index) => {
    if (pos !== undefined) return false
    if (node.type.name === 'markdownAnchor' && node.attrs.label === label) {
      pos = index + node.nodeSize
    }
  })
  if (pos !== undefined) {
    const selection = TextSelection.near(doc.resolve(pos))
    view.dispatch(view.state.tr.setSelection(selection))
    view.focus()
    const target = view.nodeDOM(pos)
    if (target instanceof Element) target.scrollIntoView?.({ block: 'start' })
  }
  return pos !== undefined
}

export const MarkdownAnchor = Node.create({
  name: 'markdownAnchor',
  group: 'block',
  atom: true,
  addAttributes() {
    return { label: { default: '' }, source: { default: '' } }
  },
  parseHTML() {
    return [{
      tag: 'div[data-md-anchor]',
      getAttrs: element => {
        const source = element.getAttribute('data-md-anchor') ?? ''
        const match = anchor.exec(source)
        return match && match[0] === source ? { label: match[2], source } : false
      },
    }]
  },
  renderHTML({ node }) {
    return ['div', { class: 'markdown-anchor', 'data-md-anchor': node.attrs.source,
      title: '文档锚点 #' + node.attrs.label }, '#' + node.attrs.label]
  },
  markdownTokenizer: {
    name: 'markdownAnchor',
    level: 'block',
    start: src => src.search(/^ {0,3}<a[ \t]/im),
    tokenize(src) {
      const match = anchor.exec(src)
      if (!match) return
      const source = match[0]
      return { type: 'markdownAnchor', raw: source + (src[source.length] === '\n' ? '\n' : ''), text: source }
    },
  },
  parseMarkdown(token, helpers) {
    const source = token.text ?? ''
    return helpers.createNode('markdownAnchor', { label: anchor.exec(source)?.[2], source })
  },
  renderMarkdown(node) {
    return node.attrs?.source ?? ''
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleDOMEvents: {
          click(view, event) {
            if (!(event.target instanceof Element)) return false
            const href = event.target.closest('a')?.getAttribute('href')
            if (!href || !isFragment(href)) return false
            event.preventDefault()
            jumpToAnchor(view, href)
            return true
          },
        },
      },
    })]
  },
})
