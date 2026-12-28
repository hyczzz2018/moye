import type { MouseEvent } from 'react'
import { Minus, Square, X } from 'lucide-react'
import { desktop } from './files'
import { Tool } from './ui'

// Only blank header space moves the window. Keep buttons and menus interactive.
export function dragHeader(event: MouseEvent) {
  const target = event.target
  if (event.button !== 0 || !(target instanceof Element) ||
    !target.closest('header, .brand, .focus-handle') || target.closest('button, .popover, .switch')) return
  event.preventDefault()
  void desktop?.WindowAction(event.detail === 2 ? 'maximize' : 'drag').catch(() => {})
}

// Route close through the tab manager so unsaved documents still get a prompt.
export function WindowControls({ quit }: { quit: () => void }) {
  return <div className="window-controls">
    <Tool icon={Minus} title="最小化" action={() => void desktop?.WindowAction('minimize')} />
    <Tool icon={Square} title="最大化或还原" action={() => void desktop?.WindowAction('maximize')} />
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
