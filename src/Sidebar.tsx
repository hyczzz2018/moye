import { useState } from 'react'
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

export function Sidebar({ items, current, jump, recents, request, prefs, update, panel, setPanel, path, help }: {
  items: Heading[]; current: number; jump: (item: Heading) => void; recents: string[]
  request: (action: Request) => void; prefs: Preferences; update: (value: Partial<Preferences>) => void
  panel: Panel; setPanel: (panel: Panel) => void; path: string; help: () => void
}) {
  const nextTheme = { system: 'light', light: 'dark', dark: 'system' } as const
  const labels = { system: '系统', light: '浅色', dark: '深色' }
  const [appearance, setAppearance] = useState(false)
  const baseLevel = items.reduce((a, b) => Math.min(a, b.level), 6)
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
      </> : <>
        {!items.length && <p className="subtle">文档中的标题会显示在这里</p>}
        {items.map((item, i) => <button key={i} className="heading" aria-current={i === current}
          style={{ paddingLeft: 12 + Math.min(4, item.level - baseLevel) * 14 }} title={item.title}
          onClick={() => jump(item)}>
          <small>H{item.level}</small><span>{item.title}</span>
        </button>)}
      </>}
    </nav>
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
