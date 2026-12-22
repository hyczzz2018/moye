type Span = [number, number]

function lines(text: string, start: number, end: number): Span {
  const left = start ? text.lastIndexOf('\n', start - 1) + 1 : 0
  // A selection ending just after a newline excludes the next line.
  const next = text.indexOf('\n', end > start ? end - 1 : end)
  return [left, next < 0 ? text.length : next]
}

const words = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null

function word(text: string, pos: number, deleting = false): Span {
  if (deleting) {
    const initial = pos
    while (pos && /[ \t]/.test(text[pos - 1])) pos--
    if (!pos || text[pos - 1] === '\n') return [initial > pos ? pos : Math.max(0, pos - 1), initial]
  }
  const [left, right] = lines(text, pos, pos)
  const line = text.slice(left, right)
  if (!line) return [pos, pos]
  let offset = pos - left
  if (deleting || offset === line.length || (offset && /\s/.test(line[offset]))) offset--
  const part = words?.segment(line).containing(offset)
  if (part) return [left + part.index, left + part.index + part.segment.length]
  for (const token of line.matchAll(/[\p{L}\p{N}_]+|\s+|./gu)) {
    if (token.index + token[0].length > offset) return [left + token.index, left + token.index + token[0].length]
  }
  return [pos, pos]
}

function tableCells(line: string) {
  if (/^(?: {4}|\t)/.test(line)) return []
  // Avoid regexp lookbehind on older macOS WebViews.
  const columns = line.trim().replace(/^\||\|$/g, '').replace(/\\\|/g, '\u0000').split('|')
  return columns.length > 1 || /^\s*\|.*\|\s*$/.test(line) ? columns : []
}

function isDivider(cells: string[]) {
  return cells.length > 0 && cells.every(cell => /^\s*:?-+:?\s*$/.test(cell))
}

function isTableRow(text: string, left: number, right: number) {
  const width = tableCells(text.slice(left, right)).length
  if (!width || !left) return false
  const before = text.slice(0, left)
  let fence = ''
  for (const [, marker, rest] of before.matchAll(/^ {0,3}(`{3,}|~{3,}|\$\$(?=[ \t]*$))(.*)$/gm)) {
    if (!fence) fence = marker
    else if (marker.startsWith(fence) && !rest.trim()) fence = ''
  }
  if (fence) return false
  const rows = before.slice(0, -1).split('\n')
  for (let i = rows.length - 1; i > 0; i--) {
    const cells = tableCells(rows[i])
    if (cells.length !== width) return false
    if (isDivider(cells)) return tableCells(rows[i - 1]).length === width
  }
  return false
}

// Select text rather than its Markdown delimiters, as in visual editing.
function scope(text: string, left: number, right: number, pos: number): Span | undefined {
  const line = text.slice(left, right)
  const styles = /(\*{1,3}|~~|`{1,8}|_{1,3})(\S(?:.*?\S)?)\1|<u>(.+?)<\/u>|\[([^\]]+)\]\(/gu
  for (const match of line.matchAll(styles)) {
    if (escapedStyle(line, match.index, match[1])) continue
    const from = left + match.index + (match[1]?.length ?? (match[3] ? 3 : 1))
    const to = from + (match[2] ?? match[3] ?? match[4]).length
    if (pos >= from && pos <= to) return [from, to]
  }
  const cells = tableCells(line)
  if (!cells.length) return
  const [, next] = lines(text, right + 1, right + 1)
  const below = tableCells(text.slice(right + 1, next))
  if (!(isDivider(below) && below.length === cells.length) && !isTableRow(text, left, right)) return
  let a = left
  for (const separator of line.matchAll(/\||$/g)) {
    if (separator[0] && line[separator.index - 1] === '\\') continue
    const b = left + separator.index
    const cell = text.slice(a, b)
    if (pos >= a && pos <= b && cell.trim()) return [a + cell.length - cell.trimStart().length, a + cell.trimEnd().length]
    a = b + 1
  }
}

const marks: Record<string, [string, string]> = {
  bold: ['**', '**'], italic: ['*', '*'], strike: ['~~', '~~'], underline: ['<u>', '</u>'], code: ['`', '`'],
}
const heading = /^(#{1,6})(?:[ \t]+|$)/
const bullet = /^[-+*][ \t]+/
const ordered = /^\d+[.)][ \t]+/
const quote = /^>[ \t]?/
const block = /^(?:#{1,6}(?:[ \t]+|$)|>[ \t]?|(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/

function escapedStyle(text: string, pos: number, marker?: string) {
  const prior = text[pos - 1] ?? ''
  return prior === '\\' || (marker?.startsWith('_') && /[\p{L}\p{N}]/u.test(prior))
}

function clearFormatting(value: string) {
  return value.split('\n').map(line => {
    let text = line.replace(block, '')
      .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
      .replace(/<\/?u>/gi, '')
    // Unwrap nested styles without treating multiplication or snake_case as emphasis.
    for (let depth = 0; depth < 4; depth++) {
      const flat = text.replace(/(\*{1,3}|~~|`{1,8}|_{1,3})(\S(?:.*?\S)?)\1/gu,
        (raw, marker, inner, pos) => escapedStyle(text, pos, marker) ? raw : inner)
      if (flat === text) break
      text = flat
    }
    return text
  }).join('\n')
}

export function sourceCommand(el: HTMLTextAreaElement, command: string): boolean {
  const { value: text, selectionStart: start, selectionEnd: end, selectionDirection: direction } = el
  const [left, right] = lines(text, start, end)
  const selected = text.slice(start, end)
  const whole = text.slice(left, right)
  const doc = el.ownerDocument

  function select(from: number, to = from) {
    el.focus({ preventScroll: true })
    el.setSelectionRange(from, to, direction)
    return true
  }
  function edit(a: number, b: number, value: string, from = a, to = from + value.length) {
    if (el.readOnly || el.disabled) return true
    if (text.slice(a, b) === value) return select(from, to)
    select(a, b)
    // insertText participates in the native textarea undo stack on Chromium/WebKit.
    // Some WebViews disable it or omit the input event, so keep a DOM fallback.
    let notified = false
    const notice = () => { notified = true }
    el.addEventListener('input', notice)
    try {
      if (doc.activeElement === el) doc.execCommand?.(value ? 'insertText' : 'delete', false, value)
    } catch { /* Unsupported by this engine. */ }
    el.removeEventListener('input', notice)
    if (el.value === text) el.setRangeText(value, a, b, 'end')
    select(from, to)
    if (!notified) el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }

  switch (command) {
    case 'selectWord': return select(...word(text, start))
    case 'selectLine': return select(left, right)
    case 'selectScope': {
      if (!selected && whole) return select(...(scope(text, left, right, start) ?? word(text, start)))
      if (start > left || end < right) return select(left, right)
      let a = left
      let b = right
      while (a > 0) {
        const [prev] = lines(text, a - 1, a - 1)
        if (!text.slice(prev, a - 1).trim()) break
        a = prev
      }
      while (b < text.length) {
        const [, next] = lines(text, b + 1, b + 1)
        if (!text.slice(b + 1, next).trim()) break
        b = next
      }
      return a < start || b > end ? select(a, b) : select(0, text.length)
    }
    case 'deleteWord': {
      const a = selected ? start : word(text, start, true)[0]
      return edit(a, end, '')
    }
    case 'deleteRow': {
      if (whole.includes('\n') || !isTableRow(text, left, right)) return true
      return right === text.length ? edit(left - 1, right, '') : edit(left, right + 1, '')
    }
    case 'top': select(0); el.scrollTop = 0; el.scrollLeft = 0; return true
    case 'bottom': select(text.length); el.scrollTop = el.scrollHeight; return true
    case 'jumpSelection': {
      select(start, end)
      const style = getComputedStyle(el)
      const line = text.slice(0, direction === 'backward' ? start : end).split('\n').length - 1
      el.scrollTop = Math.max(0, line * (parseFloat(style.lineHeight) || 24) + (parseFloat(style.paddingTop) || 0) - el.clientHeight / 2)
      return true
    }
    case 'table': {
      const data = selected ? selected.replace(/\n$/, '').split('\n').map(line =>
        line.replace(/\|/g, (_, pos) => line[pos - 1] === '\\' ? '|' : '\\|')) : ['', '']
      const prefix = start > left ? '\n' : ''
      const suffix = end < right || selected.endsWith('\n') ? '\n' : ''
      const table = '| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n' + data.map(cell => '| ' + cell + ' |  |  |').join('\n')
      const cell = start + prefix.length + 2
      return edit(start, end, prefix + table + suffix, cell, cell + 3)
    }
    case 'fence':
    case 'math': {
      const math = command === 'math'
      const [a] = lines(text, Math.max(0, left - 1), Math.max(0, left - 1))
      const [, b] = lines(text, right + 1, right + 1)
      const opening = text.slice(a, left - 1)
      const marker = math ? '$$' : opening.match(/^(`{3,}|~{3,})/)?.[1]
      if (left && marker && (!math || opening === marker) && text.slice(right + 1, b) === marker) {
        return edit(a, b, whole, start - (left - a), end - (left - a))
      }
      const wrapped = math ? /^\$\$\n([\s\S]*)\n\$\$$/.exec(whole) : /^(`{3,}|~{3,})[^\n]*\n([\s\S]*)\n\1$/.exec(whole)
      if (wrapped) return edit(left, right, wrapped[math ? 1 : 2])
      let delimiter = '$$'
      if (!math) {
        delimiter = '```'
        for (const [run] of whole.matchAll(/`{3,}/g)) if (run.length >= delimiter.length) delimiter = run + '`'
      }
      const shift = delimiter.length + 1
      return edit(left, right, delimiter + '\n' + whole + '\n' + delimiter, start + shift, end + shift)
    }
    case 'image':
    case 'link': {
      const prefix = command === 'image' ? '![' : '['
      const title = selected || (command === 'image' ? '图片描述' : '链接文字')
      const url = 'https://'
      const pos = start + prefix.length + (selected ? title.length + 2 : 0)
      return edit(start, end, prefix + title + '](' + url + ')', pos, pos + (selected ? url : title).length)
    }
    case 'clear': {
      if (!selected) {
        const plain = clearFormatting(whole)
        const cursor = left + Math.min(plain.length, start - left)
        return edit(left, right, plain, cursor, cursor)
      }
      let a = start
      let b = end
      for (const [open, close] of Object.values(marks)) {
        if (a >= open.length && text.slice(a - open.length, a) === open && text.startsWith(close, b)) {
          a -= open.length
          b += close.length
        }
      }
      return edit(a, b, clearFormatting(selected))
    }
  }

  if (Object.hasOwn(marks, command)) {
    let [open, close] = marks[command]
    const italic = command === 'italic'
    const inner = selected.trim() || selected
    const from = start + selected.indexOf(inner)
    const to = from + inner.length
    const before = text.slice(0, from)
    const after = text.slice(to)
    if (command === 'code') {
      const wholeCode = /^(`+)([^`].*?[^`]|[^`])\1$/s.exec(inner)
      if (wholeCode) return edit(from, to, wholeCode[2])
      let n = 1
      for (const [run] of inner.matchAll(/`+/g)) n = Math.max(n, run.length + 1)
      const pad = /^`|`$/.test(inner) ? ' ' : ''
      open = '`'.repeat(n) + pad
      close = pad + '`'.repeat(n)
    }
    const evenStars = (s: string) => (s.match(/^\*+/)?.[0].length ?? 0) % 2 === 0
    if (before.endsWith(open) && after.startsWith(close) && (!italic || !evenStars(after))) {
      return edit(from - open.length, to + close.length, inner)
    }
    if (inner.length >= open.length + close.length && inner.startsWith(open) && inner.endsWith(close) &&
        (!italic || !evenStars(inner))) {
      return edit(from, to, inner.slice(open.length, -close.length))
    }
    return edit(from, to, open + inner + close, from + open.length, to + open.length)
  }

  const level = /^heading([1-6])$/.exec(command)?.[1]
  if (!level && !['paragraph', 'headingUp', 'headingDown', 'quote', 'ordered', 'bullet', 'indent', 'outdent'].includes(command)) return false
  const rows = whole.split('\n')
  const marker = command === 'quote' ? quote : command === 'ordered' ? ordered : command === 'bullet' ? bullet : null
  const remove = rows.every(line => !line.trim() || (marker ? marker.test(line.trimStart()) : level && heading.exec(line.trimStart())?.[1].length === +level))
  let count = 0
  const output = rows.map(line => {
    if (rows.length > 1 && !line.trim()) return line
    if (command === 'indent') return '  ' + line
    if (command === 'outdent') return line.replace(/^(\t| {1,2})/, '')
    const body = line.trimStart()
    const indent = line.slice(0, line.length - body.length)
    if (command === 'paragraph') return indent + body.replace(block, '')
    if (marker) {
      if (remove && body) return indent + body.replace(marker, '')
      if (command === 'quote') return quote.test(body) ? line : indent + '> ' + body
      const prefix = command === 'ordered' ? ++count + '. ' : '- '
      return indent + prefix + body.replace(bullet, '').replace(ordered, '')
    }
    const old = heading.exec(body)?.[1].length ?? 0
    const next = level ? (remove && body ? 0 : +level)
      : command === 'headingUp' ? Math.max(1, old - 1) : !old || old === 6 ? 0 : old + 1
    return indent + (next ? '#'.repeat(next) + ' ' : '') + body.replace(heading, '')
  })
  const updated = output.join('\n')
  const from = Math.max(left, start + output[0].length - rows[0].length)
  const to = Math.max(from, end + updated.length - whole.length)
  return edit(left, right, updated, from, to)
}
