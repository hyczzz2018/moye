import { useState, useEffect, type MouseEvent } from 'react'
import { Minus, Square, Copy, X } from 'lucide-react'
import { desktop } from './files'
import { Tool } from './ui'

// Only blank header space moves the window. Keep buttons and menus interactive.
export function dragHeader(event: MouseEvent) {
  const target = event.target
  if (event.button !== 0 || !(target instanceof Element) ||
    !target.closest('header, .brand, .focus-handle') || target.closest('button, .popover, .switch')) return
  event.preventDefault()
  if (event.detail === 2) {
    void desktop?.WindowAction('maximize')
    return
  }
  // Starting a native drag on the first press can swallow the second click.
  const { clientX, clientY } = event
  function clear() {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', clear)
    window.removeEventListener('blur', clear)
  }
  function move(e: globalThis.MouseEvent) {
    if (!(e.buttons & 1)) return clear()
    if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 3) return
    clear()
    void desktop?.WindowAction('drag').catch(() => {})
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', clear)
  window.addEventListener('blur', clear)
}

// Route close through the tab manager so unsaved documents still get a prompt.
export function WindowControls({ quit }: { quit: () => void }) {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    const sync = () => { void desktop?.IsMaximized().then(setMaximized) }
    sync()
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [])
  return <div className="window-controls">
    <Tool icon={Minus} title="最小化" action={() => void desktop?.WindowAction('minimize')} />
    <Tool icon={maximized ? Copy : Square} title={maximized ? '还原' : '最大化'} action={() => void desktop?.WindowAction('maximize')} />
    <Tool icon={X} title="关闭窗口" action={quit} />
  </div>
}

// Let the window manager resize from the selected edge, including on HiDPI screens.
export function ResizeEdges() {
  return <>{['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(edge =>
    <div key={edge} className={'resize-edge edge-' + edge} onMouseDown={event => {
      if (event.button !== 0) return
      event.preventDefault()
      void desktop?.Resize(edge).catch(() => {})
    }} />
  )}</>
}
