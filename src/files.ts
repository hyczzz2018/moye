type LocalFile = {
  handle?: FileSystemFileHandle
  lastModified?: number
  size?: number
  eol: string
  bom: boolean
}
export type Note = { path: string; text: string; sample?: boolean; local?: LocalFile }
export type Theme = 'system' | 'light' | 'dark'
export type ReleaseUpdate = { version: string; notes: string; url: string; package: string | null }
export type Host = {
  CheckUpdates(): Promise<ReleaseUpdate | null>
  FollowLink(base: string, target: string, web: boolean): Promise<Note | null>
  IsMaximized(): Promise<boolean>
  Appearance(theme: Theme): Promise<void>
  Titlebar(visible: boolean): Promise<void>
  WindowAction(action: 'drag' | 'maximize' | 'minimize' | 'hide'): Promise<void>
  Resize(edge: string): Promise<void>
  StartupFile(): Promise<Note | null>
  Open(): Promise<Note | null>
  OpenRecent(path: string): Promise<Note>
  Recent(): Promise<string[]>
  SearchPeer(path: string): Promise<string>
  Siblings(path: string): Promise<string[]>
  Close(path: string): Promise<void>
  NewWindow(): Promise<void>
  Fullscreen(): Promise<boolean>
  Zoom(value: number): Promise<void>
  Save(path: string, text: string, saveAs: boolean): Promise<Note | null>
  SetDirty(dirty: boolean): Promise<void>
  Quit(): Promise<void>
}
declare global {
  interface Window {
    ipc?: { postMessage(payload: string): void }
    moyeReply?: (id: number, error: string | null, data: unknown) => void
  }
}

function nativeHost(): Host | undefined {
  if (!window.ipc || !['moye:', 'http:', 'https:'].includes(location.protocol)
    || !['localhost', 'moye.localhost'].includes(location.hostname)) return
  let next = 0
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  window.moyeReply = (id, error, data) => {
    const task = pending.get(id)
    pending.delete(id)
    if (error) task?.reject(new Error(error))
    else task?.resolve(data)
  }
  function send<T>(cmd: string, args = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = ++next
      pending.set(id, { resolve: value => resolve(value as T), reject })
      window.ipc!.postMessage(JSON.stringify({ id, cmd, ...args }))
    })
  }
  return {
    CheckUpdates: () => send('check_updates'),
    FollowLink: (base, target, web) => send('follow_link', { base, target, web }),
    IsMaximized: () => send('is_maximized'),
    Appearance: theme => send('appearance', { theme }),
    Titlebar: visible => send('titlebar', { visible }),
    WindowAction: action => send(action),
    Resize: edge => send('resize', { edge }),
    StartupFile: () => send('startup'),
    Open: () => send('open'),
    Recent: () => send('recent'),
    SearchPeer: path => send('search_peer', { path }),
    Siblings: path => send('siblings', { path }),
    Close: path => send('close', { path }),
    NewWindow: () => send('new_window'),
    Fullscreen: () => send('fullscreen'),
    Zoom: value => send('zoom', { value }),
    OpenRecent: path => send('open_recent', { path }),
    Save: (path, text, saveAs) => send('save', { path, text, save_as: saveAs }),
    SetDirty: dirty => send('dirty', { dirty }),
    Quit: () => send('quit'),
  }
}
export const desktop = nativeHost()
export const basename = (path: string) => path.split(/[\\/]/).pop() || '未命名.md'
export const mac = /Mac|iPhone|iPad/.test(navigator.platform)
export const mod = mac ? '⌘' : 'Ctrl'

const suffixes = ['.md', '.markdown', '.mdown', '.mkd', '.txt']
const types = [{ description: 'Markdown 和文本', accept: { 'text/plain': suffixes } }]
const picker = window as Window & {
  showOpenFilePicker?: (options: { types: typeof types }) => Promise<FileSystemFileHandle[]>
  showSaveFilePicker?: (options: { types: typeof types; suggestedName: string }) => Promise<FileSystemFileHandle>
}

function importFile() {
  return new Promise<File | null>(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = suffixes.join(',')
    input.oncancel = () => resolve(null)
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.click()
  })
}

export async function browserOpen(): Promise<Note | null> {
  const [handle] = await picker.showOpenFilePicker?.({ types }) ?? []
  const file = handle ? await handle.getFile() : await importFile()
  if (!file) return null
  const data = new Uint8Array(await file.arrayBuffer())
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    if (text.includes('\0')) throw new Error()
    const bom = data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf
    const eol = /\r\n?|\n/.exec(text)?.[0] ?? '\n'
    return {
      path: file.name, text: text.replace(/\r\n?/g, '\n'),
      local: { handle, bom, eol, lastModified: file.lastModified, size: file.size },
    }
  } catch { throw new Error('请打开 UTF-8 编码的文本文件。') }
}

export async function browserSave(local: LocalFile | undefined, name: string, text: string, saveAs: boolean): Promise<Note> {
  const { eol = '\n', bom = false } = local ?? {}
  const bytes = (bom ? '\uFEFF' : '') + text.replace(/\n/g, eol)
  const original = saveAs ? undefined : local?.handle
  const handle = original ?? await picker.showSaveFilePicker?.({ suggestedName: basename(name), types })
  if (handle) {
    if (original) {
      const file = await handle.getFile()
      if (file.lastModified !== local?.lastModified || file.size !== local?.size) {
        throw new Error('磁盘上的文件有变化。请先另存为，再核对原文件。')
      }
    }
    const writer = await handle.createWritable()
    try {
      await writer.write(bytes)
      await writer.close()
    } catch (error) {
      await writer.abort().catch(() => {})
      throw error
    }
    const file = await handle.getFile()
    return { path: file.name, text, local: { handle, bom, eol, lastModified: file.lastModified, size: file.size } }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'text/markdown;charset=utf-8' }))
  a.download = basename(name)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 15000)
  return { path: a.download, text, local: { bom, eol } }
}
