import type { ReadingPlace } from './links'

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

  remember(place: ReadingPlace) {
    this.forward.length = 0
    if (same(this.back.at(-1), place)) return
    this.back.push({ ...place })
    if (this.back.length > 100) this.back.shift()
  }

  travel(direction: Direction, current: ReadingPlace, open: (id: number) => boolean) {
    const from = this[direction]
    const to = direction === 'back' ? this.forward : this.back
    while (from.length) {
      const target = from.pop()!
      if (!open(target.id)) continue
      if (!same(to.at(-1), current)) to.push({ ...current })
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
