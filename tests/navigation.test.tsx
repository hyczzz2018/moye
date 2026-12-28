import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { useFiles, useTabs, type Tabs } from '../src/useFiles'
import { desktop } from '../src/files'
import type { ReadingPlace } from '../src/links'

vi.mock('../src/files', async importOriginal => ({
  ...await importOriginal<typeof import('../src/files')>(),
  desktop: {
    StartupFile: async () => ({ path: '/a.md', text: '' }),
    Recent: async () => [], SetDirty: vi.fn(), Close: vi.fn(),
    FollowLink: vi.fn(), OpenRecent: async (path: string) => ({ path, text: '结果' }),
  },
}))

const origin: ReadingPlace = { id: 1, source: false, pos: 82, top: 1417 }
let manager: Tabs
let files: ReturnType<typeof useFiles>
let root: ReturnType<typeof createRoot>
const notify = vi.fn()

function Harness() {
  manager = useTabs()
  return manager.tabs.length ? <Workspace /> : null
}
function Workspace() {
  const tab = manager.tabs.find(t => t.id === manager.active)!
  files = useFiles(tab, manager, () => '', () => ({ ...origin, id: tab.id }), notify)
  return null
}
async function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ipc', { postMessage: vi.fn() })
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Harness />))
}
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
function backToOrigin() {
  act(() => { expect(manager.travel('back', { ...origin, id: manager.active })).toBe(true) })
  expect(manager.active).toBe(1)
  expect(manager.navigation?.place).toEqual(origin)
  expect(manager.travel('back', { ...origin, id: manager.active })).toBe(false)
}

it('remembers tab changes once, without recording a new trip on Back', async () => {
  await setup()
  act(() => { manager.add({path:'/b.md',text:''}, origin) })
  backToOrigin()
  act(() => manager.visit(2, origin))
  backToOrigin()
  act(() => manager.step(1, origin))
  backToOrigin()
})

it('records a global search jump to disk and a subsequent jump to an open tab', async () => {
  await setup()
  await act(async () => files.openResult(undefined, '/b.md', '结果'))
  backToOrigin()
  await act(async () => files.openResult(2, '/b.md', '结果'))
  backToOrigin()
})

it('records the source of external links only after successful handoff', async () => {
  await setup()
  const link = {web:false, target:'../Example.java'}
  vi.mocked(desktop!.FollowLink).mockRejectedValueOnce(new Error('不存在')).mockResolvedValueOnce(null)
  await act(async () => files.follow(link, origin))
  expect(notify).toHaveBeenCalledWith('不存在')
  expect(manager.travel('back', { ...origin, id: manager.active })).toBe(false)
  await act(async () => files.follow(link, origin))
  backToOrigin()
})

it('skips closed tabs and preserves the source editor position', async () => {
  await setup()
  const place = { ...origin, source:true }
  act(() => { manager.add({path:'/b.md', text:''}, place) })
  act(() => { manager.add({path:'/c.md', text:''}, { ...origin, id:2 }) })
  act(() => manager.close(2))
  act(() => { manager.travel('back', { ...origin, id: manager.active }) })
  expect(manager.navigation?.place).toEqual(place)
})

it('moves forward to the document left by Back and skips a closed destination', async () => {
  await setup()
  act(() => { manager.add({ path: '/b.md', text: '' }, origin) })
  const next = { ...origin, id: 2, pos: 35 }
  act(() => { manager.travel('back', next) })
  expect(manager.active).toBe(1)
  act(() => { manager.travel('forward', origin) })
  expect(manager.active).toBe(2)
  expect(manager.navigation?.place).toEqual(next)
  act(() => { manager.travel('back', next) })
  act(() => manager.close(2))
  expect(manager.travel('forward', origin)).toBe(false)
})
