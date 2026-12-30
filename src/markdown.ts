import { destinationFor } from './links'
import { mod } from './files'
import { StarterKit } from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { Paragraph } from '@tiptap/extension-paragraph'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableKit, renderTableToMarkdown } from '@tiptap/extension-table'
import { Image } from '@tiptap/extension-image'
import { Link } from '@tiptap/extension-link'
import { Placeholder } from '@tiptap/extension-placeholder'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { Plugin } from '@tiptap/pm/state'
import { createLowlight } from 'lowlight'
import bash from 'highlight.js/lib/languages/bash'
import go from 'highlight.js/lib/languages/go'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import plaintext from 'highlight.js/lib/languages/plaintext'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import { MathBlock } from './marks'
import { codeBlockView } from './diagramView'
import { diagramKind } from './diagrams'
import { isAnchorLine, MarkdownAnchor } from './anchors'
import { tableInsert, tableInsertHistory } from './tableCommands'

export { insertMathBlock } from './marks'

const lowlight = createLowlight({ bash, go, java, javascript, json, python, sql, typescript, plaintext })
// Avoid running every programming language detector on each diagram edit.
lowlight.registerAlias('plaintext', ['mermaid', 'mmd', 'flow', 'flowchart'])

// CommonMark requires angle brackets for destinations containing spaces.
function destination(path = '', title = '') {
  const escaped = path.replace(/[\\<>]/g, '\\$&')
  const url = /[\s()<>]/.test(path) ? `<${escaped}>` : escaped
  return title ? `${url} "${title.replace(/["\\]/g, '\\$&')}"` : url
}

const MarkdownLink = Link.extend({
  renderHTML({ HTMLAttributes }) {
    const { href, title } = HTMLAttributes
    if (!destinationFor(href)) return ['a', { href: '', title: '不支持此链接' }, 0]
    const action = href.startsWith('#') ? '单击跳转' : mod + ' + 单击打开'
    return ['a', { href, title: [title, href, action].filter(Boolean).join(' · ') }, 0]
  },
  renderMarkdown(node, helpers) {
    return `[${helpers.renderChildren(node)}](${destination(node.attrs?.href, node.attrs?.title)})`
  },
}).configure({
  openOnClick: false,
  autolink: false,
  markdownLinks: true,
  defaultProtocol: 'https',
  isAllowedUri: href => !!destinationFor(href),
})

// Tiptap normally unwraps a lone Markdown image into a block. Inline images must
// always stay inside the paragraph, even when the rest of the line is empty.
const InlineParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    const tokens = token.tokens ?? []
    const blank = tokens.length === 1 && ['&nbsp;', '\u00a0'].includes(tokens[0].raw ?? '')
    return helpers.createNode('paragraph', undefined, blank ? [] : helpers.parseInline(tokens))
  },
})

const MarkdownImage = Image.extend({
  renderMarkdown(node) {
    const alt = String(node.attrs?.alt ?? '').replace(/[\[\]\\]/g, '\\$&')
    return `![${alt}](${destination(node.attrs?.src, node.attrs?.title)})`
  },
  renderHTML({ HTMLAttributes }) {
    const { src, alt, title } = HTMLAttributes
    if (/^https:\/\//i.test(src) || /^data:image\/(?:png|gif|jpe?g|webp|avif);base64,/i.test(src)) {
      return ['img', { src, alt, title, loading: 'lazy', referrerpolicy: 'no-referrer' }]
    }
    // Preserve the source in ProseMirror without requesting local files,
    // arbitrary protocols or external sites through protocol-relative URLs.
    return ['span', { class: 'image-placeholder', role: 'img', title: src }, `[图片 · ${alt || '未加载'}]`]
  },
}).configure({ inline: true, allowBase64: true })

const MarkdownCodeBlock = CodeBlockLowlight.extend({
  addNodeView() { return codeBlockView },
  addProseMirrorPlugins() {
    const editor = this.editor
    return [new Plugin({
      props: {
        handlePaste(view, event, _slice, forcedPlain) {
          if (forcedPlain) return false
          const { $from, $to } = view.state.selection
          if (!$from.sameParent($to) || $from.depth !== 1 || $from.parent.type.name !== 'paragraph') return false
          const text = event.clipboardData?.getData('text/plain').trim().replace(/\r\n?/g, '\n')
          if (!text || !editor.markdown || !/^(`{3,}|~{3,})[ \t]*(?:mermaid|mmd|flowchart|flow)\b[^\n]*\n[\s\S]*\n\1$/i.test(text)) return false
          const blocks = editor.markdown.parse(text).content
          if (!blocks?.length || !blocks.every(n => n.type === 'codeBlock' && diagramKind(n.attrs?.language))) return false
          return editor.commands.insertContent(blocks)
        },
      },
    }), ...(this.parent?.() ?? [])]
  },
  parseMarkdown(token, helpers) {
    const content = token.text ? [helpers.createTextNode(token.text)] : []
    return helpers.createNode('codeBlock', { language: token.lang || null }, content)
  },
  renderMarkdown(node, helpers) {
    const text = helpers.renderChildren(node.content ?? [])
    // Markdown examples inside a code block may themselves contain fences.
    let length = 3
    for (const run of text.matchAll(/`{3,}/g)) length = Math.max(length, run[0].length + 1)
    const fence = '`'.repeat(length)
    return [fence + (node.attrs?.language ?? ''), text, fence].join('\n')
  },
}).configure({ lowlight, enableTabIndentation: true, tabSize: 2 })

// The document serializer already separates blocks. The extra outer newlines
// from the table renderer otherwise create blank paragraphs between tables.
const MarkdownTable = Table.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      addRowAfter: () => tableInsert('row'),
      addRowBefore: () => tableInsert('row', true),
      addColumnAfter: () => tableInsert('column'),
      addColumnBefore: () => tableInsert('column', true),
    }
  },
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), tableInsertHistory()]
  },
  renderMarkdown(node, helpers) {
    return renderTableToMarkdown(node, helpers).trim()
  },
})

export function makeExtensions() {
  return [
    StarterKit.configure({
      paragraph: false,
      codeBlock: false,
      // Moving the cursor in a file ending with a list must not modify it.
      trailingNode: false,
      link: false,
    }),
    InlineParagraph,
    MarkdownAnchor,
    MarkdownCodeBlock,
    MathBlock,
    MarkdownImage,
    MarkdownLink,
    TaskList,
    TaskItem.configure({ nested: true }),
    MarkdownTable,
    TableKit.configure({ table: false }),
    Placeholder.configure({
      placeholder: ({ editor, node }) =>
        node.type.name === 'mathBlock' ? '输入 LaTeX 公式…' : editor.isEmpty ? '开始写作…' : '',
    }),
    Markdown,
  ]
}

// Start in source mode for constructs that a round trip through the rich
// editor could discard. Code examples are literal text, not document syntax.
export function prefersSource(text: string): boolean {
  return sourceIssueLine(text) !== 0
}

// Marked treats a table immediately following a list item as part of the
// list paragraph unless a blank line separates the two blocks. Users often
// write this common Markdown form without the blank line. Add the separator
// only for the rich-editor parse so the source text remains byte-for-byte
// unchanged and can still be restored when switching back to source mode.
export function normalizeMarkdownTables(text: string): string {
  const lines = text.split(/\r?\n/)
  const divider = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?\s*$/
  const listItem = /^\s*(?:[-+*]|\d+[.)])\s+\S/
  const tableHeader = /^\s*\|?\s*[^\r\n|]+\s*\|.+\|?\s*$/
  for (let index = 1; index + 1 < lines.length; index++) {
    if (!lines[index - 1].trim() || !listItem.test(lines[index - 1])) continue
    if (tableHeader.test(lines[index]) && divider.test(lines[index + 1])) {
      lines.splice(index, 0, '')
      index++
    }
  }
  return lines.join(text.includes('\r\n') ? '\r\n' : '\n')
}

export function sourceIssueLine(text: string): number {
  if (/^\uFEFF?(---|\+\+\+)[ \t]*\r?\n(?:[\s\S]*\n)?(?:\1|\.\.\.)[ \t]*(?:\r?\n|$)/.test(text)) return 1
  let fence = ''
  let math = 0
  let inContainer = false
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!fence && /^\$\$[ \t]*$/.test(line)) {
      // A quote, table or list may consume following lines as its own body.
      if (inContainer) return index + 1
      math = math ? 0 : index + 1
      continue
    }
    if (math) continue
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = ''
      continue
    }
    if (marker) {
      fence = marker[1]
      inContainer = false
      continue
    }
    if (!line.trim()) inContainer = false
    if (isAnchorLine(line) && !inContainer) continue
    if (/^\s*(?:>|(?:[-*+]|\d+[.)])\s)/.test(line) || line.includes('|')) inContainer = true
    // The table serializer emits <br> for multiline cells. Only allow plain
    // break tags and continue checking the surrounding text for unsafe HTML.
    const content = line.replace(/`[^`]+`/g, '\u0000').replace(/\\\[\s*\\\]/g, '\u0000')
      .replace(/\]\(<[^<>]*>/g, '](')
      .replace(/<u>([^<]+)<\/u>/gi, (tag, body: string, index: number, source: string) =>
        source[index - 1] === '\\' || /\u0000|!\[/.test(body) || !body.trim() ? tag : body)
    if (
      // A standalone HTML line can consume the Markdown block following it.
      /^ {0,3}<br[ \t]*\/?>[ \t]*$/i.test(content) ||
      /<(?:[!?]|\/?[a-z][\w-]*(?=[\s/>]|$))/i.test(content.replace(/<br[ \t]*\/?>/gi, '')) ||
      /^\s*(?:\[[^\]]+\]:|:::)/.test(content) ||
      /\[\^|\[\[|\[!\[/.test(content) ||
      /(?:^|[^\\])\$(?:\$|(?=\S)[^$]*?[^\s$\\]\$(?!\d))/.test(content) ||
      /\\(?:\[|\(|begin\{)/.test(content)
    ) return index + 1
  }
  return math
}
