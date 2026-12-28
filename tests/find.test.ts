import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { findHits, findPlugin, replaceHits, revealHit } from '../src/find'
import { FindBar } from '../src/FindBar'

let editor: Editor
afterEach(() => editor?.destroy())

test('finds literal text including regex punctuation and surrogate pairs', () => {
  expect(findHits('😀[A*] [a*]', '[a*]')).toEqual([{ from: 2, to: 6 }, { from: 7, to: 11 }])
  expect(findHits('墨页', '')).toEqual([])
  expect(findHits('中文中文', '中')).toHaveLength(2)
})

test('selects across marks without crossing a line break or a paragraph', () => {
  editor = new Editor({ extensions: [StarterKit], content: '<p>单<strong>词</strong>单<br>词单</p><p>词</p>' })
  const hits = findHits(editor.state.doc, '单词')
  expect(hits).toEqual([{ from: 1, to: 3 }])
  editor.registerPlugin(findPlugin)
  revealHit(editor, null, hits[0])
  expect(editor.state.selection).toMatchObject(hits[0])
  expect(editor.view.dom.querySelector('.find-hit')).toBeTruthy()
  revealHit(editor, null)
  expect(editor.view.dom.querySelector('.find-hit')).toBeNull()
})

test('replaces literal text in one transaction while keeping surrounding formatting', () => {
  const content = '<p>prefix <strong>Foo</strong> bar foo</p>'
  editor = new Editor({ extensions: [StarterKit], content })
  const hits = findHits(editor.state.doc, 'foo')
  replaceHits(editor, null, hits, '<b>$&</b>')
  expect(editor.getText()).toBe('prefix <b>$&</b> bar <b>$&</b>')
  expect(editor.getHTML()).toContain('<strong>&lt;b&gt;')
  editor.commands.undo()
  expect(editor.getHTML()).toBe(content)
})

test('replaces all source matches with a single input event, including an empty replacement', () => {
  editor = new Editor({ extensions: [StarterKit] })
  const source = document.createElement('textarea')
  source.value = '# example\n\n**example**\n'
  const input = vi.fn()
  source.addEventListener('input', input)
  const hits = findHits(source.value, 'example')
  revealHit(editor, source, hits[0])
  expect([source.selectionStart, source.selectionEnd]).toEqual([2, 9])
  replaceHits(editor, source, hits, '')
  expect(source.value).toBe('# \n\n****\n')
  expect(input).toHaveBeenCalledOnce()
})

test.each(['rich', 'source'])('find bar wraps, replaces and closes in %s mode', mode => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const text = '墨页 与 墨页'
  editor = new Editor({ extensions: [StarterKit], content: text })
  editor.commands.setTextSelection({ from: 1, to: 3 })
  const source = mode === 'source' ? document.createElement('textarea') : null
  if (source) {
    document.body.append(source)
    source.value = text
    source.setSelectionRange(0, 2)
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const onClose = vi.fn()
  const onJump = vi.fn()
  try {
    act(() => root.render(createElement(FindBar, { editor, source, onClose, onJump })))
    const query = host.querySelector('input')!
    const key = (key: string, shiftKey = false) => act(() => {
      query.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }))
    })
    expect(query.value).toBe('墨页')
    expect(document.activeElement).toBe(query)
    key('Enter', true)
    expect(host.textContent).toContain('2/2')
    key('Enter')
    expect(host.textContent).toContain('1/2')
    expect(onJump).toHaveBeenCalledTimes(2)
    act(() => host.querySelector('button')!.click())
    act(() => host.querySelector<HTMLButtonElement>('.find-replace button')!.click())
    expect(source?.value ?? editor.getText()).toBe(' 与 墨页')
    expect(host.textContent).toContain('1/1')
    key('Escape')
    expect(onClose).toHaveBeenCalledOnce()
  } finally {
    act(() => root.unmount())
    source?.remove()
    host.remove()
    vi.unstubAllGlobals()
  }
})
