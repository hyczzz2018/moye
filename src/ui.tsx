import { useEffect, useRef, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { X } from 'lucide-react'

export function Tool({ icon: Icon, title, active, disabled, action, className = '' }: {
  icon: LucideIcon; title: string; active?: boolean; disabled?: boolean; action: () => void; className?: string
}) {
  return <button className={'icon-btn ' + className} aria-pressed={active} title={title} aria-label={title}
    disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={action}>
    <Icon />
  </button>
}

export function Popover({ close, children, align = 'right' }: {
  close: () => void; children: ReactNode; align?: 'left' | 'right' | 'up'
}) {
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const click = (e: Event) => { if (!menu.current?.parentElement?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    document.addEventListener('pointerdown', click)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', click)
      document.removeEventListener('keydown', key, true)
    }
  }, [close])
  return <div ref={menu} className={'popover ' + align} onMouseDown={e => e.preventDefault()}>{children}</div>
}

export function Modal({ title, close, children, className }: { title: string; close: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    return () => el.close()
  }, [])
  return <dialog ref={ref} className={className} aria-label={title}
    onKeyDown={e => {
      if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.keyCode === 229) return
      e.preventDefault()
      e.stopPropagation()
      close()
    }}
    onCancel={e => { e.preventDefault(); close() }}>
    <div className="modal-title"><h3>{title}</h3><Tool icon={X} title="关闭" action={close} /></div>
    {children}
  </dialog>
}
