import { expect, it } from 'vitest'
import { actionFor, bindings, chord, hint } from '../src/shortcuts'

function event(key: string, extra: KeyboardEventInit = {}) {
  return new KeyboardEvent('keydown', { key, ctrlKey: true, ...extra })
}

for (const apple of [false, true]) {
  it('dispatches every distinct shortcut for ' + (apple ? 'macOS' : 'Windows/Linux'), () => {
    const keys = new Set<string>()
    for (const row of bindings) {
      const hotkey = chord(row, apple)
      if (!hotkey) continue
      expect(keys.has(hotkey), hotkey).toBe(false)
      keys.add(hotkey)
      const [key, ...mods] = hotkey.split('+').reverse()
      const e = event(key, { metaKey: mods.includes('Cmd'), ctrlKey: mods.includes('Ctrl'),
        shiftKey: mods.includes('Shift'), altKey: mods.includes('Alt') })
      expect(actionFor(e, apple), hotkey).toBe(row[0])
    }
  })
}
it('matches shifted brackets, digits, punctuation and non-Latin keyboards', () => {
  expect(actionFor(event('{', { shiftKey: true, code: 'BracketLeft' }), false)).toBe('ordered')
  expect(actionFor(event('!', { shiftKey: true, code: 'Digit1' }), false)).toBe('outline')
  expect(actionFor(event('~', { shiftKey: true }), false)).toBe('code')
  expect(actionFor(event('，', { code: 'Comma' }), false)).toBe('preferences')
  expect(actionFor(event('％', { ctrlKey: false, code: 'Digit5', altKey: true, shiftKey: true }), false)).toBe('strike')
  expect(actionFor(event('ç', { ctrlKey: false, metaKey: true, code: 'KeyC', altKey: true }), true)).toBe('fence')
  expect(actionFor(event('~', { shiftKey: true }), true)).toBe('strike')
  expect(hint('image', true)).toBe('⌘⌃I')
  expect(hint('clear', false)).toBe('Ctrl+\\')
})
it('respects IME composition and exact modifier combinations', () => {
  expect(actionFor(event('b', { isComposing: true }))).toBeUndefined()
  expect(actionFor(event('b', { keyCode: 229 }))).toBeUndefined()
  expect(actionFor(event('s', { altKey: true }), false)).toBeUndefined()
  expect(actionFor(event('b'), true)).toBeUndefined()
  expect(actionFor(event('b', { metaKey: true }), false)).toBeUndefined()
})
