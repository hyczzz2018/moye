import { useEffect, useMemo, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import {
  AlignLeft, Check, Clock3, FileText, FolderOpen, Monitor, Moon, PanelLeftClose, Plus, Sun,
  Type, Minus, BookOpen, FolderTree, Folder, ChevronRight, Keyboard,
} from 'lucide-react'
import { basename, desktop, mod, type Theme } from './files'
import type { Heading } from './document'
import { Popover, Tool } from './ui'
import { hint } from './shortcuts'

export const skins = [
  { id: 'orchid', name: '幽兰' },
  { id: 'paper', name: '素笺' },
  { id: 'sky', name: '天青' },
  { id: 'mist', name: '紫烟' },
] as const
export type Preferences = {
  theme: Theme; skin: typeof skins[number]['id']; editorSkin: boolean; titlebar: boolean
  size: number; serif: boolean; sidebar: boolean
}
export type Request = 'new' | 'open' | 'quit' | 'sample' | 'tab' | { path: string }
export type Panel = 'outline' | 'articles' | 'tree'

type OutlineProps = { items: Heading[]; current: number; jump: (item: Heading) => void }
type Branch = { item: Heading; index: number; children: Branch[]; end: number }

// Use the nearest less-indented heading, even when authors skip levels.
function branches(items: Heading[]) {
  const roots: Branch[] = []
  const stack: Branch[] = []
  items.forEach((item, index) => {
    while (stack.length && stack.at(-1)!.item.level >= item.level) stack.pop()!.end = index
    const group = stack.at(-1)?.children ?? roots
    const branch = { item, index, children: [], end: items.length }
    group.push(branch)
    stack.push(branch)
  })
  return roots
}

function revealHeading(row: HTMLButtonElement | null) {
  const nav = row?.closest('nav')
  if (!row || !nav) return
  const bounds = nav.getBoundingClientRect()
  const { top, bottom } = row.getBoundingClientRect()
  if (top < bounds.top) nav.scrollTop -= bounds.top - top
  else if (bottom > bounds.bottom) nav.scrollTop += bottom - bounds.bottom
}

export function Outline({ items, current, jump, visible = true }: OutlineProps & { visible?: boolean }) {
  const roots = useMemo(() => branches(items), [items])
  const [folds, setFolds] = useState(() => new Map<number, string>())
  useEffect(() => {
    // Reveal only the ancestors of a new destination. Keep sibling folds intact.
    setFolds(previous => {
      let next = previous
      let group = roots
      while (group.length) {
        const parent = group.find(b => b.index < current && current < b.end)
        if (!parent) break
        if (next.has(parent.index)) {
          if (next === previous) next = new Map(previous)
          next.delete(parent.index)
        }
        group = parent.children
      }
      return next
    })
  }, [current])
  function render({ item, index, end, children }: Branch, depth: number): ReactNode {
    const folded = folds.get(index) === item.title
    const selected = index === current || (folded && index < current && current < end)
    function toggle() {
      const next = new Map(folds)
      if (folded) next.delete(index)
      else next.set(index, item.title)
      setFolds(next)
    }
    return <li key={index} className="outline-entry" style={{ '--indent': depth * 17 + 'px' } as CSSProperties}>
      <div className="outline-row">
        {children.length > 0 && <button className="fold" aria-expanded={!folded}
          aria-label={(folded ? '展开' : '折叠') + item.title} onClick={toggle}><ChevronRight /></button>}
        <button className="heading" aria-current={selected} ref={selected ? revealHeading : null} data-pos={item.pos}
          title={'H' + item.level + ' · ' + item.title} onClick={() => jump(item)}><span>{item.title}</span></button>
      </div>
      {children.length > 0 && !folded && <ul className={children.some(c => c.children.length) ? '' : 'leaves'}>
        {children.map(child => render(child, depth + 1))}
      </ul>}
    </li>
  }
  return visible ? <ul className="outline">{roots.map(branch => render(branch, 0))}</ul> : null
}

export function Sidebar({ items, current, jump, recents, request, prefs, update, panel, setPanel, path, help, previewRef }: OutlineProps & {
  recents: string[]; previewRef: RefObject<HTMLDivElement | null>
  request: (action: Request) => void; prefs: Preferences; update: (value: Partial<Preferences>) => void
  panel: Panel; setPanel: (panel: Panel) => void; path: string; help: () => void
}) {
  const nextTheme = { system: 'light', light: 'dark', dark: 'system' } as const
  const labels = { system: '系统', light: '浅色', dark: '深色' }
  const [appearance, setAppearance] = useState(false)
  const dirs = new Map<string,string[]>()
  if (panel === 'tree') for (const file of recents) {
    const dir = file.slice(0, -basename(file).length).replace(/[\\/]$/, '')
    if (!dirs.has(dir)) dirs.set(dir, [])
    dirs.get(dir)!.push(file)
  }
  const row = (file: string) => <button key={file} aria-current={path === file} title={file}
    onClick={() => request({ path: file })}><FileText /><span>{basename(file)}</span></button>
  return <aside>
    <div className="brand">
      <img src="/moye.svg" width="30" height="30" alt="" />
      <strong>墨页</strong>
      <div className="grow" />
      <Tool icon={PanelLeftClose} title={'收起侧栏 · ' + hint('sidebar')} action={() => update({ sidebar: false })} />
    </div>
    <div className="file-actions">
      <button onClick={() => request('new')} title={'新建 · ' + mod + '+N'}><Plus />新建</button>
      <button onClick={() => request('open')} title={'打开 · ' + mod + '+O'}><FolderOpen />打开</button>
    </div>
    <div className="nav-tabs">
      <button aria-pressed={panel === 'outline'} title={hint('outline')} onClick={() => setPanel('outline')}><AlignLeft />大纲</button>
      {desktop ? <>
        <button aria-pressed={panel === 'articles'} title={hint('articles')} onClick={() => setPanel('articles')}><Clock3 />文档</button>
        <button aria-pressed={panel === 'tree'} aria-label="文件树" title={'文件树 · ' + hint('tree')} onClick={() => setPanel('tree')}><FolderTree /></button>
        </>
        : <button onClick={() => request('sample')}><BookOpen />指南</button>}
    </div>
    <nav aria-label={panel === 'tree' ? '文件树' : panel === 'articles' ? '文档列表' : '文档大纲'}>
      {panel === 'tree' ? <>
        {[...dirs].map(([dir, files]) => <details key={dir} open>
          <summary title={dir}><ChevronRight /><Folder /><span>{basename(dir) || dir}</span></summary>
          {files.map(row)}
        </details>)}
        {!dirs.size && <p className="subtle">打开文档后，可在这里查看同目录文件。</p>}
      </> : panel === 'articles' ? <>
        {recents.map(row)}
        <button onClick={() => request('sample')}><BookOpen /><span>使用指南.md</span></button>
      </> : !items.length && <p className="subtle">文档中的标题会显示在这里</p>}
      <Outline items={items} current={current} jump={jump} visible={panel === 'outline'} />
    </nav>
    <div ref={previewRef} className="cursor-preview-slot" />
    <div className="landscape" aria-hidden />
    <div className="side-foot">
      <div className="anchor">
        <button onClick={() => setAppearance(!appearance)}><Type />排版</button>
        {appearance && <Popover align="up" close={() => setAppearance(false)}>
          <div className="font-step">
            <Tool icon={Minus} title="缩小字号" disabled={prefs.size <= 14} action={() => update({ size: prefs.size - 1 })} />
            {prefs.size} px
            <Tool icon={Plus} title="增大字号" disabled={prefs.size >= 24} action={() => update({ size: prefs.size + 1 })} />
          </div>
          <hr />
          <button onClick={() => update({ serif: false })}>无衬线体{!prefs.serif && <Check />}</button>
          <button onClick={() => update({ serif: true })}>衬线体{prefs.serif && <Check />}</button>
        </Popover>}
      </div>
      <div className="grow" />
      <Tool icon={Keyboard} title="快捷键速查 · F1" action={help} />
      <Tool icon={{ system: Monitor, light: Sun, dark: Moon }[prefs.theme]}
        title={labels[prefs.theme] + ' · 切换到' + labels[nextTheme[prefs.theme]]}
        action={() => update({ theme: nextTheme[prefs.theme] })} />
    </div>
  </aside>
}
