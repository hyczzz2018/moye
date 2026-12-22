import { afterEach, expect, test, vi } from 'vitest'
import { sourceCommand } from '../src/sourceCommands'

function area(text: string, start = 0, end = start) {
  const el = document.body.appendChild(document.createElement('textarea'))
  el.value = text
  el.setSelectionRange(start, end)
  return el
}
const chosen = (el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd)
afterEach(() => document.body.replaceChildren())

test.each([
  ['bold', '**墨页**'], ['italic', '*墨页*'], ['strike', '~~墨页~~'],
  ['underline', '<u>墨页</u>'], ['code', '`墨页`'],
])('%s wraps, reselects and toggles without changing other lines', (cmd, marked) => {
  const el = area('🤍墨页\n', 2, 4)
  const input = vi.fn()
  el.addEventListener('input', input)
  expect(sourceCommand(el, cmd)).toBe(true)
  expect(el.value).toBe('🤍' + marked + '\n')
  expect(chosen(el)).toBe('墨页')
  sourceCommand(el, cmd)
  expect(el.value).toBe('🤍墨页\n')
  expect(chosen(el)).toBe('墨页')
  expect(input).toHaveBeenCalledTimes(2)
})

test('native undo-capable editing is preferred and does not emit duplicate input events', () => {
  const el = area('文字', 0, 2)
  const input = vi.fn()
  el.addEventListener('input', input)
  const insert = vi.fn((_cmd: string, _ui: boolean, data: string) => {
    el.setRangeText(data)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  Object.defineProperty(document, 'execCommand', { configurable: true, value: insert })
  try {
    sourceCommand(el, 'bold')
    expect(insert).toHaveBeenCalledWith('insertText', false, '**文字**')
    expect(input).toHaveBeenCalledOnce()
  } finally { Reflect.deleteProperty(document, 'execCommand') }
})

test('nested emphasis, literal backticks and empty selections', () => {
  const el = area('**字**', 2, 3)
  sourceCommand(el, 'italic')
  expect(el.value).toBe('***字***')
  sourceCommand(el, 'italic')
  expect(el.value).toBe('**字**')
  const code = area('a`b', 0, 3)
  sourceCommand(code, 'code')
  expect(code.value).toBe('``a`b``')
  sourceCommand(code, 'code')
  expect(code.value).toBe('a`b')
  const blank = area('')
  sourceCommand(blank, 'bold')
  expect(blank.value).toBe('****')
  expect(blank.selectionStart).toBe(2)
  sourceCommand(blank, 'bold')
  expect(blank.value).toBe('')
})

test('keeps leading spaces and terminal line breaks outside inline delimiters', () => {
  const el = area('  文字\n', 0, 5)
  sourceCommand(el, 'bold')
  expect(el.value).toBe('  **文字**\n')
  expect(chosen(el)).toBe('文字')
  sourceCommand(el, 'bold')
  expect(el.value).toBe('  文字\n')
  const code = area('``a`b``', 0, 7)
  sourceCommand(code, 'code')
  expect(code.value).toBe('a`b')
})

test('chooses the surrounding style or table cell before falling back to a single word', () => {
  for (const syntax of ['**two words**', '<u>two words</u>', '[two words](https://example.com)']) {
    const el = area(syntax, syntax.indexOf('words'))
    sourceCommand(el, 'selectScope')
    expect(chosen(el)).toBe('two words')
  }
  const table = '| first heading | b |\n| --- | --- |\n| f | two words |'
  for (const label of ['first heading', 'two words']) {
    const el = area(table, table.indexOf(label))
    sourceCommand(el, 'selectScope')
    expect(chosen(el)).toBe(label)
  }
})

test('headings keep cursor attached to content, including level boundaries', () => {
  const el = area('标题\n下一行', 1)
  for (let level = 1; level <= 6; level++) {
    sourceCommand(el, 'heading' + level)
    expect(el.value).toBe('#'.repeat(level) + ' 标题\n下一行')
    expect(el.selectionStart).toBe(level + 2)
  }
  for (const [cmd, text] of [
    ['headingDown', '标题'], ['headingUp', '# 标题'], ['headingDown', '## 标题'],
    ['headingUp', '# 标题'], ['paragraph', '标题'],
  ]) {
    sourceCommand(el, cmd)
    expect(el.value).toBe(text + '\n下一行')
  }
})

test.each([
  ['quote', '> 甲\n> 乙'], ['ordered', '1. 甲\n2. 乙'], ['bullet', '- 甲\n- 乙'], ['indent', '  甲\n  乙'],
  ['fence', '```\n甲\n乙\n```'], ['math', '$$\n甲\n乙\n$$'],
])('%s honors a multiline selection ending at the next line start', (cmd, marked) => {
  const el = area('先\n甲\n乙\n后\n', 2, 6)
  sourceCommand(el, cmd)
  expect(el.value).toBe('先\n' + marked + '\n后\n')
  sourceCommand(el, cmd === 'indent' ? 'outdent' : cmd)
  expect(el.value).toBe('先\n甲\n乙\n后\n')
  expect(chosen(el)).toBe('甲\n乙\n')
})

test('blank lines survive list changes and list types convert without duplicating prefixes', () => {
  const el = area('- 一\n\n- 二', 0, 8)
  sourceCommand(el, 'ordered')
  expect(el.value).toBe('1. 一\n\n2. 二')
  sourceCommand(el, 'bullet')
  expect(el.value).toBe('- 一\n\n- 二')
})

test('source link and image select the URL slot, clear removes marks and retains text', () => {
  const el = area('墨页', 0, 2)
  sourceCommand(el, 'link')
  expect(el.value).toBe('[墨页](https://)')
  expect(chosen(el)).toBe('https://')
  el.select()
  sourceCommand(el, 'clear')
  expect(el.value).toBe('墨页')
  sourceCommand(el, 'image')
  expect(el.value).toBe('![墨页](https://)')
  const marked = area('**粗体** + ~~删除~~ + snake_case')
  marked.select()
  sourceCommand(marked, 'clear')
  expect(marked.value).toBe('粗体 + 删除 + snake_case')
})

test('selects Chinese words, expands the scope, jumps, and deletes only the previous word', () => {
  const el = area('开始\n你好 世界\n\n末尾', 4)
  const input = vi.fn()
  el.addEventListener('input', input)
  sourceCommand(el, 'selectWord')
  expect(chosen(el)).toBe('你好')
  sourceCommand(el, 'selectScope')
  expect(chosen(el)).toBe('你好 世界')
  sourceCommand(el, 'selectScope')
  expect(chosen(el)).toBe('开始\n你好 世界')
  sourceCommand(el, 'selectScope')
  expect(chosen(el)).toBe(el.value)
  sourceCommand(el, 'bottom')
  expect(el.selectionStart).toBe(el.value.length)
  sourceCommand(el, 'top')
  expect(el.selectionEnd).toBe(0)
  sourceCommand(el, 'selectLine')
  sourceCommand(el, 'jumpSelection')
  expect(chosen(el)).toBe('开始')
  expect(input).not.toHaveBeenCalled()
  sourceCommand(el, 'deleteWord')
  expect(el.value).toBe('\n你好 世界\n\n末尾')
  el.setSelectionRange(6, 6)
  sourceCommand(el, 'deleteWord')
  expect(el.value).toBe('\n你好 \n\n末尾')
})

test('table templates and deleting body rows, including escaped pipes', () => {
  const el = area('a|b\nc', 0, 5)
  sourceCommand(el, 'table')
  const original = el.value
  expect(chosen(el)).toBe('列 1')
  expect(original).toContain('a\\|b')
  sourceCommand(el, 'deleteRow')
  expect(el.value).toBe(original)
  const target = original.indexOf('a\\|b')
  el.setSelectionRange(target, target)
  sourceCommand(el, 'deleteRow')
  expect(el.value).toBe(original.split('\n').filter(row => !row.includes('a\\|b')).join('\n'))
  sourceCommand(el, 'deleteRow')
  expect(el.value).toBe(original.split('\n').slice(0, 2).join('\n'))
})

test.each(['one | two', 'a | b\n---|---', 'a|b\n---|---\n\none|two', '```\na|b\n---|---\none|two\n```',
  '$$\na|b\n---|---\none|two\n$$', '    a|b\n    ---|---\n    one|two'])(
  'does not delete non-table text or fenced examples: %s', text => {
    const el = area(text, text.includes('one') ? text.indexOf('one') : text.length)
    expect(sourceCommand(el, 'deleteRow')).toBe(true)
    expect(sourceCommand(el, 'unknown')).toBe(false)
    expect(el.value).toBe(text)
  })
