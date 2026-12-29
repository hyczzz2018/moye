import { CursorHistory, type Direction } from './history'
import type { Navigation, ReadingPlace, Destination } from './links'
import { useCallback, useEffect, useRef, useState } from 'react'
import { basename, browserOpen, desktop, mac, browserSave, type Note } from './files'
import type { Node } from '@tiptap/pm/model'
import type { Request } from './Sidebar'
import help from './welcome.md?raw'

export const sample: Note = { path: '', text: help, sample: true }
export type Tab = { id: number; note: Note; path: string; dirty: boolean; error?: string }
const tab = (id: number, note: Note, error?: string): Tab => ({ id, note, path: note.path, dirty: false, error })
export const tabName = (s: Tab) => s.path ? basename(s.path) : s.note.sample ? '使用指南.md' : '未命名.md'

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [active, activate] = useState(1)
  const [recents, setRecents] = useState<string[]>([])
  const [closing, setClosing] = useState<number>()
  const [pending, setPending] = useState<'hide' | 'quit'>()
  const [busy, lock] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [zoom, setZoom] = useState(100)
  const closed = useRef<string[]>([])
  // Keep live readers instead of copying the document on every keystroke.
  const readers = useRef(new Map<number, () => Node | string>()).current
  const [searchTarget, setSearchTarget] = useState<{ id: number; query: string }>()
  const [history] = useState(() => new CursorHistory())
  const [navigation, navigate] = useState<Navigation>()
  function remember(place: ReadingPlace) { history.remember(place) }
  // Only explicit user navigation records a departure. Back, close prompts
  // and automatic fallback after closing a tab must not create new entries.
  function visit(id: number, origin: ReadingPlace) {
    if (id !== origin.id) remember(origin)
    activate(id)
  }
  function travel(direction: Direction, current: ReadingPlace) {
    const place = history.travel(direction, current, id => tabs.some(tab => tab.id === id))
    if (!place) return false
    activate(place.id)
    navigate({ id: place.id, place })
    return true
  }
  const serial = useRef(1)
  const current = tabs.find(s => s.id === active)
  const dirty = tabs.some(s => s.dirty)
  const refresh = useCallback(() => { desktop?.Recent().then(setRecents).catch(() => {}) }, [])
  useEffect(() => {
    if (!desktop) return setTabs([tab(1, sample)])
    desktop.StartupFile().then(note => setTabs([tab(1, note ?? sample)]))
      .catch(error => setTabs([tab(1, sample, String(error))]))
      .finally(refresh)
  }, [refresh])

  useEffect(() => {
    void desktop?.SetDirty(dirty)
    const check = (e: BeforeUnloadEvent) => {
      if (!desktop && dirty) { e.preventDefault(); e.returnValue = true }
    }
    window.addEventListener('beforeunload', check)
    return () => window.removeEventListener('beforeunload', check)
  }, [dirty])
  useEffect(() => {
    if (!current) return
    const title = (current.dirty ? '• ' : '') + tabName(current) + ' — 墨页'
    document.title = title
    if (desktop) window.ipc!.postMessage(JSON.stringify({ id: 0, cmd: 'title', title }))
  }, [current])
  useEffect(() => {
    const close = () => { if (!busy) setPending(action => action ?? (mac ? 'hide' : 'quit')) }
    const quit = () => { if (!busy) setPending('quit') }
    window.addEventListener('moye:close', close)
    window.addEventListener('moye:quit', quit)
    return () => {
      window.removeEventListener('moye:close', close)
      window.removeEventListener('moye:quit', quit)
    }
  }, [busy])
  useEffect(() => {
    if (!pending || busy || closing) return
    const next = current?.dirty ? current : tabs.find(s => s.dirty)
    if (!next) {
      setPending(undefined)
      if (pending === 'hide') void desktop?.WindowAction('hide')
      else void desktop?.Quit()
      return
    }
    activate(next.id)
    setClosing(next.id)
  }, [pending, closing, busy, current, tabs])

  const patch = useCallback((id: number, changes: Partial<Tab>) => {
    setTabs(list => list.map(s => s.id === id ? { ...s, ...changes } : s))
  }, [])
  function add(note: Note, origin: ReadingPlace, forceNew = false) {
    const existing = tabs.find(t => (desktop && note.path && t.path === note.path) ||
      (note.sample && t.note.sample && !t.path && !t.dirty))
    if (existing) { visit(existing.id, origin); return existing.id }
    const next = tab(++serial.current, note)
    const replace = !forceNew && current && !current.path && !current.dirty && (current.note.sample || note.path)
    setTabs(list => replace ? list.map(s => s.id === active ? next : s) : [...list, next])
    if (replace) activate(next.id)
    else visit(next.id, origin)
    refresh()
    return next.id
  }
  function remove(id: number, path?: string) {
    const index = tabs.findIndex(s => s.id === id)
    if (index < 0) return
    const file = path ?? tabs[index].path
    if (file && desktop) {
      void desktop.Close(file)
      closed.current = [file, ...closed.current.filter(p => p !== file)].slice(0, 12)
    }
    const left = tabs.filter(s => s.id !== id)
    setClosing(undefined)
    if (!left.length && desktop && !pending) {
      if (!mac) { void desktop.Quit(); return }
      void desktop.WindowAction('hide')
    }
    if (!left.length) left.push(tab(++serial.current, { path: '', text: '' }))
    setTabs(left)
    if (active === id) activate(left[Math.min(index, left.length - 1)].id)
  }
  function close(id = active) {
    if (tabs.find(s => s.id === id)?.dirty) { activate(id); setClosing(id) }
    else remove(id)
  }
  function afterSave(id: number, path: string) {
    // A hidden window keeps its saved tabs. Only discard or explicit tab
    // closure should remove them before the window is reopened from the Dock.
    if (pending === 'hide') setClosing(undefined)
    else remove(id, path)
  }
  function step(direction: number, origin: ReadingPlace) {
    const index = tabs.findIndex(t => t.id === active)
    visit(tabs[(index + direction + tabs.length) % tabs.length].id, origin)
  }
  return {
    history, remember, travel, navigation, navigate, readers, searchTarget, setSearchTarget,
    tabs, active, visit, recents, closing, busy, lock, patch, add, step, close, remove, afterSave, refresh,
    fullscreen, setFullscreen, zoom, setZoom,
    cancel: () => { setClosing(undefined); setPending(undefined) },
    quit: () => setPending('quit'),
    lastClosed: () => closed.current.find(p => !tabs.some(t => t.path === p))
      ?? recents.find(p => !tabs.some(t => t.path === p)),
  }
}
export type Tabs = ReturnType<typeof useTabs>

export function useFiles(session: Tab, manager: Tabs, read: () => string, place: () => ReadingPlace, notify: (text: string) => void) {
  const { note, id, path, dirty } = session
  const name = tabName(session)
  const saved = useRef(note.text)
  const local = useRef(note.local)
  const changed = useRef(false)
  const locked = useRef(false)
  function mark(value: boolean) {
    if (changed.current !== value) {
      changed.current = value
      manager.patch(id, { dirty: value })
    }
  }
  async function run(job: () => Promise<void>) {
    if (locked.current || manager.busy) return
    locked.current = true
    manager.lock(true)
    try { await job() }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        notify(error instanceof Error ? error.message : String(error))
      }
    } finally { locked.current = false; manager.lock(false) }
  }
  function save(saveAs = false, thenClose = false) {
    return run(async () => {
      const text = read()
      const doc = desktop ? await desktop.Save(path, text, saveAs) : await browserSave(local.current, name, text, saveAs)
      if (!doc) return
      local.current = doc.local
      saved.current = text
      manager.patch(id, { path: doc.path })
      mark(read() !== text)
      manager.refresh()
      if (thenClose && !changed.current) {
        manager.afterSave(id, doc.path)
      } else notify(desktop || doc.local?.handle ? '已保存到本地' : '已请求下载副本，请检查浏览器下载列表')
    })
  }
  // A search result may point at an untitled tab. Prefer its stable tab ID
  // and only open from disk when no live editor owns the result.
  function openResult(tabId: number | undefined, file: string, query: string) {
    return run(async () => {
      const origin = place()
      let target = tabId
      if (target === undefined) {
        if (!desktop) return
        target = manager.add(await desktop.OpenRecent(file), origin, true)
      } else {
        if (target === origin.id) manager.remember(origin)
        manager.visit(target, origin)
      }
      manager.setSearchTarget({ id: target, query })
    })
  }
  function follow(link: Destination, origin: ReadingPlace) {
    return run(async () => {
      if (!desktop) {
        if (link.web) {
          window.open(link.target, '_blank', 'noopener,noreferrer')
          manager.remember(origin)
        }
        else notify('请在桌面版中打开本地文件')
        return
      }
      if (!link.web && !path) return notify('请先保存当前文档，再打开相对路径')
      const note = await desktop.FollowLink(path, link.target, link.web)
      if (!note) return manager.remember(origin)
      const id = manager.add(note, origin, true)
      if (id === origin.id && link.fragment) manager.remember(origin)
      if (link.fragment) manager.navigate({ id, fragment: link.fragment })
    })
  }
  function request(action: Request) {
    if (manager.busy) return
    if (action === 'new' || action === 'tab') return manager.add({ path: '', text: '' }, place(), action === 'tab')
    if (action === 'sample') return manager.add(sample, place())
    if (action === 'quit') return manager.quit()
    if (typeof action === 'object') {
      const open = manager.tabs.find(t => t.path === action.path)
      if (open) return manager.visit(open.id, place())
    }
    void run(async () => {
      const origin = place()
      const doc = action === 'open' ? await (desktop ? desktop.Open() : browserOpen())
        : await desktop?.OpenRecent(action.path)
      if (doc) manager.add(doc, origin)
    })
  }
  return { name, path, dirty, saved, mark, save, follow, request, openResult, busy: manager.busy, recents: manager.recents }
}
