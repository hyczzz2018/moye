import type { Editor } from '@tiptap/core'
import { useEffect } from 'react'
import { actionFor, nativeKeys, searchKeys } from './shortcuts'
import { richCommand, selectionMarkdown } from './richCommands'
import { sourceCommand } from './sourceCommands'
import { insertMathBlock } from './markdown'

type Options = {
  editor: Editor; active: boolean; source: HTMLTextAreaElement | null
  busy: boolean; run: (id: string) => boolean; notify: (message: string) => void
}

function copyText(text: string, notify: Options['notify']) {
  if (!text) { notify('请先选择要复制的内容'); return }
  // Use the browser's trusted copy event while the key is still pressed.
  let copied = false
  const write = (event: ClipboardEvent) => {
    if (!event.clipboardData) return
    event.preventDefault()
    event.stopImmediatePropagation()
    event.clipboardData.setData('text/plain', text)
    copied = true
  }
  document.addEventListener('copy', write, true)
  try { document.execCommand?.('copy') } catch { /* fall through */ }
  finally { document.removeEventListener('copy', write, true) }
  if (copied) { notify('已复制 Markdown'); return }
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(() => notify('已复制 Markdown'), () => notify('无法访问剪贴板'))
  } else notify('无法访问剪贴板')
}

export function useKeyboard({ editor, active, source, busy, run, notify }: Options) {
  useEffect(() => {
    if (!active) return
    let plainUntil = 0
    function plainPaste(e: ClipboardEvent) {
      if (performance.now() > plainUntil || !e.clipboardData || source ||
        !(e.target instanceof Element && e.target.closest('.tiptap'))) return
      plainUntil = 0
      const value = e.clipboardData.getData('text/plain')
      if (!value) return
      e.preventDefault()
      e.stopPropagation()
      editor.view.pasteText(value)
    }
    function onKey(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
      if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r')) {
        e.preventDefault()
        return
      }
      if (document.querySelector('dialog[open]') || busy) return
      if (e.key === 'Escape') {
        if (document.querySelector('.popover')) return
        if (run('escape')) { e.stopPropagation(); e.preventDefault() }
        return
      }
      const action = actionFor(e)
      if (!action || nativeKeys.has(action)) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('input:not([type=checkbox]), .find-bar, select') && !searchKeys.has(action)) return
      if (action === 'plain') { plainUntil = performance.now() + 600; return }
      plainUntil = 0
      const tab = action === 'tabIndent' || action === 'tabOutdent'
      // Leave native Tab navigation and ProseMirror's cell/code/list keymap intact.
      if (tab && (!source || target !== source)) return
      const id = tab ? (e.shiftKey ? 'outdent' : 'indent') : action
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat && !['next','prev','zoomIn','zoomOut','deleteWord','indent','outdent'].includes(id)) return
      if (run(id)) return
      if (id === 'copyMd') {
        const text = source ? source.value.slice(source.selectionStart, source.selectionEnd) : selectionMarkdown(editor)
        copyText(text, notify)
        return
      }
      if (source) { sourceCommand(source, id); return }
      if (!editor.isFocused) editor.view.focus()
      if (id === 'math') {
        if (!insertMathBlock(editor)) notify('请在普通段落中插入公式')
      } else richCommand(editor, id)
    }
    // Capture before Tiptap's default bindings (in particular Mod-E and Mod-Shift-1).
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('paste', plainPaste, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('paste', plainPaste, true)
    }
  })
}
