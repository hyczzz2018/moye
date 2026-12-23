import { copyText } from './clipboard'

function tool(parent: HTMLElement, label: string, path: string, action: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.title = label
  button.setAttribute('aria-label', label)
  button.onclick = action
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const icon = document.createElementNS(ns, 'path')
  icon.setAttribute('d', path)
  svg.append(icon)
  button.append(svg)
  parent.append(button)
  return button
}

// Only the preview changes. Keep the document, selection and scroll height
// independent of zoom, including when the same viewer moves into a dialog.
export function diagramZoom(preview: HTMLElement, image: HTMLImageElement, source: () => string) {
  const viewer = document.createElement('div')
  viewer.className = 'diagram-viewer'
  viewer.hidden = true
  const actions = document.createElement('div')
  actions.className = 'diagram-actions'
  const canvas = document.createElement('div')
  canvas.className = 'diagram-canvas'
  canvas.append(image)
  const pad = document.createElement('div')
  pad.className = 'diagram-pad'
  pad.setAttribute('role', 'group')
  pad.setAttribute('aria-label', '图表缩放和平移')
  const dialog = document.createElement('dialog')
  dialog.className = 'diagram-dialog'
  dialog.setAttribute('aria-label', '展开图表')
  const feedback = document.createElement('span')
  feedback.setAttribute('role', 'status')
  actions.append(feedback)
  viewer.append(actions, canvas, pad)
  preview.append(viewer, dialog)

  let w = 0, h = 0
  let factor = 1, x = 0, y = 0
  let inlineView = { factor, x, y }
  let timer: number | undefined
  const expand = tool(actions, '展开图表', 'M2 12h20M7 7l-5 5 5 5M17 7l5 5-5 5', () => {
    inlineView = { factor, x, y }
    preview.style.height = preview.offsetHeight + 'px'
    dialog.append(viewer)
    dialog.showModal()
    expand.hidden = true
    close.hidden = false
    close.focus({ preventScroll: true })
    reset()
  })
  const close = tool(actions, '收起图表', 'M5 5l14 14M5 19L19 5', () => dialog.close())
  close.hidden = true
  dialog.onclose = () => {
    preview.prepend(viewer)
    preview.style.height = ''
    expand.hidden = false
    close.hidden = true
    factor = inlineView.factor
    x = inlineView.x
    y = inlineView.y
    draw()
    expand.focus({ preventScroll: true })
  }
  dialog.onclick = event => { if (event.target === dialog) dialog.close() }
  tool(actions, '复制图表源码', 'M9 3h12v12H9zM5 9H3v12h12v-2', () => {
    copyText(source(), message => {
      feedback.textContent = message
      clearTimeout(timer)
      timer = window.setTimeout(() => { feedback.textContent = '' }, 1800)
    }, '已复制')
  })

  const lens = 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6M7 10h6'
  tool(pad, '向上移动', 'M7 14l5-5 5 5', () => move(0, -48))
  const plus = tool(pad, '放大图表', lens + 'M10 7v6', () => zoom(1.25))
  tool(pad, '向左移动', 'M14 7l-5 5 5 5', () => move(-48, 0))
  tool(pad, '重置视图', 'M3 4v6h6M21 20v-6h-6M3 10a9 9 0 0 1 16-3M21 14a9 9 0 0 1-16 3', reset)
  tool(pad, '向右移动', 'M10 7l5 5-5 5', () => move(48, 0))
  tool(pad, '向下移动', 'M7 10l5 5 5-5', () => move(0, 48))
  const minus = tool(pad, '缩小图表', lens, () => zoom(1 / 1.25))

  function draw() {
    if (!w || viewer.hidden) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    // Keep labels clear of the controls at the initial scale, even on hover.
    const usable = Math.max(width / 2, width - 2 * (pad.offsetWidth + 8))
    const fit = Math.min(usable / w, height / h, dialog.open ? 2 : 1)
    const scale = fit * factor
    // Keep at least part of the diagram reachable after panning.
    const limit = (offset: number, span: number) => Math.sign(offset) * Math.min(Math.abs(offset), Math.max(0, span / 2 - 40))
    x = limit(x, width + w * scale)
    y = limit(y, height + h * scale)
    image.style.width = w * scale + 'px'
    image.style.transform = 'translate(-50%, -50%) translate(' + x + 'px, ' + y + 'px)'
    plus.disabled = factor >= 16
    minus.disabled = factor <= .25
  }
  function reset() {
    factor = 1
    x = y = 0
    draw()
  }
  function move(dx: number, dy: number) {
    x += dx
    y += dy
    draw()
  }
  function zoom(multiplier: number, cx = 0, cy = 0) {
    const next = Math.max(.25, Math.min(16, factor * multiplier))
    x = cx + (x - cx) * next / factor
    y = cy + (y - cy) * next / factor
    factor = next
    draw()
  }
  canvas.addEventListener('wheel', event => {
    if (!dialog.open && !event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    const rect = canvas.getBoundingClientRect()
    const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 32)
    zoom(Math.exp(-Math.max(-.25, Math.min(.25, delta / 450))),
      event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)
  }, { passive: false })

  let start: { id: number; x: number; y: number } | undefined
  let dragged = false
  canvas.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return
    start = { id: event.pointerId, x: event.clientX, y: event.clientY }
    dragged = false
    if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId)
  }
  canvas.onpointermove = event => {
    if (start?.id !== event.pointerId) return
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (!dragged && Math.hypot(dx, dy) < 4) return
    dragged = true
    move(dx, dy)
    start.x = event.clientX
    start.y = event.clientY
  }
  canvas.onlostpointercapture = () => { start = undefined }
  canvas.onpointercancel = () => { dragged = false }
  canvas.addEventListener('click', event => {
    if (dragged || dialog.open) event.stopPropagation()
    dragged = false
  }, true)
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
  observer?.observe(canvas)
  return {
    show(width: number, height: number) {
      w = width
      h = height
      viewer.hidden = false
      canvas.style.aspectRatio = w + ' / ' + h
      canvas.style.setProperty('--natural-height', Math.ceil(h) + 'px')
      draw()
    },
    hide() {
      if (dialog.open) dialog.close()
      viewer.hidden = true
    },
    destroy() {
      clearTimeout(timer)
      observer?.disconnect()
      dialog.onclose = null
      if (dialog.open) dialog.close()
    },
  }
}
