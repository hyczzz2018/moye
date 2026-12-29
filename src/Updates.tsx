import { useEffect, useRef, useState } from 'react'
import { ArrowUpCircle, X } from 'lucide-react'
import { version } from '../package.json'
import { desktop, type ReleaseUpdate } from './files'
import { Modal, Tool } from './ui'

const day = 24 * 60 * 60 * 1000
const key = 'moye.updates.'
type Result = 'checking' | 'current' | { error: string } | ReleaseUpdate

// Keep update choices separate from editor preferences across windows.
function read(name: string) {
  try { return localStorage.getItem(key + name) } catch { return null }
}

// A private WebView may not persist settings. Manual checks still work.
function save(name: string, value: string) {
  try { localStorage.setItem(key + name, value) } catch { /* ephemeral profile */ }
}

// One controller per window. A manual check can join a startup request, and
// always shows its result even when this version has previously been skipped.
export function useUpdates() {
  const [automatic, setAutomatic] = useState(() => read('automatic') !== 'false')
  const [result, setResult] = useState<Result>()
  const [notice, setNotice] = useState<ReleaseUpdate>()
  const pending = useRef<'background' | 'manual' | 'dismissed' | null>(null)
  const enabled = useRef(automatic)

  // The timestamp limits background traffic only. Failures never interrupt writing.
  async function check(background = false) {
    if (!desktop) return
    if (!background) {
      setNotice(undefined)
      setResult('checking')
    }
    // Reopening the dialog also reattaches it to a previously dismissed request.
    if (pending.current) {
      if (!background) pending.current = 'manual'
      return
    }
    pending.current = background ? 'background' : 'manual'
    save('last', String(Date.now()))
    try {
      const update = await desktop.CheckUpdates()
      if (pending.current === 'manual') setResult(update ?? 'current')
      else if (pending.current === 'background' && enabled.current && read('automatic') !== 'false' &&
        update && read('skip') !== update.version) setNotice(update)
    } catch (error) {
      if (pending.current === 'manual') setResult({ error: error instanceof Error ? error.message : '检查失败，请重试' })
    } finally {
      pending.current = null
    }
  }

  useEffect(() => {
    if (!desktop || !automatic) return
    const timer = window.setTimeout(() => {
      const elapsed = Date.now() - Number(read('last'))
      if (!enabled.current || read('automatic') === 'false' || (elapsed >= 0 && elapsed < day)) return
      void check(true)
    }, 3000)
    return () => clearTimeout(timer)
  }, [])

  // Closing a pending dialog must not reopen it when the network responds.
  function close() {
    if (pending.current) pending.current = 'dismissed'
    setResult(undefined)
  }

  // Persist the switch independently of the once-per-day startup timer.
  function toggle() {
    enabled.current = !automatic
    save('automatic', String(!automatic))
    setAutomatic(!automatic)
    if (automatic) setNotice(undefined)
  }

  return { automatic, toggle, check, result, close, notice, setNotice, setResult }
}

export type Updates = ReturnType<typeof useUpdates>

// Show the current build version even offline. Browser previews have no installer.
export function UpdateSettings({ updates, close }: { updates: Updates; close: () => void }) {
  return <>
    <label className="setting-row">启动时自动检查更新
      <button type="button" className="preference-toggle" role="switch" aria-label="启动时自动检查更新"
        aria-checked={updates.automatic} onClick={updates.toggle} />
    </label>
    <div className="setting-row">当前版本 {version}
      <button className="check-update" onClick={() => { close(); void updates.check() }}>检查更新</button>
    </div>
  </>
}

// Keep release notes inert. The existing native link handler opens only the
// URL constructed by the desktop updater, never a link embedded in the notes.
export function UpdateDialog({ updates }: { updates: Updates }) {
  const { result, notice, close } = updates
  if (!result) return notice && <div className="update-notice" role="status">
    <button onClick={() => { updates.setResult(notice); updates.setNotice(undefined) }}>
      <ArrowUpCircle />发现新版本 {notice.version} · 查看更新
    </button>
    <Tool icon={X} title="稍后提醒" action={() => updates.setNotice(undefined)} />
  </div>
  const release = typeof result === 'object' && 'version' in result ? result : undefined
  const error = typeof result === 'object' && 'error' in result ? result.error : undefined
  const notes = release?.notes.split(/^## 下载安装\s*$/m)[0].trim()
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^)\n]+\)/g, '$1')
    .replace(/^#{1,6} +/gm, '').replace(/^- /gm, '• ')
  return <Modal title={release ? '发现新版本 ' + release.version : '检查更新'} className="update-dialog" close={close}>
    <p>当前版本 {version}</p>
    {release ? <>
      <div className="release-notes" tabIndex={0}>{notes || '此版本未提供更新说明。'}</div>
      <p>{release.package ? '将通过浏览器下载 ' + release.package + '，请手动安装。' : '未找到匹配的安装包，请前往 GitHub 发布页查看。'}</p>
      <ReleaseActions release={release} close={close} />
    </> : <>
      <p role="status">{error || (result === 'checking' ? '正在连接 GitHub…' : '当前已是最新版本。')}</p>
      <div className="actions">
        {error && <button onClick={() => void updates.check()}>重试</button>}
        <button className="primary" data-initial-focus onClick={close}>关闭</button>
      </div>
    </>}
  </Modal>
}

// Keep browser errors local to this prompt, including when retrying the same version.
function ReleaseActions({ release, close }: { release: ReleaseUpdate; close: () => void }) {
  const [failed, setFailed] = useState(false)
  return <>
    {failed && <p role="alert">无法打开浏览器，请检查默认浏览器设置。</p>}
    <div className="actions">
      <button onClick={() => { save('skip', release.version); close() }}>跳过此版本</button>
      <button data-initial-focus onClick={close}>稍后提醒</button>
      <button className="primary" onClick={() => {
        void desktop?.FollowLink('', release.url, true).then(close).catch(() => setFailed(true))
      }}>{release.package ? '立即下载' : '查看发布页'}</button>
    </div>
  </>
}
