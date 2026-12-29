import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Outline } from '../src/Sidebar'
import { outline } from '../src/document'

const host = document.createElement('nav')
let root: ReturnType<typeof createRoot>

function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(host)
  const items = outline('# 旅程\n### 河岸\n#### 清晨\n## 河岸\n# 附录')
  const jump = vi.fn()
  const select = (current: number, visible = true) =>
    act(() => root.render(<Outline items={items} current={current} jump={jump} visible={visible} />))
  select(0)
  return { items, jump, select }
}
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})

it('groups skipped heading levels without losing duplicate title destinations', () => {
  const { items, jump } = setup()
  const fold = host.querySelector<HTMLButtonElement>('[aria-label="折叠河岸"]')!
  act(() => fold.click())
  expect(fold.getAttribute('aria-expanded')).toBe('false')
  const rows = host.querySelectorAll<HTMLButtonElement>('.heading')
  expect(Array.from(rows, el => el.textContent)).toEqual(['旅程', '河岸', '河岸', '附录'])
  expect(jump).not.toHaveBeenCalled()
  act(() => rows[2].click())
  expect(jump).toHaveBeenCalledWith(items[3])
  expect(rows[2].dataset.pos).toBe(String(items[3].pos))
})

it('marks a collapsed parent and reveals the child after a jump', () => {
  const { select } = setup()
  select(1)
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="折叠旅程"]')!.click())
  const current = () => host.querySelector('.heading[aria-current=true]')?.textContent
  expect(current()).toBe('旅程')
  expect(host.querySelectorAll('.heading')).toHaveLength(2)
  select(2)
  expect(current()).toBe('清晨')
  expect(host.querySelectorAll('.heading')).toHaveLength(5)
})

it('keeps child folds when toggling a parent or visiting the document list', () => {
  const { select } = setup()
  const click = (name: string) => act(() => host.querySelector<HTMLButtonElement>('[aria-label="' + name + '"]')!.click())
  click('折叠河岸')
  click('折叠旅程')
  click('展开旅程')
  expect(host.textContent).not.toContain('清晨')
  select(0, false)
  expect(host.textContent).toBe('')
  select(0, true)
  expect(host.textContent).not.toContain('清晨')
  select(2)
  expect(host.querySelector('.heading[aria-current=true]')?.textContent).toBe('清晨')
})
