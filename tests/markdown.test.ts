// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { makeExtensions, prefersSource } from '../src/markdown'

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
