import { expect, it } from 'vitest'
import { Schema } from '@tiptap/pm/model'
import { CursorHistory, documentChange, textChange, textInsert } from '../src/history'
import { actionFor } from '../src/shortcuts'

const at = (pos: number, id = 1, source = false) => ({ pos, id, source, top: pos * 2, left: 10 })
const open = () => true

it('previews the next live location without advancing or pruning either stack', () => {
  const h = new CursorHistory()
  const changes: boolean[] = []
  const unsubscribe = h.subscribe(() => changes.push(!!h.peek('forward', open)))
  h.remember(at(5))
  h.remember(at(11, 2, true))
  h.map(1, false, pos => pos + 3)
  const firstOnly = (id: number) => id === 1
  expect(h.peek('back', firstOnly)).toEqual({ ...at(5), pos: 8 })
  expect(h.peek('back', open)).toEqual(at(11, 2, true))
  expect(h.peek('forward', open)).toBeUndefined()
  expect(changes).toEqual([false, false])
  expect(h.travel('back', at(20), firstOnly)).toEqual({ ...at(5), pos: 8 })
  expect(h.peek('forward', open)).toEqual(at(20))
  h.remember(at(3))
  expect(changes).toEqual([false, false, true, false])
  unsubscribe()
  h.travel('back', at(20), open)
  expect(changes).toHaveLength(4)
})

it('traverses multiple jumps in both directions and drops the abandoned branch', () => {
  const h = new CursorHistory()
  h.remember(at(1))
  h.remember(at(1))
  h.remember(at(20, 2, true))
  expect(h.travel('back', at(30), open)).toEqual(at(20, 2, true))
  expect(h.travel('back', at(20, 2, true), open)).toEqual(at(1))
  expect(h.travel('back', at(1), open)).toBeUndefined()
  expect(h.travel('forward', at(1), open)).toEqual(at(20, 2, true))
  h.remember(at(20, 2, true))
  expect(h.travel('forward', at(35), open)).toBeUndefined()
  expect(h.travel('back', at(35), open)).toEqual(at(20, 2, true))
})

it('maps both stacks without moving other tabs or the other editing mode', () => {
  const h = new CursorHistory()
  h.remember(at(8))
  h.remember(at(11, 2))
  h.remember(at(16, 1, true))
  h.travel('back', at(24), open)
  h.map(1, false, p => p + 5)
  expect(h.travel('forward', at(16, 1, true), open)?.pos).toBe(29)
  expect(h.travel('back', at(29), open)?.pos).toBe(16)
  expect(h.travel('back', at(16, 1, true), open)?.pos).toBe(11)
  expect(h.travel('back', at(11, 2), open)?.pos).toBe(13)
})

it('limits history to 100 and skips closed tabs on forward', () => {
  const h = new CursorHistory()
  for (let i = 0; i < 120; i++) h.remember(at(i, i))
  for (let i = 119; i >= 20; i--) expect(h.travel('back', at(i+1,i+1), open)?.pos).toBe(i)
  expect(h.travel('back', at(20,20), open)).toBeUndefined()
  expect(h.travel('forward', at(20,20), id => id > 50)?.pos).toBe(51)
})

it('keeps rich cursors on the same passage when Markdown inserts or removes earlier paragraphs', () => {
  const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } })
  const doc = (...lines: string[]) => schema.node('doc', null, lines.map(s => schema.node('paragraph', null, schema.text(s))))
  const before = doc('拱宸桥下', '小河直街')
  const after = doc('拱宸桥下', '沿途停靠', '小河直街')
  const pos = before.firstChild!.nodeSize + 3
  const next = documentChange(before, after)(pos)
  expect(after.resolve(next).parent.textContent).toBe('小河直街')
  expect(after.resolve(next).parentOffset).toBe(2)
  expect(documentChange(after, before)(next)).toBe(pos)
  expect(documentChange(before, after)(2)).toBe(2)
  expect(documentChange(before, before)(pos)).toBe(pos)
})

it('maps textarea positions through Chinese edits, deletion and repeated text', () => {
  expect(textChange('甲乙丙', '甲插入乙丙', 3)(2)).toBe(4)
  expect(textChange('甲乙丙', '甲丙', 1)(2)).toBe(1)
  expect(textChange('甲乙丙', '甲丙', 1)(3)).toBe(2)
  expect(textChange('aaa', 'aaaa', 2)(2)).toBe(3)
  expect(textChange('abc', 'a英文c', 3)(0)).toBe(0)
})

it('maps ordinary textarea insertion from its input event without scanning the document', () => {
  const map = textInsert(12, 1)
  expect(map(11)).toBe(12)
  expect(map(12)).toBe(13)
  expect(map(50000)).toBe(50001)
})

for (const mac of [true, false]) {
  it('handles physical navigation keys on ' + (mac ? 'macOS' : 'Windows/Linux'), () => {
    for (const [code, action] of [['ArrowLeft', 'back'], ['ArrowRight', 'forward']]) {
      const event = new KeyboardEvent('keydown', { code, key: code, altKey: true, metaKey: mac })
      expect(actionFor(event, mac)).toBe(action)
    }
  })
}
