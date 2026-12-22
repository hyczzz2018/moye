import type { Node } from '@tiptap/pm/model'
import type { Editor } from '@tiptap/core'
import { prefersSource } from './markdown'

export type Heading = { title: string; level: number; pos: number }

export function outline(doc: Node | string) {
  const items: Heading[] = []
  if (typeof doc === 'string') {
    let fence = ''
    for (const line of doc.matchAll(/^.*$/gm)) {
      const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line[0])
      if (delimiter) {
        if (!fence) fence = delimiter[1]
        else if (delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = ''
      }
      if (fence) continue
      const match = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line[0])
      if (match) items.push({ title: match[2], level: match[1].length, pos: line.index })
    }
  } else {
    doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.textContent.trim()) {
        items.push({ title: node.textContent, level: node.attrs.level, pos: pos + 1 })
      }
    })
  }
  return items
}

export function wordCount(text: string) {
  return text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\p{N}]+(?:['’-][\p{Script=Latin}\p{N}]+)*|[\p{L}\p{M}]/gu)?.length ?? 0
}

// If the editor's document has not changed, keep the user's original spelling,
// spacing, list markers and trailing line breaks byte-for-byte (after EOL decoding).
export function richText(editor: Editor, original: { node: Node; text: string }) {
  if (original.node.eq(editor.state.doc)) return original.text
  const value = editor.getMarkdown()
  return value && original.text.endsWith('\n') && !value.endsWith('\n') ? value + '\n' : value
}

export function sourceFirst(path: string, text: string) {
  return /\.txt$/i.test(path) || text.length > 500000 || prefersSource(text)
}
