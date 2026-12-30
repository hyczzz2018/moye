import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import {
  ArrowUpCircle, ArrowLeft, ArrowRight, BookOpen, Check, CodeXml, Ellipsis, FilePlus2, FileText, FolderOpen, Maximize, Focus,
  Minimize, PanelLeftOpen, PencilLine, Save, SaveAll, Search, Settings2, Keyboard, X, AlignCenter,
} from 'lucide-react'
import { desktop, mac } from './files'
import { destinationFor, type ReadingPlace } from './links'
import { documentChange, textChange, textInsert } from './history'
import { CursorNav } from './CursorNav'
import { jumpToAnchor } from './anchors'
import { WindowControls, ResizeEdges, dragHeader } from './WindowControls'
import { tabName, useFiles, useTabs, type Tab, type Tabs } from './useFiles'
import { outline, richText, sourceFirst, wordCount, type Heading } from './document'
import { makeExtensions, normalizeMarkdownTables, sourceIssueLine } from './markdown'
import { Sidebar, skins, type Preferences, type Panel } from './Sidebar'
import { UpdateDialog, useUpdates, type Updates } from './Updates'
import { GlobalSearch } from './GlobalSearch'
import { findHits } from './find'
import { FindBar } from './FindBar'
import { LinkDialog, Toolbar } from './Toolbar'
import { TableControls } from './TableControls'
import { revealTableCell } from './tableCommands'
import { Modal, Popover, Tool } from './ui'
import { ImageDialog, PreferencesDialog, QuickOpen, ShortcutHelp } from './Dialogs'
import { useKeyboard } from './keyboard'
import { hint } from './shortcuts'

type Dialog = 'globalSearch' | 'quick' | 'preferences' | 'help' | 'image' | 'link'
type Settings = { updates: Updates; prefs: Preferences; update: (next: Partial<Preferences>) => void }

// Keep the old explicit light/dark choice. New profiles track the OS.
function preferences(): Preferences {
  const defaults: Preferences = {
    theme: 'system', skin: 'orchid', editorSkin: true, titlebar: false,
    size: 17, serif: false, sidebar: innerWidth > 710,
  }
  try {
    const { dark, theme, skin, editorSkin, titlebar, ...rest } = JSON.parse(localStorage.getItem('moye.prefs') || '{}')
    const legacy = typeof dark === 'boolean' ? (dark ? 'dark' : 'light') : 'system'
    return {
      ...defaults, ...rest,
      skin: skins.find(item => item.id === skin)?.id ?? defaults.skin,
      theme: theme === 'system' || theme === 'light' || theme === 'dark' ? theme : legacy,
      editorSkin: typeof editorSkin === 'boolean' ? editorSkin : defaults.editorSkin,
      titlebar: typeof titlebar === 'boolean' ? titlebar : defaults.titlebar,
    }
  } catch { return defaults }
}

// Resolve the palette once per window. OS changes never overwrite the saved choice.
function useAppearance({ theme, titlebar }: Preferences) {
  const media = useMemo(() => matchMedia('(prefers-color-scheme: dark)'), [])
  const [systemDark, setSystemDark] = useState(media.matches)
  useEffect(() => {
    if (theme !== 'system') return
    const sync = () => setSystemDark(media.matches)
    media.addEventListener('change', sync)
    sync()
    return () => media.removeEventListener('change', sync)
  }, [media, theme])
  useEffect(() => { void desktop?.Appearance(theme) }, [theme])
  const nativeTitlebar = useRef(true)
  useEffect(() => {
    if (titlebar === nativeTitlebar.current) return
    nativeTitlebar.current = titlebar
    void desktop?.Titlebar(titlebar)
  }, [titlebar])
  return theme === 'system' ? systemDark : theme === 'dark'
}

export function App() {
  const manager = useTabs()
  const updates = useUpdates()
  const [prefs, setPrefs] = useState(preferences)
  const dark = useAppearance(prefs)
  function update(next: Partial<Preferences>) {
    const options = { ...prefs, ...next }
    setPrefs(options)
    try { localStorage.setItem('moye.prefs', JSON.stringify(options)) } catch { /* ephemeral profile */ }
  }
  return <>{manager.tabs.map(session =>
    <Workspace updates={updates} dark={dark} key={session.id} session={session} manager={manager} prefs={prefs} update={update} />
  )}</>
}

function Workspace({ updates, session, manager, prefs, update, dark }: Settings & { dark: boolean; session: Tab; manager: Tabs }) {
  const initial = session.note
  const active = session.id === manager.active
  const [source, setSource] = useState(() => sourceFirst(initial.path, initial.text))
  const [focus, setFocus] = useState(false)
  const [typewriter, setTypewriter] = useState(false)
  const [finding, setFinding] = useState<{action: string; seq: number; initialQuery?: string}>()
  const [dialog, setDialog] = useState<Dialog>()
  const [more, setMore] = useState(false)
  const [panel, setPanel] = useState<Panel>('outline')
  const [siblings, setSiblings] = useState<string[]>([])
  const [toast, notify] = useState(session.error || '')
  const [current, setCurrent] = useState(0)
  const [items, setItems] = useState<Heading[]>([])
  const [words, setWords] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const tick = useRef<number | undefined>(undefined)
  const frame = useRef(0)
  const startInSource = useRef(source)
  const sourceText = useRef(startInSource.current ? initial.text : '')
  const lastCaret = useRef<{ pos: number; source: boolean; top: number; left: number } | null>(null)
  function trackCaret(pos: number) {
    const el = (source ? area : scroll).current
    if (el && active) lastCaret.current = { pos, source, top: el.scrollTop, left: el.scrollLeft }
  }
  const extensions = useMemo(() => makeExtensions(), [])
  const editor = useEditor({
    extensions, content: startInSource.current ? '' : initial.text, contentType: 'markdown',
    editorProps: { attributes: { spellcheck: 'false', 'aria-label': '文档正文' } },
    shouldRerenderOnTransaction: false,
    onUpdate: () => changed(),
    onTransaction: ({ transaction }) => {
      if (!source && transaction.docChanged) {
        manager.history.map(session.id, false, pos => transaction.mapping.map(pos))
      }
    },
    onSelectionUpdate: ({ editor }) => {
      if (!source) { trackCaret(editor.state.selection.head); locate(editor.state.selection.from); followCursor() }
    },
  })
  const original = useRef({ node: editor.state.doc, text: startInSource.current ? '' : initial.text })
  const read = () => source ? area.current!.value : richText(editor, original.current)
  const files = useFiles(session, manager, read, place, notify)
  const paths = useMemo(() => [...new Set([...files.recents, ...siblings])], [files.recents, siblings])
  const closing = manager.closing === session.id

  // Only the visible tab handles the native menu. Preserve open forms and
  // never put an update prompt over the unsaved-document confirmation.
  useEffect(() => {
    if (!mac || !desktop || !active || closing) return
    const check = () => {
      setMore(false)
      void updates.check()
    }
    window.addEventListener('moye:check-updates', check)
    return () => window.removeEventListener('moye:check-updates', check)
  }, [active, closing, updates])
  const beforeClick = useRef<ReadingPlace | undefined>(undefined)
  const pendingMove = useRef<ReadingPlace | undefined>(undefined)
  function caretY(pos: number) {
    if (source) {
      const el = area.current!
      const style = getComputedStyle(el)
      const line = el.value.slice(0, pos).split('\n').length - 1
      return parseFloat(style.paddingTop) + line * parseFloat(style.lineHeight) - el.scrollTop
    }
    return editor.view.coordsAtPos(pos).top - scroll.current!.getBoundingClientRect().top
  }
  function place(keepCaret = false): ReadingPlace {
    const el = (source ? area : scroll).current!
    const pos = source ? area.current!.selectionStart : editor.state.selection.head
    const y = caretY(pos)
    // A wheel scroll can leave the previous caret far outside the viewport.
    // For a paragraph jump bring it back into view. Tab changes preserve reading scroll.
    const last = lastCaret.current
    const saved = last?.source === source && last.pos === pos ? last : null
    const prior = y + el.scrollTop - (saved?.top ?? 0)
    const visible = (v: number) => v >= 0 && v < el.clientHeight
    const offset = visible(y) ? y : keepCaret ? (visible(prior) ? prior : el.clientHeight / 3) : undefined
    const left = keepCaret && !visible(y) && saved ? saved.left : el.scrollLeft
    return { id: session.id, source, pos, top: el.scrollTop, left, offset }
  }
  function startMove(event: React.MouseEvent) {
    pendingMove.current = undefined
    beforeClick.current = undefined
    if (event.button !== 0 || event.shiftKey || !(event.target instanceof Element)) return
    if (!event.target.closest('.tiptap, textarea.source') || event.target.closest('button,input,.diagram')) return
    const link = event.target.closest('a')
    if (link && (link.getAttribute('href')?.startsWith('#') || (mac ? event.metaKey : event.ctrlKey))) {
      beforeClick.current = place()
    } else pendingMove.current = place(true)
  }
  function finishMove() {
    const from = pendingMove.current
    pendingMove.current = undefined
    if (!from || from.source !== source) return
    const to = source ? area.current!.selectionStart : editor.state.selection.head
    trackCaret(to)
    if (from.pos === to) return
    if (source) {
      const el = area.current!
      if (to !== el.selectionEnd) return
      if (Math.abs(from.pos - to) < 100 &&
          !el.value.slice(Math.min(from.pos, to), Math.max(from.pos, to)).includes('\n')) return
    } else {
      const { doc, selection } = editor.state
      if (!selection.empty || from.pos > doc.content.size) return
      if (doc.resolve(from.pos).sameParent(selection.$head) && Math.abs(to - from.pos) < 100) return
    }
    manager.remember(from)
  }
  function sourceChanged(event: React.FormEvent<HTMLTextAreaElement>) {
    const el = area.current!
    const previous = sourceText.current
    const input = event.nativeEvent as InputEvent
    const data = input.data
    const delta = el.value.length - previous.length
    // Normal typing is already described by the input event. Avoid scanning
    // the whole Markdown buffer for a one-character insertion in large files.
    // Paste, replacement and composition fall back to the exact diff mapper.
    const simpleInsert = input.inputType === 'insertText' && !!data && el.selectionStart === el.selectionEnd &&
      delta === data.length
    const transform = simpleInsert
      ? textInsert(el.selectionStart, data.length)
      : textChange(previous, el.value, el.selectionStart)
    manager.history.map(session.id, true, transform)
    sourceText.current = el.value
    changed()
  }
  function linkClick(event: React.MouseEvent) {
    const anchor = event.target instanceof Element && event.target.closest('.tiptap a')
    if (!anchor) return
    event.preventDefault()
    const href = anchor.getAttribute('href') ?? ''
    if (!href.startsWith('#') && !(mac ? event.metaKey : event.ctrlKey)) return
    event.stopPropagation()
    const link = destinationFor(href)
    if (!link) return notify('不支持此链接')
    const origin = beforeClick.current ?? place()
    beforeClick.current = undefined
    if (!link.target && link.fragment) {
      if (jumpToAnchor(editor.view, link.fragment)) manager.remember(origin)
      else notify('未找到文档锚点')
    } else if (event.isTrusted) void files.follow(link, origin)
  }

  useEffect(() => {
    const target = manager.navigation
    if (!active || target?.id !== session.id) return
    if (target.place && target.place.source !== source && toggleSource()) return
    manager.navigate(undefined)
    setFinding(undefined)
    const previous = target.place
    if (previous) {
      if (previous.source === source) {
        if (source) area.current?.setSelectionRange(previous.pos, previous.pos)
        else editor.commands.setTextSelection(previous.pos)
      }
      cancelAnimationFrame(frame.current)
      refocus()
      const el = (source ? area : scroll).current!
      requestAnimationFrame(() => {
        if (!el.clientHeight || editor.isDestroyed) return
        const pos = source ? area.current!.selectionStart : editor.state.selection.head
        el.scrollTop = previous.offset === undefined || previous.source !== source
          ? previous.top : el.scrollTop + caretY(pos) - previous.offset
        el.scrollLeft = previous.left ?? 0
        if (!source) revealTableCell(editor)
        trackCaret(pos)
      })
    } else if (target.fragment && (source || !jumpToAnchor(editor.view, target.fragment))) {
      notify(source ? '请切换到编辑模式查看锚点' : '未找到文档锚点')
    }
  }, [active, manager.navigation, session.id, source])

  useEffect(() => {
    let live = true
    setSiblings([])
    if (active && desktop && files.path && (panel !== 'outline' || dialog === 'quick')) {
      desktop.Siblings(files.path).then(paths => { if (live) setSiblings(paths) }).catch(() => {})
    }
    return () => { live = false }
  }, [active, files.path, panel, dialog])
  useEffect(() => {
    manager.readers.set(session.id, () => source ? area.current!.value : editor.state.doc)
    return () => { manager.readers.delete(session.id) }
  }, [manager.readers, session.id, source, editor])

  // Wait for the destination editor to mount. A disk match may only exist
  // in Markdown syntax (e.g. a link URL), in which case reveal the source.
  useEffect(() => {
    const target = manager.searchTarget
    if (!active || target?.id !== session.id) return
    if (!source && !findHits(editor.state.doc, target.query).length && findHits(read(), target.query).length) {
      toggleSource()
      return
    }
    setFinding({ action: 'globalSearch', seq: 1, initialQuery: target.query })
    manager.setSearchTarget(undefined)
  }, [active, session.id, manager.searchTarget, source])

  function locate(pos: number, headings = items) {
    let i = 0
    while (i + 1 < headings.length && headings[i + 1].pos <= pos) i++
    setCurrent(i)
  }
  function refresh() {
    const doc = source ? area.current!.value : editor.state.doc
    const headings = outline(doc)
    setItems(headings)
    setWords(wordCount(typeof doc === 'string' ? doc : editor.getText()))
    locate(source ? area.current!.selectionStart : editor.state.selection.from, headings)
  }
  function followCursor() {
    if (!typewriter || !active || finding) return
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      if (editor.isDestroyed) return
      if (source && area.current) {
        const el = area.current
        const row = el.value.slice(0, el.selectionEnd).split('\n').length - 1
        const style = getComputedStyle(el)
        el.scrollTop = parseFloat(style.paddingTop) + (row + .5) * parseFloat(style.lineHeight) - el.clientHeight / 2
      } else if (!source && scroll.current) {
        const el = scroll.current
        const caret = editor.view.coordsAtPos(editor.state.selection.head)
        el.scrollTop += (caret.top + caret.bottom - el.clientHeight) / 2 - el.getBoundingClientRect().top
      }
    })
  }
  function changed() {
    files.mark(true)
    followCursor()
    clearTimeout(tick.current)
    tick.current = window.setTimeout(() => {
      refresh()
      files.mark(read() !== files.saved.current)
    }, 250)
  }
  function refocus() {
    if (source) area.current?.focus({ preventScroll: true })
    else if (!editor.isDestroyed) editor.commands.focus(undefined, { scrollIntoView: false })
  }
  useEffect(() => {
    refresh()
    return () => clearTimeout(tick.current)
  }, [source])
  useEffect(() => {
    if (active && !manager.navigation && !manager.searchTarget && !closing && !dialog && !finding && (!initial.sample || focus || typewriter || source || manager.tabs.length > 1)) refocus()
    if (active && !manager.navigation && !manager.searchTarget) followCursor()
    return () => cancelAnimationFrame(frame.current)
  }, [active, focus, typewriter, source, closing])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => notify(''), toast.length > 25 ? 6200 : 2400)
    return () => clearTimeout(timer)
  }, [toast])

  function jump(item: Heading) {
    manager.remember(place())
    if (source) {
      const el = area.current!
      el.focus({ preventScroll: true })
      el.setSelectionRange(item.pos, item.pos)
      const line = el.value.slice(0, item.pos).split('\n').length - 1
      el.scrollTop = line * parseFloat(getComputedStyle(el).lineHeight)
    } else {
      const el = editor.view.domAtPos(item.pos).node
      editor.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(item.pos).run()
      if (el instanceof Element) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
    locate(item.pos)
  }
  function remapHistory(inSource: boolean, transform: (pos: number) => number) {
    manager.history.map(session.id, inSource, transform)
    // A cross-mode Back/Forward has already popped its destination.
    const target = manager.navigation
    if (target?.id === session.id && target.place?.source === inSource) {
      manager.navigate({ ...target, place: { ...target.place, pos: transform(target.place.pos) } })
    }
  }
  function toggleSource() {
    const text = read()
    if (source && text !== richText(editor, original.current)) {
      const line = sourceIssueLine(text)
      if (line) {
        notify('第 ' + line + ' 行包含暂不支持的语法，为保留原文，请在源码模式编辑。')
        return
      }
      try {
        const previous = editor.state.doc
        // Keep the user's source unchanged while accepting a common table
        // layout that omits the blank line after a list item.
        editor.commands.setContent(normalizeMarkdownTables(text), {
          contentType: 'markdown', emitUpdate: false, errorOnInvalidContent: true,
        })
        remapHistory(false, documentChange(previous, editor.state.doc))
        original.current = { node: editor.state.doc, text }
      } catch { notify('未能解析文档，已保留全部源码。'); return }
    }
    setFinding(undefined)
    files.mark(text !== files.saved.current)
    const from = (source ? area : scroll).current!
    const fraction = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight)
    if (!source) {
      const areaEl = area.current!
      const offset = outline(text)[current]?.pos ?? 0
      const anchor = editor.state.selection.$from
      const before = anchor.parent.textBetween(0, anchor.parentOffset).slice(-22)
      const after = anchor.parent.textBetween(anchor.parentOffset, anchor.parent.content.size).slice(0, 22)
      const match = text.indexOf(before + after, offset)
      const pos = match < 0 ? offset : match + before.length
      if (areaEl.value !== text) {
        remapHistory(true, textChange(sourceText.current, text, text.length))
        areaEl.value = text
      }
      sourceText.current = text
      areaEl.setSelectionRange(pos, pos)
    }
    setSource(!source)
    requestAnimationFrame(() => {
      const to = (source ? scroll : area).current
      if (to && !typewriter && !manager.navigation && !manager.searchTarget) to.scrollTop = fraction * (to.scrollHeight - to.clientHeight)
    })
    return true
  }
  function closeFind() { setFinding(undefined); refocus() }
  function closeDialog() { setDialog(undefined); refocus() }
  function search(action = 'find') { setFinding(last => ({ ...last, action, seq: 1 + (last?.seq ?? 0) })) }
  function full() {
    if (desktop) void desktop.Fullscreen().then(manager.setFullscreen).catch(() => notify('无法切换全屏'))
    else if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(() => notify('当前浏览器不支持全屏'))
  }
  function run(id: string): boolean {
    if (more) setMore(false)
    switch (id) {
      case 'back': case 'forward':
        if (manager.travel(id, place())) { setFinding(undefined); notify('') }
        else notify(id === 'back' ? '没有可返回的位置' : '没有可前进的位置')
        break
      case 'top': case 'bottom': {
        const from = place(true)
        const edge = id === 'top' ? (source ? 0 : 1) :
          (source ? area.current!.value.length : editor.state.doc.content.size - 1)
        if (from.pos !== edge) manager.remember(from)
        return false
      }
      case 'escape':
        if (finding) closeFind()
        else if (focus) setFocus(false)
        else if (typewriter) setTypewriter(false)
        else if (manager.fullscreen) full()
        else return false
        break
      case 'save': case 'saveAs': void files.save(id === 'saveAs'); break
      case 'new': case 'tab': case 'open': case 'sample': files.request(id); break
      case 'window':
        if (desktop) void desktop.NewWindow().catch(() => notify('无法创建窗口'))
        else window.open(location.href, '_blank', 'noopener')
        break
      case 'source': toggleSource(); break
      case 'find': case 'replace': case 'prev': case 'next': search(id); break
      case 'focus': setFocus(!focus); break
      case 'typewriter': setTypewriter(!typewriter); break
      case 'fullscreen': full(); break
      case 'outline': case 'articles': case 'tree':
        setFocus(false); update({ sidebar: true }); setPanel(id)
        break
      case 'sidebar': setFocus(false); update({ sidebar: focus || !prefs.sidebar }); break
      case 'globalSearch': setFinding(undefined); setDialog('globalSearch'); break
      case 'quick': case 'preferences': case 'help': setDialog(id); break
      case 'link': case 'image':
        if (source) return false
        setDialog(id)
        break
      case 'close': manager.close(); break
      case 'quit': if (desktop) manager.quit(); break
      case 'switch': case 'previousTab': manager.step(id === 'switch' ? 1 : -1, place()); break
      case 'reopen': {
        const path = manager.lastClosed()
        if (path) files.request({ path })
        else notify('没有可重新打开的文件')
        break
      }
      case 'zoomIn': case 'zoomOut': case 'reset': {
        const value = id === 'reset' ? 100 : Math.min(200, Math.max(70, manager.zoom + (id === 'zoomIn' ? 10 : -10)))
        manager.setZoom(value)
        if (desktop) void desktop.Zoom(value / 100).catch(() => notify('无法调整显示比例'))
        else update({ size: Math.min(24, Math.max(14, Math.round(17 * value / 100))) })
        notify('显示比例 ' + value + '%')
        break
      }
      default: return false
    }
    return true
  }
  useKeyboard({ editor, active, source: source ? area.current : null, busy: files.busy, run, notify })
  const isSample = initial.sample && !files.path
  const menuItems = [
    ['back', '后退到上一个位置', ArrowLeft], ['forward', '前进到下一个位置', ArrowRight],
    ['new', '新建文档', FilePlus2], ['open', '打开文件', FolderOpen], ['quick', '快速打开', Search],
    ['globalSearch', '全局搜索', Search],
    ['saveAs', '另存为', SaveAll], ['focus', '专注模式', Focus], ['typewriter', '打字机模式', AlignCenter],
    ['fullscreen', '切换全屏', Maximize], ['preferences', '偏好设置', Settings2],
    ['help', '键盘快捷键', Keyboard], ['sample', '使用指南', BookOpen],
  ] as const
  const integrated = desktop && !prefs.titlebar && !manager.fullscreen
  const controls = integrated && !mac && <WindowControls quit={manager.quit} />
  return <div hidden={!active} onMouseDown={integrated ? dragHeader : undefined}
    data-skin={prefs.skin}
    data-frame={integrated ? (mac ? 'mac' : 'custom') : undefined}
    className={'app' + (dark ? ' dark' : '') + (focus ? ' focus' : '') +
      (typewriter ? ' typewriter' : '') + (prefs.serif ? ' serif' : '')}
    style={{ '--font-size': prefs.size + 'px', '--traffic-space': 8800 / manager.zoom + 'px' } as CSSProperties}>
    {integrated && !mac && <ResizeEdges />}
    {!focus && prefs.sidebar && <Sidebar items={items} current={current} jump={jump} recents={paths} previewRef={previewRef}
      request={files.request} prefs={prefs} update={update} path={files.path} panel={panel} setPanel={setPanel} help={() => run('help')} />}
    <main>
      {focus && integrated && <div className="focus-handle">{controls}</div>}
      {!focus && <header>
        {!prefs.sidebar && <Tool title={'展开侧栏 · ' + hint('sidebar')} icon={PanelLeftOpen} action={() => run('sidebar')} />}
        {active && <CursorNav manager={manager} run={run} previewRef={previewRef} headings={items} />}
        <button className="filename" title={(files.path || files.name) + ' · ' + hint('quick')} onClick={() => run('quick')}>
          <FileText /><strong>{files.name}</strong>
          {files.dirty && <span className="dirty" title="有修改尚未保存" />}
        </button>
        <div className="grow" />
        <div className="switch" title={'切换模式 · ' + hint('source')}>
          <button aria-pressed={!source} onClick={() => source && toggleSource()}><PencilLine />编辑</button>
          <button aria-pressed={source} onClick={() => !source && toggleSource()}><CodeXml />源码</button>
        </div>
        <button className="primary save" title={'保存 · ' + hint('save')} disabled={files.busy} onClick={() => void files.save()}><Save />保存</button>
        <div className="anchor">
          <Tool icon={Ellipsis} title="更多操作" action={() => setMore(!more)} />
          {more && <Popover close={() => setMore(false)}>
            {menuItems.map(([action, label, Icon]) => <button key={action} onClick={() => run(action)}>
              <Icon />{label}<kbd>{hint(action)}</kbd></button>)}
            {desktop && <button onClick={() => { setMore(false); void updates.check() }}>
              <ArrowUpCircle />检查更新
            </button>}
          </Popover>}
        </div>
        {controls}
      </header>}
      {!focus && manager.tabs.length > 1 && <div className="doc-tabs" role="tablist" aria-label="打开的文档">
        {manager.tabs.map(t => <div className="doc-tab" key={t.id} data-selected={t.id === session.id}>
          <button role="tab" aria-selected={t.id === session.id} title={t.path || tabName(t)}
            onClick={() => manager.visit(t.id, place())}>{t.dirty && <span className="dirty" />}<span>{tabName(t)}</span></button>
          <Tool icon={X} title={'关闭 ' + tabName(t)} action={() => manager.close(t.id)} />
        </div>)}
      </div>}
      {!focus && !source && <Toolbar editor={editor} find={() => search()} insert={setDialog} />}
      <div className="workspace" data-editor-skin={prefs.editorSkin}
        onMouseDownCapture={startMove} onClickCapture={finishMove}
        onKeyDownCapture={event => {
          if (!event.repeat && !event.shiftKey && !event.nativeEvent.isComposing &&
              ['PageUp', 'PageDown'].includes(event.key)) pendingMove.current = place(true)
        }}
        onKeyUpCapture={event => {
          if (['PageUp', 'PageDown'].includes(event.key)) finishMove()
        }}>
        {finding && active && !manager.searchTarget && <FindBar editor={editor} signal={finding}
          onJump={() => manager.remember(place())} source={source ? area.current : null} onClose={closeFind} />}
        <div className="scroll" ref={scroll} hidden={source}
          onClickCapture={linkClick}>
          <EditorContent editor={editor} />
        </div>
        {active && !source && <TableControls editor={editor} />}
        <textarea hidden={!source} aria-label="Markdown 源码" placeholder="开始写作…" ref={area}
          className="source" spellCheck={false} wrap="off" defaultValue={startInSource.current ? initial.text : ''}
          onInput={sourceChanged} onSelect={e => {
            trackCaret(e.currentTarget.selectionStart)
            locate(e.currentTarget.selectionStart)
            followCursor()
          }} />
        {toast && active && <button role="status" className="toast" onClick={() => notify('')}>{toast}</button>}
      </div>
      <footer>
        <span className="file-state">
          {files.dirty ? <><span className="dirty" />未保存</> : files.path ? <><Check />{desktop ? '已保存' : '本地文件'}</> : isSample ? '示例文档' : '新文档'}
        </span>
        <div className="grow" />
        <span>{words.toLocaleString()} 字</span>
        <span className="status-encoding">UTF-8</span>
        <button onClick={toggleSource} title="切换编辑模式">{source ? 'Markdown 源码' : 'Markdown'}</button>
        {source && !focus && <Tool icon={Search} title="查找与替换" action={() => search()} />}
        {typewriter && <button title="退出打字机模式 · F9" onClick={() => run('typewriter')}><AlignCenter />打字机</button>}
        <button title={focus ? '退出专注 · F8 或 Esc' : '专注模式 · 隐藏侧栏和工具栏，按 F8 退出'} onClick={() => run('focus')}>
          {focus ? <><Minimize />退出专注</> : <><Focus />专注</>}
        </button>
      </footer>
    </main>
    {closing ? <Modal title="保存当前修改？" close={manager.cancel}>
      <p>「{files.name}」有尚未保存的修改。</p>
      <div className="actions">
        <button disabled={files.busy} onClick={() => manager.remove(session.id)}>不保存</button>
        <button disabled={files.busy} onClick={manager.cancel}>取消</button>
        <button className="primary" data-initial-focus disabled={files.busy} onClick={() => void files.save(false, true)}>保存</button>
      </div>
    </Modal> : active && <>
      {dialog === 'preferences' && <PreferencesDialog updates={updates} prefs={prefs} update={update} close={closeDialog} />}
      {dialog === 'help' && <ShortcutHelp close={closeDialog} />}
      {dialog === 'globalSearch' && <GlobalSearch manager={manager} path={files.path} close={closeDialog}
        open={(id, path, query) => {
          setDialog(undefined)
          void files.openResult(id, path, query)
        }} />}
      {dialog === 'quick' && <QuickOpen paths={paths} request={files.request} close={closeDialog} />}
      {dialog === 'image' && <ImageDialog editor={editor} close={closeDialog} />}
      {dialog === 'link' && <LinkDialog editor={editor} close={closeDialog} />}
      {desktop && (!dialog || updates.result) && <UpdateDialog updates={updates} />}
    </>}
  </div>
}
