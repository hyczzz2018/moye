import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Schema, type Node } from '@tiptap/pm/model'
import { afterEach, expect, it, vi } from 'vitest'
import { CursorNav } from '../src/CursorNav'
import { CursorHistory } from '../src/history'
import { hint } from '../src/shortcuts'

const host = document.createElement('div')
let root: ReturnType<typeof createRoot>

function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.append(host)
  root = createRoot(host)
  const previewRef = createRef<HTMLDivElement>()
  const history = new CursorHistory()
  const readers = new Map<number, () => Node | string>()
  const tabs = [1, 2].map(id => ({
    id, path: id === 1 ? '/运河.md' : '', note: { path: '', text: '' }, dirty: true,
  }))
  const manager = { history, readers, tabs, active: 1, busy: false }
  const headings = [{ pos: 1, title: '返程', level: 2 }]
  const run = vi.fn()
  act(() => root.render(<>
    <aside>
      <nav><button className="heading" data-pos="1">返程</button></nav>
      <div ref={previewRef} />
    </aside>
    <CursorNav manager={manager} headings={headings} run={run} previewRef={previewRef} />
  </>))
  const [back, forward] = host.querySelectorAll<HTMLButtonElement>('.cursor-nav > button')
  return { back, forward, history, readers, run, slot: previewRef.current! }
}

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it('previews the live paragraph on hover without changing focus or moving history', () => {
  const { back, forward, history, readers, run, slot } = setup()
  const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } })
  const doc = schema.node('doc', null, [schema.node('paragraph', null, schema.text('清晨的船'))])
  readers.set(1, () => doc)
  expect(back.disabled && forward.disabled).toBe(true)
  const previous = { id: 1, source: false, pos: 3, top: 40 }
  act(() => history.remember(previous))
  expect(back.disabled).toBe(false)
  const focus = document.activeElement
  act(() => { back.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
  expect(slot.textContent).toContain('返程')
  expect(slot.textContent).toContain(hint('back'))
  expect(slot.querySelector('.cursor-mark')?.previousSibling?.textContent).toBe('清晨')
  expect(slot.querySelector('.cursor-mark')?.nextSibling?.textContent).toBe('的船')
  expect(host.querySelector('.heading')?.getAttribute('data-history-target')).toBe('true')
  expect(document.activeElement).toBe(focus)
  expect(run).not.toHaveBeenCalled()
  expect(history.peek('back', () => true)).toEqual(previous)
  act(() => slot.querySelector('button')!.click())
  expect(run).toHaveBeenCalledWith('back')
  expect(slot.textContent).toBe('')
  expect(host.querySelector('[data-history-target]')).toBeNull()
})

it('uses a passive tooltip when there is no room for a clickable sidebar preview', () => {
  const { back, history, readers, slot } = setup()
  vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, innerHeight - 80, 260, 0))
  readers.set(1, () => '一个段落')
  act(() => history.remember({ id: 1, source: true, pos: 2, top: 0 }))
  act(() => { back.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
  expect(host.querySelector('[role=tooltip]')?.textContent).toContain('一个段落')
  expect(host.querySelector('button.cursor-preview')).toBeNull()
  act(() => { back.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })) })
  expect(host.querySelector('.cursor-preview')).toBeNull()
})

it('previews unsaved source on keyboard focus, skips closed tabs and follows direction changes', () => {
  const { back, forward, history, readers, run, slot } = setup()
  readers.set(2, () => '第一行\n未保存的修改\n第三行')
  const current = { id: 1, source: false, pos: 1, top: 0 }
  act(() => {
    history.remember({ ...current, id: 2, source: true, pos: 7 })
    history.remember({ ...current, id: 3 })
  })
  act(() => back.focus())
  expect(slot.textContent).toContain('未命名 · 标签 2')
  expect(slot.textContent).toContain('未保存的修改')
  expect(slot.textContent).not.toContain('第三行')
  expect(host.querySelector('[data-history-target]')).toBeNull()
  act(() => {
    back.click()
    history.travel('back', current, id => id !== 3)
  })
  expect(back.disabled).toBe(true)
  expect(forward.disabled).toBe(false)
  readers.set(1, () => '当前是源码，不能按富文本偏移截取')
  act(() => forward.focus())
  expect(slot.textContent).toContain('运河.md')
  expect(slot.textContent).toContain('编辑模式')
  expect(slot.textContent).not.toContain('当前是源码')
  act(() => forward.click())
  expect(run).toHaveBeenLastCalledWith('forward')
  act(() => history.remember(current))
  expect(forward.disabled).toBe(true)
})

it('keeps a long outline in place, ignores folded headings, and closes the preview on Escape', () => {
  const { back, history, readers, slot } = setup()
  readers.set(1, () => '# 返程\n' + '🚢'.repeat(50))
  const outlineRow = host.querySelector('.heading')!
  outlineRow.setAttribute('data-pos', '0')
  vi.stubGlobal('innerHeight', 160)
  act(() => history.remember({ id: 1, pos: 5, source: true, top: 20 }))
  act(() => back.focus())
  expect(slot.childElementCount).toBe(0)
  expect(host.querySelector('.cursor-nav .cursor-excerpt')?.textContent).toBe('🚢'.repeat(36))
  expect(host.querySelector('[data-history-target]')).toBeNull()
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(host.querySelector('.cursor-preview')).toBeNull()
  expect(document.activeElement).toBe(back)
})

it('gives context at the final newline of a Markdown file', () => {
  const { back, history, readers, slot } = setup()
  const text = '# 返程\n\n水声慢慢抵达脚边。\n'
  readers.set(1, () => text)
  act(() => history.remember({ id: 1, pos: text.length, source: true, top: 0 }))
  act(() => back.focus())
  expect(slot.querySelector('.cursor-excerpt')?.textContent).toBe('水声慢慢抵达脚边。')
  expect(history.peek('back', () => true)?.pos).toBe(text.length)
})
