import type { NodeViewRenderer } from '@tiptap/core'
import { diagramKind } from './diagrams'
import { requestDiagram } from './diagramQueue'

// Keep a real codeBlock as the document's only stored node. ProseMirror owns
// the code element (selection, history, search, IME); the preview is view-only.
export const codeBlockView: NodeViewRenderer = ({ node, editor, getPos }) => {
  const pre = document.createElement('pre')
  const code = document.createElement('code')
  pre.append(code)
  const language = node.attrs.language
  if (language) code.className = 'language-' + language
  const detected = diagramKind(language)
  if (!detected) return { dom: pre, contentDOM: code }
  const kind = detected

  const dom = document.createElement('div')
  dom.className = 'diagram'
  const bar = document.createElement('div')
  bar.className = 'diagram-bar'
  bar.contentEditable = 'false'
  const title = document.createElement('span')
  title.textContent = kind === 'flow' ? '流程图' : 'Mermaid'
  const edit = document.createElement('button')
  edit.type = 'button'
  const zoom = document.createElement('button')
  zoom.type = 'button'
  zoom.textContent = '原始大小'
  zoom.hidden = true
  bar.append(title, zoom, edit)
  const preview = document.createElement('div')
  preview.className = 'diagram-preview'
  preview.contentEditable = 'false'
  const status = document.createElement('span')
  status.setAttribute('role', 'status')
  status.textContent = '正在绘制…'
  const image = document.createElement('img')
  image.alt = title.textContent + '预览'
  image.draggable = false
  image.hidden = true
  preview.append(status, image)
  dom.append(bar, pre, preview)

  let editing = !node.textContent.trim()
  let failed = false
  let visible = false
  let dirty = true
  let timer: number | undefined
  let cancel: (() => void) | undefined
  let app: Element | null = null
  let dark = false

  function controls() {
    pre.hidden = !(editing || failed)
    edit.textContent = failed ? '定位源码' : editing ? '完成' : '编辑源码'
    edit.setAttribute('aria-expanded', String(!pre.hidden))
    dom.classList.toggle('has-error', failed)
  }
  function editSource() {
    const pos = getPos()
    if (pos === undefined) return
    editing = true
    controls()
    editor.chain().setTextSelection(pos + 1).focus().run()
  }
  edit.onclick = () => {
    if (!editing || failed) return editSource()
    editing = false
    controls()
    edit.focus({ preventScroll: true })
  }
  image.onclick = editSource
  zoom.onclick = () => {
    const original = preview.classList.toggle('original')
    zoom.textContent = original ? '适应宽度' : '原始大小'
  }
  function selection() {
    const inside = editor.state.selection.$head.parent === node
    if (editing === inside || dom.closest('[hidden]')) return
    editing = inside
    controls()
  }
  editor.on('selectionUpdate', selection)

  function error(message: string) {
    failed = true
    image.hidden = zoom.hidden = true
    status.hidden = false
    status.textContent = message
    controls()
  }
  image.onerror = () => error('无法显示图表，请检查图表内容')
  function schedule(delay = 0) {
    clearTimeout(timer)
    cancel?.()
    dirty = true
    if (!visible) return
    timer = window.setTimeout(() => {
      dirty = false
      const source = node.textContent
      if (!source.trim()) return error('请输入图表源码')
      cancel = requestDiagram({ kind, source, dark }, result => {
        if ('error' in result) return error(result.error)
        failed = false
        status.hidden = true
        image.hidden = false
        image.width = Math.ceil(result.width)
        resize()
        // An SVG image has no script execution or access to the editor DOM.
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(result.svg)
        controls()
      })
    }, delay)
  }
  function resize() {
    zoom.hidden = image.hidden || Number(image.getAttribute('width')) <= preview.clientWidth - 20
  }
  const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
  size?.observe(preview)
  function syncTheme() {
    const value = app?.classList.contains('dark') ?? false
    if (dark !== value) {
      dark = value
      schedule()
    }
  }
  const theme = new MutationObserver(syncTheme)
  function show() {
    if (!app) {
      app = dom.closest('.app')
      if (app) theme.observe(app, { attributes: true, attributeFilter: ['class'] })
      syncTheme()
    }
    if (dirty) schedule()
  }
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting
    if (visible) show()
  }, { rootMargin: '300px' })
  controls()
  if (observer) observer.observe(dom)
  else {
    visible = true
    schedule()
  }

  return {
    dom, contentDOM: code,
    update(next) {
      if (next.type !== node.type || next.attrs.language !== language) return false
      const changed = next.textContent !== node.textContent
      node = next
      if (changed) {
        if (editor.isFocused && editor.state.selection.$head.parent === node) editing = true
        controls()
        schedule(220)
      }
      return true
    },
    stopEvent: event => bar.contains(event.target as Node) || preview.contains(event.target as Node),
    ignoreMutation: m => m.type !== 'selection' && !code.contains(m.target),
    destroy() {
      clearTimeout(timer)
      cancel?.()
      observer?.disconnect()
      size?.disconnect()
      theme.disconnect()
      editor.off('selectionUpdate', selection)
    },
  }
}
