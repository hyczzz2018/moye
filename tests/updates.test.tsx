import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { desktop, type ReleaseUpdate } from '../src/files'
import { useUpdates, type Updates } from '../src/Updates'

vi.mock('../src/files', () => ({ desktop: { CheckUpdates: vi.fn() } }))

const check = vi.mocked(desktop!.CheckUpdates)
const release: ReleaseUpdate = { version: '1.0.0', notes: '更新说明', url: 'https://github.com/', package: null }
let root: ReturnType<typeof createRoot>
let updates: Updates

function Harness() {
  updates = useUpdates()
  return null
}

function start() {
  act(() => root.render(<Harness />))
}
async function advance(ms = 3000) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  root = createRoot(document.createElement('div'))
  check.mockResolvedValue(release)
})
afterEach(() => {
  act(() => root.unmount())
  localStorage.clear()
  check.mockReset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('waits three seconds by default and never opens a modal automatically', async () => {
  start()
  await advance(2999)
  expect(check).not.toHaveBeenCalled()
  await advance(1)
  expect(updates.notice).toEqual(release)
  expect(updates.result).toBeUndefined()
  expect(localStorage.getItem('moye.updates.last')).toBe(String(Date.now()))
})

it.each(['automatic', 'last'])('honors %s for startup only', async key => {
  localStorage.setItem('moye.updates.' + key, key === 'last' ? String(Date.now()) : 'false')
  start()
  await advance()
  expect(check).not.toHaveBeenCalled()
  await act(() => updates.check())
  expect(updates.result).toEqual(release)
})

it('suppresses skipped versions but permits manual checks and retries', async () => {
  localStorage.setItem('moye.updates.skip', release.version)
  start()
  await advance()
  expect(check).toHaveBeenCalledTimes(1)
  expect(updates.notice).toBeUndefined()
  check.mockRejectedValueOnce(new Error('离线'))
  await act(() => updates.check())
  expect(updates.result).toEqual({ error: '离线' })
  await act(() => updates.check())
  expect(updates.result).toEqual(release)
})

it('leaves background errors silent', async () => {
  check.mockRejectedValueOnce(new Error('离线'))
  start()
  await advance()
  expect(updates.notice).toBeUndefined()
  expect(updates.result).toBeUndefined()
})

it('suppresses a pending startup notification when the setting is disabled', async () => {
  let resolve!: (value: ReleaseUpdate) => void
  check.mockReturnValueOnce(new Promise(done => { resolve = done }))
  start()
  await advance()
  act(() => updates.toggle())
  await act(async () => resolve(release))
  expect(localStorage.getItem('moye.updates.automatic')).toBe('false')
  expect(updates.notice).toBeUndefined()
})

it.each([false, true])('shares a pending request after dismissal (reopen = %s)', async reopen => {
  let resolve!: (value: ReleaseUpdate) => void
  check.mockReturnValueOnce(new Promise(done => { resolve = done }))
  start()
  await advance()
  await act(() => updates.check())
  expect(updates.result).toBe('checking')
  act(() => updates.close())
  if (reopen) await act(() => updates.check())
  await act(async () => resolve(release))
  expect(check).toHaveBeenCalledTimes(1)
  expect(updates.notice).toBeUndefined()
  expect(updates.result).toEqual(reopen ? release : undefined)
})
