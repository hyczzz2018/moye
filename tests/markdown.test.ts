// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { makeExtensions, normalizeMarkdownTables, prefersSource, sourceIssueLine } from '../src/markdown'

let editor: Editor

function open(content: string) {
  editor = new Editor({ extensions: makeExtensions(), content, contentType: 'markdown' })
  return editor.view.dom
}

afterEach(() => editor?.destroy())

function roundTrip() {
  editor.state.doc.check()
  const original = editor.getJSON()
  const output = editor.getMarkdown()
  editor.commands.setContent(output, { contentType: 'markdown' })
  editor.state.doc.check()
  expect(editor.getJSON()).toEqual(original)
  return output
}

describe('Markdown editor', () => {
  it('starts empty and writes Markdown from rich-text commands', () => {
    open('')
    expect(editor.getMarkdown()).toBe('')
    editor.chain().toggleBold().insertContent('墨页').run()
    expect(editor.getMarkdown()).toBe('**墨页**')
  })

  it('does not modify a file on cursor movement', () => {
    const input = '- [ ] 待办'
    open(input)
    editor.commands.setTextSelection(5)
    expect(roundTrip()).toBe(input)
  })

  it('preserves formatting, links, lists, quotes, and non-ASCII text', () => {
    const dom = open([
      '# 阅读札记',
      '**重点**、*斜体*、~~修订~~ 和 `inline`',
      '> [链接](https://example.com "说明")',
      '1. 开始\n2. 结束',
      '- 一级\n  - 二级',
      '正文 📖',
    ].join('\n\n'))
    expect(dom.querySelector('h1')?.textContent).toBe('阅读札记')
    expect(dom.querySelector('blockquote a')?.getAttribute('href')).toBe('https://example.com')
    expect(dom.querySelectorAll('ol li')).toHaveLength(2)
    expect(dom.querySelector('ul ul')?.textContent).toBe('二级')
    roundTrip()
  })

  it('keeps the checked state of tasks and aligned Markdown table cells', () => {
    const dom = open('- [x] 草稿\n- [ ] 修改\n\n| 标签 | 进度 |\n| :--- | ---: |\n| 周报 | 50% |\n\n结束')
    expect(dom.querySelectorAll('input:checked')).toHaveLength(1)
    expect(dom.querySelectorAll('th')).toHaveLength(2)
    expect(dom.querySelector('td')?.textContent).toBe('周报')
    const output = roundTrip()
    expect(output).toContain('- [x] 草稿')
    expect(output).toContain('- [ ] 修改')
  })

  it('highlights code and uses a longer fence around nested backticks', () => {
    const dom = open('~~~js\nconst n = 3 < 5 && true\n~~~\n\n````md\n```\n例子\n```\n````\n\n结束')
    expect(dom.querySelector('pre code .hljs-keyword')?.textContent).toBe('const')
    const output = roundTrip()
    expect(output).toContain('const n = 3 < 5 && true')
    expect(output).toContain('````md\n```\n例子\n```\n````')
  })

  it('keeps both standalone and inline images, including local paths', () => {
    const input = '![封面](./assets/cover.png "标题")\n\n行内 ![图标](https://example.com/icon.png) 图片'
    const dom = open(input)
    expect(dom.querySelectorAll('img[src]')).toHaveLength(1)
    expect(dom.querySelector('img[src]')?.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(dom.querySelector('.image-placeholder')?.textContent).toContain('封面')
    expect(roundTrip()).toEqual(input)
  })

  it('keeps spaces and non-ASCII characters in image and link paths', () => {
    const input = '![图\\]](<./图片/封面 草稿.png>)\n\n[资料](<My Notes/一.md> "链接标题")'
    expect(prefersSource(input)).toBe(false)
    open(input)
    expect(roundTrip()).toEqual(input)
  })

  it('does not attach executable URLs or load local and unsafe image URLs', () => {
    const dom = open([
      '[click](javascript:alert(1))',
      '![local](file:///etc/passwd)',
      '![svg](data:image/svg+xml;base64,abc)',
      '![http](http://example.com/test.png)',
      '![relative](//example.com/test.png)',
    ].join('\n\n'))
    expect(dom.querySelector('a')?.getAttribute('href')).toBe('')
    expect(dom.querySelector('img[src]')).toBeNull()
    expect(dom.querySelectorAll('.image-placeholder')).toHaveLength(4)
    expect(editor.commands.setLink({ href: 'javascript:alert(1)' })).toBe(false)
  })
})

describe('source mode detection', () => {
  it('normalizes a list followed immediately by a Markdown table for rich parsing', () => {
    const input = '1. 列表页：列头：\n| 列 | 格式/说明 |\n| --- | --- |\n| 序号 | 行号 |'
    const normalized = normalizeMarkdownTables(input)
    expect(normalized).toBe('1. 列表页：列头：\n\n| 列 | 格式/说明 |\n| --- | --- |\n| 序号 | 行号 |')
    expect(normalizeMarkdownTables(normalized)).toBe(normalized)
    expect(open(normalized).querySelectorAll('table')).toHaveLength(1)
  })

  it('does not alter already separated tables or ordinary list text', () => {
    const separated = '1. 列表页：列头：\n\n| 列 | 格式/说明 |\n| --- | --- |\n| 序号 | 行号 |'
    const ordinary = '1. 列表页：列头：\n下一行普通文字'
    expect(normalizeMarkdownTables(separated)).toBe(separated)
    expect(normalizeMarkdownTables(ordinary)).toBe(ordinary)
  })

  it.each([
    '\uFEFF---\r\ntitle: 文档\r\n---',
    '+++\ntitle = "文档"\n+++',
    'HTML <details><summary>标题</summary></details>',
    '<!-- 注释 -->',
    '公式 $x$',
    '$$a^2+b^2$$',
    '\\[x = 1\\]',
    '正文[^1]\n\n[^1]: 注释',
    '[图片]: ./files/icon.png',
    '[![标志](icon.png)](https://example.com)',
    '[[另一个笔记]]',
  ])('protects unsupported syntax in %s', text => expect(prefersSource(text)).toBe(true))

  it.each([
    '今天的价格 $8，明天 $10',
    '$$\na^2+b^2\n$$',
    '---\n\n普通水平线',
    ' 普通段落的换行\n第二行\n\n- [x] 完成',
    '这里只是代码 `<span>` 和 `$x$`',
    '~~~html\n<div>$$</div>\n~~~',
    '````md\n```\n<script>\n```\n````',
    '<https://example.com> 和 <email@example.com>',
  ])('leaves supported content in rich mode for %s', text => expect(prefersSource(text)).toBe(false))
})

describe('document navigation and common HTML in Markdown', () => {
  it('accepts escaped square brackets used by array type names in tables', () => {
    const input = '| 字段 | 类型 |\n| --- | --- |\n| ids | string\\[\\] |'
    expect(sourceIssueLine(input)).toBe(0)
    expect(prefersSource(input)).toBe(false)
  })

  it('opens a requirements document, edits a cell and retains adjacent tables and anchors', () => {
    const md = [
      '# 项目清单', '', '[项目列表](#items) · [筛选](#filters)', '',
      '<a id="items"></a>', '## 项目列表', '',
      '| 项目 | 说明 |', '| --- | --- |', '| 初稿 | 文字<br>换行 |', '',
      '| 标记 | 类型 |', '| --- | --- |', '| A | 文本 |', '',
      "<a name='filters'></a>", '## 筛选', '', '**条件：**', '', '- 价格 <30',
    ].join('\n')
    expect(prefersSource(md)).toBe(false)
    const dom = open(md)
    expect(dom.querySelectorAll('[data-md-anchor]')).toHaveLength(2)
    expect(dom.querySelector('[id="items"]')).toBeNull()
    expect(dom.querySelector('a')?.getAttribute('href')).toBe('#items')
    expect(dom.querySelectorAll('h2')).toHaveLength(2)
    expect(dom.querySelectorAll('table')).toHaveLength(2)
    expect(dom.querySelector('td br')).not.toBeNull()
    const cell = dom.querySelector('td p')!
    editor.commands.insertContentAt(editor.view.posAtDOM(cell, 0), '新')
    const output = roundTrip()
    expect(output).toContain('新初稿')
    expect(output).toContain('<a id="items"></a>')
    expect(output).toContain("<a name='filters'></a>")
    expect(output).toContain('文字<br>换行')
    expect(output).toContain('[筛选](#filters)')
    expect(prefersSource(output)).toBe(false)
  })

  it('jumps to a named section in the current document without a browser navigation', () => {
    const dom = open('[定位](#%E7%AB%A0)\n\n<a id="章"></a>\n## 第二章')
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    dom.querySelector('a')!.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe('第二章')
    expect(editor.can().undo()).toBe(false)
  })

  it.each(['<A NAME="top"></A>', "  <a id='索引-1.2'></a>", '<a id="x"> </a>'])(
    'retains a standalone anchor %s after reopening', tag => {
      const md = tag + '\r\n## 章节'
      expect(prefersSource(md)).toBe(false)
      const dom = open(md)
      expect(dom.querySelector('h2')?.textContent).toBe('章节')
      expect(roundTrip()).toContain(tag)
    })

  it.each(['<br>', '<br/>', '<BR />'])('keeps %s inside a table cell', br => {
    const md = '| 标题 |\n| --- |\n| A' + br + 'B |'
    expect(prefersSource(md)).toBe(false)
    expect(open(md).querySelector('td br')).not.toBeNull()
    expect(roundTrip()).toContain('A<br>B')
  })

  it('leaves HTML examples inside code alone', () => {
    const md = '~~~html\n<a id="x"></a>\n<br>\n~~~'
    expect(prefersSource(md)).toBe(false)
    expect(open(md).querySelector('[data-md-anchor]')).toBeNull()
    expect(roundTrip()).toContain('<a id="x"></a>\n<br>')
  })

  it.each(['<a id="x" onclick="run()"></a>', '<a href="file:///"></a>', '<a id="x">内容</a>',
    '<br class="x">', '第一行<br><script>1</script>', '<a id="x"></a><iframe>'])(
    'protects unsupported markup and reports its line: %s', html => {
      expect(sourceIssueLine('# 标题\r\n\r\n' + html)).toBe(3)
    })
})

it('keeps line breaks inside ordinary text', () => {
  const input = '第一行<br/>第二行'
  expect(prefersSource(input)).toBe(false)
  expect(open(input).querySelector('p br')).not.toBeNull()
  roundTrip()
})

it('keeps the anchor when a paragraph immediately precedes the target', () => {
  const input = '[跳转](#next)\n<a id="next"></a>\n## 目标'
  expect(prefersSource(input)).toBe(false)
  expect(open(input).querySelectorAll('[data-md-anchor]')).toHaveLength(1)
  expect(roundTrip()).toContain('<a id="next"></a>')
})

it('preserves link targets and exposes the modifier without changing Markdown titles', () => {
  const input = '[源码](../src/Example.vue) · [笔记](<My Notes/一.md> "说明")'
  const dom = open(input)
  const links = dom.querySelectorAll('a')
  expect(links[0].getAttribute('href')).toBe('../src/Example.vue')
  expect(links[0].title).toContain('单击打开')
  expect(links[1].title).toContain('说明')
  expect(roundTrip()).toEqual(input)
})
