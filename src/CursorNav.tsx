import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { Node } from '@tiptap/pm/model'
import type { Heading } from './document'
import type { Direction } from './history'
import { hint } from './shortcuts'
import { tabName, type Tabs } from './useFiles'
import './cursorNav.css'

type Props = {
  manager: Pick<Tabs, 'history' | 'tabs' | 'readers' | 'active' | 'busy'>
  headings: Heading[]; run: (direction: Direction) => void
  previewRef: RefObject<HTMLDivElement | null>
}
type Preview = {
  direction: Direction; title: string; heading?: number; slot: HTMLDivElement | null
  before: string; after: string
}

const directions = {
  back: { icon: ArrowLeft, label: '后退到上一个位置' },
  forward: { icon: ArrowRight, label: '前进到下一个位置' },
}

// Bound the read to the immediate paragraph around the caret, even for a
// single long line of source. Do not serialize the document to show a preview.
function excerpt(doc: Node | string, pos: number) {
  const limit = 36
  const units = limit * 2 // allow a UTF-16 surrogate pair for each character
  let left: string, right: string
  if (typeof doc === 'string') {
    left = doc.slice(Math.max(0, pos - units), pos)
    right = doc.slice(pos, pos + units)
  } else {
    const at = doc.resolve(Math.min(pos, doc.content.size))
    const { parent, parentOffset } = at
    left = parent.textBetween(Math.max(0, parentOffset - units), parentOffset, '\n', ' ')
    right = parent.textBetween(parentOffset, Math.min(parent.content.size, parentOffset + units), '\n', ' ')
  }
  // A final newline is common in Markdown files. Keep the preceding line
  // visible when previewing the blank line after it.
  if (!left.split('\n').at(-1)?.trim() && !right.split('\n')[0].trim()) {
    left = left.trimEnd()
    if (!left) right = right.trimStart()
  }
  const start = Array.from(left.split('\n').at(-1)!.trimStart())
  const end = Array.from(right.split('\n')[0].trimEnd())
  const count = Math.max(limit / 2, limit - end.length)
  const before = start.slice(-count)
  return { before: before.join(''), after: end.slice(0, limit - before.length).join('') }
}

export function CursorNav({ manager, headings, run, previewRef }: Props) {
  const { history, tabs, readers, active } = manager
  const open = (id: number) => tabs.some(tab => tab.id === id)
  const back = useSyncExternalStore(history.subscribe, () => !!history.peek('back', open))
  const forward = useSyncExternalStore(history.subscribe, () => !!history.peek('forward', open))
  const [preview, setPreview] = useState<Preview>()
  const previewId = useId()
  const timer = useRef<number>(undefined)

  function show(direction: Direction) {
    clearTimeout(timer.current)
    const target = history.peek(direction, open)
    if (!target || manager.busy) return hide()
    const tab = tabs.find(t => t.id === target.id)!
    const doc = readers.get(tab.id)?.()
    // A Markdown offset isn't a ProseMirror position. If the other editor is
    // active, show the destination mode instead of an unrelated passage.
    const matches = doc !== undefined && (typeof doc === 'string') === target.source
    const context = matches ? excerpt(doc, target.pos)
      : { before: '', after: target.source ? '源码模式' : '编辑模式' }
    let section: Heading | undefined
    if (matches && tab.id === active) {
      for (const item of headings) {
        if (item.pos > target.pos) break
        section = item
      }
    }
    const name = tab.path || tab.note.sample ? tabName(tab) : '未命名 · 标签 ' + (tabs.indexOf(tab) + 1)
    const slot = previewRef.current
    // Reserve the footer, the three-line card and the visible part of the
    // landscape. Never push a long outline up or change its scroll position.
    const fits = slot && window.innerHeight - slot.getBoundingClientRect().top >= 182 + slot.clientWidth * .73
    setPreview({
      direction, title: section?.title || name, heading: section?.pos,
      slot: fits ? slot : null, ...context,
    })
  }

  function hide() {
    clearTimeout(timer.current)
    setPreview(undefined)
  }
  function leave() {
    if (!preview?.slot) return hide()
    // Allow the pointer to cross from the title bar to the preview.
    clearTimeout(timer.current)
    timer.current = window.setTimeout(hide, 420)
  }

  useLayoutEffect(() => {
    if (!preview) return
    const heading = preview.heading === undefined ? null : previewRef.current?.parentElement
      ?.querySelector('nav .heading[data-pos="' + preview.heading + '"]')
    heading?.setAttribute('data-history-target', 'true')
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest('.cursor-nav, .cursor-preview'))) hide()
    }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', hide)
    window.addEventListener('blur', hide)
    window.addEventListener('keydown', hide, true)
    return () => {
      clearTimeout(timer.current)
      heading?.removeAttribute('data-history-target')
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('blur', hide)
      window.removeEventListener('keydown', hide, true)
    }
  }, [preview, previewRef])

  function travel(direction: Direction) {
    hide()
    run(direction)
  }

  function arrow(direction: Direction, available: boolean) {
    const { icon: Icon, label } = directions[direction]
    return <button className="icon-btn" disabled={manager.busy || !available}
      aria-label={label + ' · ' + hint(direction)}
      aria-describedby={preview?.direction === direction ? previewId : undefined}
      onMouseDown={e => e.preventDefault()} onClick={() => travel(direction)}
      onMouseEnter={() => show(direction)} onMouseLeave={available ? leave : undefined}
      onFocus={() => show(direction)} onBlur={hide}>
      <Icon />
    </button>
  }
  const Icon = preview && directions[preview.direction].icon
  const content = preview && Icon && <>
    <span className="cursor-target"><Icon /><strong>{preview.title}</strong><kbd>{hint(preview.direction)}</kbd></span>
    <span className="cursor-excerpt">{preview.before}<span className="cursor-mark" />{preview.after || (!preview.before && '空行')}</span>
  </>

  return <div className="cursor-nav" role="group" aria-label="光标导航">
    {arrow('back', back)}
    {arrow('forward', forward)}
    {preview && (preview.slot ? createPortal(
      <button className="cursor-preview" id={previewId} onMouseDown={e => e.preventDefault()}
        onClick={() => travel(preview.direction)} onMouseEnter={() => clearTimeout(timer.current)}
        onMouseLeave={leave} onBlur={hide}>{content}</button>, preview.slot)
      : <span role="tooltip" className="cursor-preview" id={previewId}>{content}</span>)}
  </div>
}
