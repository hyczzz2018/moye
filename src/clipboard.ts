export function copyText(text: string, notify: (message: string) => void, success = '已复制 Markdown') {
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
  if (copied) { notify(success); return }
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(() => notify(success), () => notify('无法访问剪贴板'))
  } else notify('无法访问剪贴板')
}
