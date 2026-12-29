import { useLayoutEffect, useState, type CSSProperties } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import { AlignCenter, AlignLeft, AlignRight, Columns3, Ellipsis, Minus, Plus, Rows3 } from 'lucide-react'
import { alignColumn, currentCell, insertTablePart } from './tableCommands'
import { Popover, Tool } from './ui'
import './tableControls.css'

// Use the space beside a short heading when available. Never lay controls
// over a long title, paragraph, image or a preceding table.
function fitsAbove(wrapper: Element, table: DOMRect) {
  // The previous paragraph may be outside a containing quote or list.
  if (!wrapper.parentElement?.classList.contains('tiptap')) return false
  const previous = wrapper.previousElementSibling
  if (!previous || previous.getBoundingClientRect().bottom < table.top - 54) return true
  if (!previous.matches('p,h1,h2,h3,h4,h5,h6')) return false
  const range = document.createRange()
  range.selectNodeContents(previous)
  return !Array.from(range.getClientRects()).some(r => r.bottom > table.top - 54 && r.right > table.right - 296)
}

function measure(editor: Editor, pos: number, scroll: HTMLElement) {
  const cell = editor.view.nodeDOM(pos)
  if (!(cell instanceof HTMLTableCellElement)) return null
  const table = cell.closest('table')
  const wrapper = table?.closest('.tableWrapper')
  if (!table || !wrapper) return null
  const viewport = scroll.getBoundingClientRect()
  const bounds = wrapper.getBoundingClientRect()
  const c = cell.getBoundingClientRect()
  if (c.bottom < viewport.top || c.top > viewport.bottom || c.right <= bounds.left || c.left >= bounds.right) return null

  const left = bounds.left - viewport.left
  const top = bounds.top - viewport.top
  const right = left + bounds.width
  const x = c.right - viewport.left
  const y = c.bottom - viewport.top
  const compact = top < 51 || bounds.width < 296 || !fitsAbove(wrapper, bounds)
  const stripTop = compact
    ? Math.min(scroll.clientHeight - 28, Math.max(3, top + 15, y - c.height / 2 - 11))
    : top - 50
  const below = scroll.clientHeight - stripTop - (compact ? 24 : 36)
  const up = below < (compact ? 265 : 168) && stripTop > below
  const room = up ? stripTop : below
  // Keep the compact popover away from the active row, even on a wrapped cell.
  const gap = compact ? Math.max(6, Math.min(c.height / 2 - 5, room / 3)) : 6
  return {
    left, top, x, y, right, compact, up, stripTop,
    gap, room: Math.max(0, room - gap - 6),
    clip: { left: left - 2, width: bounds.width + 4 },
    mark: { left: c.left - bounds.left + 2, top: c.top - viewport.top, width: c.width, height: c.height },
    header: table.rows[0].getBoundingClientRect().height,
    height: table.getBoundingClientRect().height,
    showColumn: top >= 12 && x <= right + 1,
    showRow: y < scroll.clientHeight - 11 && y > 11,
  }
}

export function TableControls({ editor }: { editor: Editor }) {
  const cell = useEditorState({ editor, selector: () => currentCell(editor) })
  return cell && <CellTools key={cell.pos} editor={editor} cell={cell} />
}

function CellTools({ editor, cell }: { editor: Editor; cell: NonNullable<ReturnType<typeof currentCell>> }) {
  const [box, setBox] = useState<ReturnType<typeof measure>>(null)
  const [more, setMore] = useState(false)
  useLayoutEffect(() => {
    const scroll = editor.view.dom.closest<HTMLElement>('.scroll')
    if (!scroll) return
    let frame = 0
    const refresh = () => {
      frame = 0
      if (editor.isDestroyed) return
      const bounds = measure(editor, cell.pos, scroll)
      if (!bounds) setMore(false)
      setBox(bounds)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(refresh) }
    const sizes = new ResizeObserver(schedule)
    sizes.observe(scroll)
    sizes.observe(editor.view.dom)
    const element = editor.view.nodeDOM(cell.pos)
    if (element instanceof Element) {
      sizes.observe(element)
      const wrapper = element.closest('.tableWrapper')
      if (wrapper) sizes.observe(wrapper)
    }
    // Capture includes the table's own horizontal scrollbar.
    scroll.addEventListener('scroll', schedule, true)
    editor.on('update', schedule)
    refresh()
    return () => {
      cancelAnimationFrame(frame)
      scroll.removeEventListener('scroll', schedule, true)
      editor.off('update', schedule)
      sizes.disconnect()
    }
  }, [editor, cell.pos])
  if (!box) return null

  const close = () => setMore(false)
  function insert(axis: 'row' | 'column', before = false) {
    close()
    insertTablePart(editor, axis, before)
  }
  const alignment = ([
    ['left', '列左对齐', AlignLeft], ['center', '列居中', AlignCenter], ['right', '列右对齐', AlignRight],
  ] as const).map(([align, title, Icon]) =>
    <Tool key={align} icon={Icon} title={title} active={cell.align === align}
      action={() => { close(); alignColumn(editor, align) }} />)
  const row = <button className="insert-row" title="下方插入行" onClick={() => insert('row')}><Rows3 />加行</button>
  const column = <button className="insert-column" title="右侧插入列" onClick={() => insert('column')}><Columns3 />加列</button>
  const strip: CSSProperties = box.compact
    ? { left: box.right + 3, top: box.stripTop }
    : { right: 'calc(100% - ' + box.right + 'px)', top: box.stripTop }
  return <div className="table-controls" role="group" aria-label="表格操作" onMouseDown={e => e.preventDefault()}>
    <div className="table-clip" style={box.clip}>
      <div className="table-cell-mark" style={box.mark} />
      <div className="table-header-mark" style={{ ...box.mark, top: box.top, height: box.header }} />
    </div>
    <div className="table-strip" data-compact={box.compact} data-up={box.up}
      style={{ ...strip, '--menu-room': box.room + 'px', '--menu-gap': box.gap + 'px' } as CSSProperties}>
      {!box.compact && <>{alignment}<span className="sep" />{row}{column}<span className="sep" /></>}
      <div className="anchor">
        <button className="icon-btn" title="更多表格操作" aria-label="更多表格操作" aria-expanded={more}
          onClick={() => setMore(!more)}><Ellipsis /></button>
        {more && <Popover close={close}>
          {box.compact && <><div className="table-align">{alignment}</div>{row}{column}</>}
          <button onClick={() => insert('row', true)} disabled={cell.header}><Plus />上方插入行</button>
          <button onClick={() => insert('column', true)}><Plus />左侧插入列</button>
          <hr />
          <button disabled={cell.header} onClick={() => { close(); editor.chain().focus().deleteRow().run() }}>
            <Minus />删除当前行</button>
          <button disabled={cell.onlyColumn} onClick={() => { close(); editor.chain().focus().deleteColumn().run() }}>
            <Minus />删除当前列</button>
        </Popover>}
      </div>
    </div>
    {box.showRow && <button className="table-add insert-row" style={{ left: box.left - 26, top: box.y - 11 }}
      title="下方插入行" aria-label="下方插入行" onClick={() => insert('row')}><Plus /></button>}
    {box.showColumn && <button className="table-add insert-column" style={{ left: box.x - 11, top: box.top - 11 }}
      title="右侧插入列" aria-label="右侧插入列" onClick={() => insert('column')}><Plus /></button>}
    <div className="table-row-line" style={{ left: box.left - 4, top: box.y - 1, width: box.right - box.left + 4 }} />
    {box.showColumn && <div className="table-col-line" style={{ left: box.x - 1, top: box.top + 11, height: box.height - 11 }} />}
  </div>
}
