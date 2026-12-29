import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { desktop } from '../src/files'
import { useFiles, useTabs, type Tabs } from '../src/useFiles'

const platform = vi.hoisted(() => ({ mac: true }))
vi.mock('../src/files', async original => ({
  ...await original<typeof import('../src/files')>(),
  get mac() { return platform.mac },
  desktop: {
    StartupFile: async () => ({ path: '/甲.md', text: '' }),
    Recent: async () => [], SetDirty: vi.fn(), Close: vi.fn(),
    Quit: vi.fn(), WindowAction: vi.fn(), Save: vi.fn(),
  },
}))

const host = desktop!
let root: ReturnType<typeof createRoot>
let tabs: Tabs
let files: ReturnType<typeof useFiles>
const origin = { id: 1, source: false, pos: 1, top: 0 }

function Harness() {
  tabs = useTabs()
  return tabs.tabs.length ? <Current key={tabs.active} /> : null
}
function Current() {
  const tab = tabs.tabs.find(t => t.id === tabs.active)!
  files = useFiles(tab, tabs, () => '修改', () => origin, vi.fn())
  return null
}
function request(action: 'close' | 'quit') {
  act(() => { window.dispatchEvent(new Event('moye:' + action)) })
}
async function editTwo() {
  await act(async () => {
    tabs.patch(1, { dirty: true })
    tabs.add({ path: '/乙.md', text: '' }, origin)
  })
  act(() => files.mark(true))
}

beforeEach(async () => {
  platform.mac = true
  vi.stubGlobal('ipc', { postMessage: vi.fn() })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Harness />))
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('closes only the active document, hiding a fresh blank tab after the last one', async () => {
  await act(async () => { tabs.add({ path: '/乙.md', text: '' }, origin) })
  act(() => tabs.close())
  expect(host.WindowAction).not.toHaveBeenCalled()
  expect(tabs.active).toBe(1)
  act(() => tabs.close())
  expect(host.Close).toHaveBeenCalledWith('/甲.md')
  expect(tabs.tabs).toMatchObject([{ id: tabs.active, path: '', dirty: false }])
  expect(host.WindowAction).toHaveBeenCalledExactlyOnceWith('hide')
  expect(host.Quit).not.toHaveBeenCalled()
})

it('keeps a saved document available on Dock reopen and lets the user cancel the next prompt', async () => {
  await editTwo()
  request('close')
  expect(tabs.closing).toBe(2)
  vi.mocked(host.Save).mockResolvedValueOnce({ path: '/乙.md', text: '修改' })
  await act(() => files.save(false, true))
  expect(tabs.closing).toBe(1)
  act(() => tabs.cancel())
  expect(tabs.tabs.map(t => t.path)).toEqual(['/甲.md', '/乙.md'])
  expect(host.WindowAction).not.toHaveBeenCalled()
  request('close')
  act(() => tabs.remove(1))
  expect(tabs.tabs[tabs.tabs.length - 1].path).toBe('/乙.md')
  expect(host.WindowAction).toHaveBeenCalledExactlyOnceWith('hide')
  expect(host.Quit).not.toHaveBeenCalled()
})

it('does not close or quit if a save dialog was cancelled', async () => {
  act(() => files.mark(true))
  request('quit')
  vi.mocked(host.Save).mockResolvedValueOnce(null)
  await act(() => files.save(false, true))
  expect(tabs.closing).toBe(1)
  expect(tabs.tabs[0].dirty).toBe(true)
  act(() => tabs.cancel())
  expect(host.Quit).not.toHaveBeenCalled()
  expect(host.WindowAction).not.toHaveBeenCalled()
})

it('finishes a requested quit once, even if another close event arrives during confirmation', async () => {
  await editTwo()
  request('quit')
  request('close')
  act(() => tabs.remove(2))
  expect(tabs.closing).toBe(1)
  expect(host.Quit).not.toHaveBeenCalled()
  act(() => tabs.remove(1))
  expect(host.Quit).toHaveBeenCalledTimes(1)
  expect(host.WindowAction).not.toHaveBeenCalled()
})

it.each(['window', 'tab'])('continues exiting on other desktop systems after last %s closes', kind => {
  platform.mac = false
  act(() => files.mark(true))
  if (kind === 'window') request('close')
  else act(() => tabs.close())
  expect(tabs.closing).toBe(1)
  act(() => tabs.remove(1))
  expect(host.Quit).toHaveBeenCalledTimes(1)
  expect(host.WindowAction).not.toHaveBeenCalled()
})
