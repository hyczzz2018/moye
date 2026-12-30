import type { ReadingPlace } from './links'
import type { Node } from '@tiptap/pm/model'

export type Direction = 'back' | 'forward'

function same(a: ReadingPlace | undefined, b: ReadingPlace) {
  return a?.id === b.id && a.source === b.source && a.pos === b.pos &&
    Math.abs(a.top - b.top) < 1 && (a.left ?? 0) === (b.left ?? 0)
}

// A window owns one timeline, including untitled tabs. Traversal moves an
// entry between stacks without recording a new departure or clearing redo.
export class CursorHistory {
  private back: ReadingPlace[] = []
  private forward: ReadingPlace[] = []
  private listeners = new Set<() => void>()

  // Only the active navigation controls need to recheck availability. Caret
  // remapping on each keystroke doesn't change which directions are available.
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  peek(direction: Direction, open: (id: number) => boolean): Readonly<ReadingPlace> | undefined {
    const stack = this[direction]
    for (let i = stack.length - 1; i >= 0; i--) {
      if (open(stack[i].id)) return stack[i]
    }
  }

  remember(place: ReadingPlace) {
    this.forward.length = 0
    if (!same(this.back.at(-1), place)) {
      this.back.push({ ...place })
      if (this.back.length > 100) this.back.shift()
    }
    this.listeners.forEach(listener => listener())
  }

  travel(direction: Direction, current: ReadingPlace, open: (id: number) => boolean) {
    const from = this[direction]
    const to = direction === 'back' ? this.forward : this.back
    while (from.length) {
      const target = from.pop()!
      if (!open(target.id)) continue
      if (!same(to.at(-1), current)) to.push({ ...current })
      this.listeners.forEach(listener => listener())
      return target
    }
  }

  map(id: number, source: boolean, transform: (pos: number) => number) {
    for (const stack of [this.back, this.forward]) {
      for (const item of stack) {
        if (item.id === id && item.source === source) item.pos = transform(item.pos)
      }
    }
  }
}

// Re-parsing Markdown replaces the whole document. Map cursors relative to
// the unchanged prefix and suffix rather than sending them all to the end.
export function documentChange(before: Node, after: Node) {
  const start = before.content.findDiffStart(after.content)
  const end = before.content.findDiffEnd(after.content)
  if (start === null || !end) return (pos: number) => pos
  const delta = end.b - end.a
  return (pos: number) => {
    if (pos < start) return pos
    return pos >= end.a ? pos + delta : Math.min(pos, end.b)
  }
}

// Textarea input (including paste, undo and IME) has no ProseMirror mapping.
// Prefer the caret as the edit boundary in runs of identical characters.
export function textChange(before: string, after: string, caret: number) {
  let start = 0
  let end = before.length
  const delta = after.length - end
  const limit = Math.min(end, caret, caret - delta)
  while (start < limit && before[start] === after[start]) start++
  while (end > start && end + delta > start && before[end - 1] === after[end + delta - 1]) end--
  return (pos: number) => pos < start ? pos : Math.max(end, pos) + delta
}

// Fast path for an ordinary textarea insertion. The input event gives us the
// inserted length, so mapping does not need to compare the whole document.
export function textInsert(caret: number, length: number) {
  const start = caret - length
  return (pos: number) => pos < start ? pos : pos + length
}
