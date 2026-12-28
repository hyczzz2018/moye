import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Editor } from '@tiptap/core'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { findHits, findPlugin, replaceHits, revealHit } from './find'
import './find.css'

type Props = {
  editor: Editor
  source: HTMLTextAreaElement | null
  onClose: () => void
  onJump: () => void
  signal?: { action: string; seq: number; initialQuery?: string }
}

// Keep the latest query in this window only, never in persistent storage.
let lastQuery = ''

function selection(editor: Editor, source: HTMLTextAreaElement | null) {
  const from = source?.selectionStart ?? editor.state.selection.from
  const to = source?.selectionEnd ?? editor.state.selection.to
  if (to === from || to - from > 128) return ''
  const text = source ? source.value.slice(from, to) : editor.state.doc.textBetween(from, to, '\n')
  return text.includes('\n') ? '' : text
}

export function FindBar({ editor, source, onClose, onJump, signal }: Props) {
  const recorded = useRef(signal?.action === 'globalSearch')
  const searchBox = useRef<HTMLInputElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [composing, setComposing] = useState(false)
  const [replacement, setReplacement] = useState('')
  const [position, setPosition] = useState(() => signal?.initialQuery ? 0 : source?.selectionStart ?? editor.state.selection.from)
  const [query, setQuery] = useState(() => signal?.initialQuery || selection(editor, source) || lastQuery)

  const subscribe = useCallback((notify: () => void) => {
    if (source) source.addEventListener('input', notify)
    else editor.on('update', notify)
    return () => {
      if (source) source.removeEventListener('input', notify)
      else editor.off('update', notify)
    }
  }, [editor, source])
  const content = useSyncExternalStore(subscribe, () => source?.value ?? editor.state.doc)
  const hits = useMemo(() => findHits(content, query), [content, query])
  const index = Math.max(0, hits.findIndex(hit => hit.from >= position))
  const active = hits[index]

  useEffect(() => {
    if (source) return
    editor.registerPlugin(findPlugin)
    return () => { editor.unregisterPlugin(findPlugin.spec.key!) }
  }, [editor, source])
  useEffect(() => {
    const action = signal?.action ?? 'find'
    const fromDocument = source ? document.activeElement === source : editor.isFocused
    searchBox.current?.focus({ preventScroll: true })
    if (action === 'next' || action === 'prev') {
      move(action === 'next' ? 1 : -1)
      return
    }
    if (action === 'replace') setExpanded(true)
    const selected = action !== 'globalSearch' && fromDocument && selection(editor, source)
    if (selected && selected !== query) {
      setQuery(selected)
      setPosition(source?.selectionStart ?? editor.state.selection.from)
      // Wait until React has applied the new value before selecting it.
      queueMicrotask(() => searchBox.current?.select())
    } else {
      searchBox.current?.select()
    }
  }, [signal?.seq, signal?.action])
  useEffect(() => {
    if (composing) return
    lastQuery = query
    // Typing a query may reveal many matches. Keep just the departure.
    if (!recorded.current && active && (source?.selectionStart ?? editor.state.selection.from) !== active.from) {
      onJump()
      recorded.current = true
    }
    revealHit(editor, source, active)
    if (source && active && signal?.initialQuery) {
      const row = source.value.slice(0, active.from).split('\n').length - 1
      const height = parseFloat(getComputedStyle(source).lineHeight)
      source.scrollTop = Math.max(0, row * height - source.clientHeight / 2)
    }
  }, [editor, source, active, composing, query])

  function move(step: number) {
    if (!active) return
    const next = hits[(index + step + hits.length) % hits.length]
    if (active === next) revealHit(editor, source, next)
    else { onJump(); recorded.current = true }
    setPosition(next.from)
  }

  function replace(all: boolean) {
    if (!active) return
    replaceHits(editor, source, all ? hits : [active], replacement)
    setPosition(all ? 0 : active.from + replacement.length)
  }

  return (
    <div className="find-bar" role="search" aria-label="查找和替换" onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        event.preventDefault()
        if (event.target === searchBox.current) move(event.shiftKey ? -1 : 1)
        else replace(false)
      }
    }}>
      <div>
        <button type="button" title="替换" aria-label="替换" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronDown /> : <ChevronRight />}
        </button>
        <div className="find-field">
          <Search aria-hidden="true" />
          <input ref={searchBox} autoFocus data-moye-find aria-label="查找" placeholder="查找" value={query}
            autoComplete="off" spellCheck={false}
            onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
            onChange={e => { setQuery(e.target.value); setPosition(0) }} />
          <span role="status" aria-atomic="true">{query && (active ? `${index + 1}/${hits.length}` : '未找到')}</span>
        </div>
        <button type="button" title="上一个 (Shift+Enter)" aria-label="上一个" disabled={!active} onClick={() => move(-1)}><ArrowUp /></button>
        <button type="button" title="下一个 (Enter)" aria-label="下一个" disabled={!active} onClick={() => move(1)}><ArrowDown /></button>
        <button type="button" title="关闭 (Esc)" aria-label="关闭查找" onClick={onClose}><X /></button>
      </div>
      {expanded && (
        <div className="find-replace">
          <div className="find-field">
            <input aria-label="替换为" placeholder="替换为" value={replacement} autoComplete="off" spellCheck={false}
              onChange={e => setReplacement(e.target.value)} />
          </div>
          <button type="button" disabled={!active} onClick={() => replace(false)}>替换</button>
          <button type="button" disabled={!active} onClick={() => replace(true)}>全部替换</button>
        </div>
      )}
    </div>
  )
}
