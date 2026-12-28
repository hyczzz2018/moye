import { expect, it } from 'vitest'
import { destinationFor } from '../src/links'

it('decodes relative names without interpreting an encoded # as a fragment', () => {
  expect(destinationFor('../文档/a%20%23.md#top')).toEqual({ web: false, target: '../文档/a #.md', fragment: '#top' })
  expect(destinationFor('https://example.org/a?q=1#top')).toEqual({ web: true, target: 'https://example.org/a?q=1#top' })
  expect(destinationFor('#小节')).toEqual({ web: false, target: '', fragment: '#小节' })
})
it.each(['javascript:alert(1)', 'file:///a', '//example.org', '%2fetc/passwd', 'a%00.md',
  'https://user@example.org', 'data:text/plain,abc', '%5c%5chost', 'C:/a.md', 'bad%zz'])(
  'rejects invalid or non-local link %s', href => expect(destinationFor(href)).toBeUndefined())
