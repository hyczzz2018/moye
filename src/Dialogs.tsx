import { useEffect, useRef, useState } from 'react'
import { FileText, FolderOpen, Search, Check, Monitor, Moon, Sun, Plus, Minus } from 'lucide-react'
import { basename, desktop, mac } from './files'
import { groups, hint } from './shortcuts'
import { Modal, Tool } from './ui'
import type { Editor } from '@tiptap/core'
import { UpdateSettings, type Updates } from './Updates'
import { skins, type Preferences, type Request } from './Sidebar'

export function ShortcutHelp({ close }: { close: () => void }) {
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase().replace(/\s|\+/g, '')
  const sections = groups.map(([heading, rows]) => {
    const matches = rows.filter(([id, label]) => hint(id) &&
      (heading + label + hint(id) + id).toLowerCase().replace(/\s|\+/g, '').includes(query))
    if (!matches.length) return null
    return <section key={heading}><h4>{heading}</h4>{matches.map(([id, name]) =>
      <div key={id}><span>{name}</span><kbd>{hint(id)}</kbd></div>)}</section>
  })
  return <Modal title="键盘快捷键" close={close} className="shortcut-dialog">
    <div className="filter"><Search /><input data-initial-focus type="search" placeholder="搜索操作或按键" aria-label="搜索快捷键"
      value={filter} onChange={e => setFilter(e.target.value)} /></div>
    <div className="key-sheet" key={query}>
      {sections.some(Boolean) ? sections : <p>没有匹配的快捷键</p>}
    </div>
    <small>{mac ? '⌘ Command　⌥ Option　⌃ Control　⇧ Shift' : 'Windows / Linux'}　·　按 Esc 关闭</small>
  </Modal>
}

export function QuickOpen({ paths, request, close }: {
  paths: string[]; request: (action: Request) => void; close: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const results = paths.filter(p => p.toLowerCase().includes(query.trim().toLowerCase()))
  const select = (path?: string) => { close(); request(path ? { path } : 'open') }
  useEffect(() => { list.current?.children[index]?.scrollIntoView?.({ block: 'nearest' }) }, [index])
  return <Modal title="快速打开" className="quick-dialog" close={close}>
    <div className="filter"><Search /><input data-initial-focus aria-label="搜索文件" value={query}
      placeholder="搜索最近打开的文件或同目录文档" onChange={e => { setQuery(e.target.value); setIndex(0) }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === 'Enter') select(results[index])
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const count = results.length + 1
          setIndex((index + (e.key === 'ArrowDown' ? 1 : -1) + count) % count)
        }
      }} /></div>
    <div ref={list} className="quick-results">
      {results.map((path, i) => <button key={path} aria-current={i === index} title={path} onClick={() => select(path)}>
        <FileText /><span>{basename(path)}<small>{path}</small></span>
      </button>)}
      <button aria-current={results.length === index} onClick={() => select()}><FolderOpen />从电脑打开…</button>
    </div>
  </Modal>
}

export function PreferencesDialog({ prefs, update, close, updates }: {
  updates: Updates
  prefs: Preferences; update: (change: Partial<Preferences>) => void; close: () => void
}) {
  return <Modal title="偏好设置" close={close} className="prefs-dialog">
    <div className="setting-row">外观<div className="switch">
      <button aria-pressed={prefs.theme === 'system'} onClick={() => update({ theme: 'system' })}><Monitor />系统</button>
      <button aria-pressed={prefs.theme === 'light'} onClick={() => update({ theme: 'light' })}><Sun />浅色</button>
      <button aria-pressed={prefs.theme === 'dark'} onClick={() => update({ theme: 'dark' })}><Moon />深色</button>
    </div></div>
    <div className="setting-row skin-row">皮肤
      <div className="skin-options" role="group" aria-label="皮肤">
        {skins.map(({ id, name }) => <button key={id} aria-pressed={prefs.skin === id}
          onClick={() => update({ skin: id })}>
          <span className="skin-sample" data-skin={id} aria-hidden="true">
            {prefs.skin === id && <Check />}
          </span>
          {name}
        </button>)}
      </div>
    </div>
    <label className="setting-row">编辑区使用皮肤背景
      <button type="button" className="preference-toggle" role="switch" aria-label="编辑区使用皮肤背景"
        aria-checked={prefs.editorSkin} onClick={() => update({ editorSkin: !prefs.editorSkin })} />
    </label>
    {desktop && <label className="setting-row">显示独立标题栏
      <button type="button" className="preference-toggle" role="switch" aria-label="显示独立标题栏"
        aria-checked={prefs.titlebar} onClick={() => update({ titlebar: !prefs.titlebar })} />
    </label>}
    <div className="setting-row">正文字体<div className="switch">
      <button aria-pressed={!prefs.serif} onClick={() => update({ serif: false })}>无衬线</button>
      <button aria-pressed={prefs.serif} onClick={() => update({ serif: true })}>衬线</button>
    </div></div>
    <div className="setting-row">字号<div className="font-step">
      <Tool icon={Minus} title="缩小字号" disabled={prefs.size <= 14} action={() => update({ size: prefs.size - 1 })} />
      {prefs.size} px
      <Tool icon={Plus} title="增大字号" disabled={prefs.size >= 24} action={() => update({ size: prefs.size + 1 })} />
    </div></div>
    {desktop && <UpdateSettings updates={updates} close={close} />}
    <div className="actions"><button className="primary" onClick={close}><Check />完成</button></div>
  </Modal>
}

export function ImageDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const [alt, setAlt] = useState(() => editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' '))
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  return <Modal title="插入图片" close={close}>
    <form onSubmit={e => {
      e.preventDefault()
      const src = url.trim()
      if (!src || (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^https:\/\//i.test(src))) return setError(true)
      editor.chain().focus().setImage({ src, alt }).run()
      close()
    }}>
      <label>图片地址<input data-initial-focus required placeholder="https:// 或相对路径" value={url}
        onChange={e => { setError(false); setUrl(e.target.value) }} /></label>
      <label>替代文字<input placeholder="描述图片内容" value={alt} onChange={e => setAlt(e.target.value)} /></label>
      <p>{error ? '请填写 HTTPS 地址或相对路径。' : '相对路径会写入 Markdown，编辑区仅显示替代文字。'}</p>
      <div className="actions"><button type="button" onClick={close}>取消</button>
        <button className="primary" type="submit">插入</button></div>
    </form>
  </Modal>
}
