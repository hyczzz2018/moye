import { useState } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import {
  Bold, ChevronDown, Code, Italic, Link2, List, ListChecks, ListOrdered, Minus, Plus,
  Quote, Redo2, Search, SquareCode, Strikethrough, Table2, Undo2, Trash2, Unlink2, Underline, Image, Workflow,
} from 'lucide-react'
import { Modal, Popover, Tool } from './ui'
import { hint } from './shortcuts'
import { templates } from './diagrams'
import { isFragment } from './anchors'

export function LinkDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const existing = editor.getAttributes('link').href as string | undefined
  const [url, setUrl] = useState(existing ?? '')
  const [label, setLabel] = useState('')
  const [error, setError] = useState(false)
  const needsLabel = editor.state.selection.empty && !existing
  return <Modal title={existing ? '编辑链接' : '插入链接'} close={close}>
    <form onSubmit={e => {
      e.preventDefault()
      const href = url.trim()
      try {
        if (!isFragment(href)) {
          if (!/^https?:\/\//i.test(href)) return setError(true)
          new URL(href)
        }
      } catch { setError(true); return }
      const commands = editor.chain().focus()
      if (needsLabel) {
        commands.insertContent({ type: 'text', text: label.trim() || href, marks: [{ type: 'link', attrs: { href } }] })
      } else {
        commands.extendMarkRange('link').setLink({ href })
      }
      commands.run()
      close()
    }}>
      {needsLabel && <label>显示文字<input value={label} placeholder="留空时使用网址" onChange={e => setLabel(e.target.value)} /></label>}
      <label>网址或文档锚点<input value={url} data-initial-focus required placeholder="https:// 或 #section" onChange={e => { setUrl(e.target.value); setError(false) }} /></label>
      {error && <p>请输入完整的 HTTP、HTTPS 网址或以 # 开头的锚点。</p>}
      <div className="actions">
        {existing && <button type="button" onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); close() }}><Unlink2 />移除链接</button>}
        <button type="button" onClick={close}>取消</button>
        <button className="primary" type="submit">确定</button>
      </div>
    </form>
  </Modal>
}

const levels = [1, 2, 3, 4, 5, 6] as const
export function Toolbar({ editor, find, insert }: { editor: Editor; find: () => void; insert: (type:'link' | 'image') => void }) {
  const [menu, setMenu] = useState<'heading' | 'table' | 'diagram' | null>(null)
  const close = () => setMenu(null)
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      level: e.getAttributes('heading').level,
      bold: e.isActive('bold'), italic: e.isActive('italic'), strike: e.isActive('strike'), underline: e.isActive('underline'),
      code: e.isActive('code'), link: e.isActive('link'),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'),
      quote: e.isActive('blockquote'), block: e.isActive('codeBlock'), table: e.isActive('table'),
      canInsertDiagram: e.state.selection.empty && e.state.selection.$from.depth === 1 && !e.state.selection.$from.parent.type.spec.code,
      undo: e.can().undo(), redo: e.can().redo(),
    }),
  })
  const command = () => editor.chain().focus()
  function diagram(template: keyof typeof templates) {
    if (state.canInsertDiagram) command().insertContent({
      type: 'codeBlock', attrs: { language: template === 'flow' ? 'flow' : 'mermaid' },
      content: [{ type: 'text', text: templates[template] }],
    }).run()
    close()
  }
  return <div className="toolbar" role="toolbar" aria-label="文本格式">
    <Tool className="optional" icon={Undo2} title={'撤销 · ' + hint('undo')} disabled={!state.undo} action={() => command().undo().run()} />
    <Tool className="optional" icon={Redo2} title={'重做 · ' + hint('redo')} disabled={!state.redo} action={() => command().redo().run()} />
    <span className="sep optional" />
    <div className="anchor">
      <button className="level" title="段落样式" onMouseDown={e => e.preventDefault()} onClick={() => setMenu(menu === 'heading' ? null : 'heading')}>
        {state.level ? '标题 ' + state.level : '正文'}<ChevronDown />
      </button>
      {menu === 'heading' && <Popover align="left" close={close}>
        <button onClick={() => { command().setParagraph().run(); close() }}>正文<kbd>{hint('paragraph')}</kbd></button>
        {levels.map(level => <button key={level} onClick={() => { command().setHeading({ level }).run(); close() }}>
          标题 {level} <kbd>{hint('heading' + level)}</kbd>
        </button>)}
      </Popover>}
    </div>
    <span className="sep" />
    <Tool icon={Bold} title={'加粗 · ' + hint('bold')} active={state.bold} action={() => command().toggleBold().run()} />
    <Tool icon={Italic} title={'斜体 · ' + hint('italic')} active={state.italic} action={() => command().toggleItalic().run()} />
    <Tool icon={Underline} title={'下划线 · ' + hint('underline')} active={state.underline} action={() => command().toggleUnderline().run()} />
    <Tool icon={Strikethrough} title={'删除线 · ' + hint('strike')} active={state.strike} action={() => command().toggleStrike().run()} />
    <Tool icon={Code} title={'行内代码 · ' + hint('code')} active={state.code} action={() => command().toggleCode().run()} />
    <Tool icon={Link2} title={'链接 · ' + hint('link')} active={state.link} action={() => insert('link')} />
    <Tool icon={Image} className="optional" title={'图片 · ' + hint('image')} action={() => insert('image')} />
    <span className="sep" />
    <Tool icon={List} title={'无序列表 · ' + hint('bullet')} active={state.bullet} action={() => command().toggleBulletList().run()} />
    <Tool icon={ListOrdered} title={'有序列表 · ' + hint('ordered')} active={state.ordered} action={() => command().toggleOrderedList().run()} />
    <Tool icon={ListChecks} title="任务清单" active={state.task} action={() => command().toggleTaskList().run()} />
    <span className="sep" />
    <Tool icon={Quote} title={'引用 · ' + hint('quote')} active={state.quote} action={() => command().toggleBlockquote().run()} />
    <Tool icon={SquareCode} title={'代码块 · ' + hint('fence')} active={state.block} action={() => command().toggleCodeBlock().run()} />
    <div className="anchor">
      <Tool icon={Workflow} title="插入图表" disabled={!state.canInsertDiagram}
        action={() => setMenu(menu === 'diagram' ? null : 'diagram')} />
      {menu === 'diagram' && <Popover close={close}>
        <button onClick={() => diagram('flowchart')}>流程图<kbd>Mermaid</kbd></button>
        <button onClick={() => diagram('sequence')}>时序图<kbd>Mermaid</kbd></button>
        <button onClick={() => diagram('flow')}>传统流程图<kbd>flow</kbd></button>
      </Popover>}
    </div>
    <div className="anchor">
      <Tool icon={Table2} title={state.table ? '编辑表格' : '插入表格 · ' + hint('table')} active={state.table} action={() => {
        if (state.table) setMenu(menu === 'table' ? null : 'table')
        else command().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
      }} />
      {menu === 'table' && <Popover close={close}>
        <button onClick={() => { command().addRowAfter().run(); close() }}><Plus />下方插入行</button>
        <button onClick={() => { command().addColumnAfter().run(); close() }}><Plus />右侧插入列</button>
        <button onClick={() => { command().deleteRow().run(); close() }}><Minus />删除当前行</button>
        <button onClick={() => { command().deleteColumn().run(); close() }}><Minus />删除当前列</button>
        <button onClick={() => { command().deleteTable().run(); close() }}><Trash2 />删除表格</button>
      </Popover>}
    </div>
    <div className="grow" />
    <Tool icon={Search} title={'查找与替换 · ' + hint('find')} action={find} />
  </div>
}
