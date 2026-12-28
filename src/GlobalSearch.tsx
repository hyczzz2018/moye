import { useEffect, useRef, useState } from 'react'
import type { Node } from '@tiptap/pm/model'
import { FileText, Search } from 'lucide-react'
import { basename, desktop } from './files'
import { findHits } from './find'
import { tabName, type Tabs } from './useFiles'
import { Modal } from './ui'

type Result = {
  id?: number; path: string; name: string; count: number
  before: string; match: string; after: string
}
type Props = {
  manager: Tabs; path: string; close: () => void
  open: (id: number | undefined, path: string, query: string) => void
}

// Use editor positions for formatted text and string offsets for raw Markdown.
// Retain one excerpt per file so scanning a folder never caches its contents.
function summarize(doc: Node | string, query: string, path: string, name: string, id?: number): Result | undefined {
  const hits = findHits(doc, query)
  if (!hits.length) return
  const { from, to } = hits[0]
  const start = Math.max(0, from - 24)
  const end = Math.min(typeof doc === 'string' ? doc.length : doc.content.size, to + 56)
  const slice = (a: number, b: number) => typeof doc === 'string' ? doc.slice(a, b) : doc.textBetween(a, b, ' ')
  return { id, path, name, count: hits.length, before: slice(start, from), match: slice(from, to), after: slice(to, end) }
}

// Search live tabs first. Each new query cancels the previous scan after its
// in-flight read. A missing path means an untitled tab or a browser preview.
export function GlobalSearch({ manager, path, close, open }: Props) {
  const { tabs, readers } = manager
  const [input, setInput] = useState('')
  const [composing, setComposing] = useState(false)
  const query = composing ? '' : input.trim()
  const [results, setResults] = useState<Result[]>([])
  const [index, setIndex] = useState(0)
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const folder = !!desktop && !!path
  useEffect(() => {
    setResults([])
    setIndex(0)
    setStatus('')
    setPending(!!query)
    if (!query) return
    let cancelled = false
    // Publish live results first, then batch disk hits to limit UI updates.
    const scan = async () => {
      const rows: Result[] = []
      const opened = new Set(tabs.map(tab => tab.path))
      for (const [position, tab] of tabs.entries()) {
        const doc = readers.get(tab.id)?.()
        if (doc === undefined) continue
        const name = tab.path || tab.note.sample ? tabName(tab) : tabName(tab) + ' · 标签 ' + (position + 1)
        const row = summarize(doc, query, tab.path, name, tab.id)
        if (row) rows.push(row)
      }
      setResults([...rows])
      if (!desktop || !path) return
      const paths = await desktop.Siblings(path)
      let skipped = 0
      for (const file of paths) {
        if (cancelled) return
        if (opened.has(file)) continue
        try {
          const doc = await desktop.SearchPeer(file)
          if (cancelled) return
          const row = summarize(doc, query, file, basename(file))
          if (row) {
            rows.push(row)
            if (rows.length <= 10 || rows.length % 25 === 0) setResults([...rows])
          }
        } catch { skipped++ }
      }
      if (cancelled) return
      setResults(rows)
      if (skipped) setStatus('已跳过 ' + skipped + ' 个无法读取的文件')
    }
    const timer = window.setTimeout(() => {
      void scan().catch(() => { if (!cancelled) setStatus('无法读取当前目录') })
        .finally(() => { if (!cancelled) setPending(false) })
    }, 180)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [query, path, tabs, readers])
  useEffect(() => { list.current?.children[index]?.scrollIntoView({ block: 'nearest' }) }, [index])

  // Open the selected document only after an explicit click or Enter.
  function select(row?: Result) {
    if (!row || !query || manager.busy) return
    open(row.id, row.path, query)
  }

  return <Modal title="全局搜索" className="global-search" close={close}>
    <div className="filter"><Search /><input data-initial-focus aria-label="全局搜索正文"
      placeholder="输入要查找的内容" autoComplete="off" spellCheck={false} value={input}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onChange={event => setInput(event.target.value)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.keyCode === 229 || !results.length) return
        if (event.key === 'Enter') { event.preventDefault(); select(results[index]) }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          setIndex((index + (event.key === 'ArrowUp' ? -1 : 1) + results.length) % results.length)
        }
      }} /></div>
    <div className="search-summary" role="status">
      <span>{folder ? '已打开的标签页和当前文档同目录' : '已打开的标签页'}</span>
      {query && <span>{pending ? '搜索中…' : results.length ? results.length + ' 个文档' : '未找到匹配内容'}</span>}
    </div>
    <div className="quick-results" ref={list} aria-label="搜索结果">
      {results.map((row, i) => <button key={row.id ?? row.path} title={row.path || row.name}
        aria-current={i === index} onClick={() => select(row)} onFocus={() => setIndex(i)}>
        <FileText /><span>{row.name}{row.id === manager.active && ' · 当前'}
          <small>{row.before}<mark>{row.match}</mark>{row.after}</small>
        </span>
        <small>{row.id !== undefined && '标签页 '}{row.count} 处</small>
      </button>)}
    </div>
    {status && <small role="status">{status}</small>}
  </Modal>
}
