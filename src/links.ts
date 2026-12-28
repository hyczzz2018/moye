import { isFragment } from './anchors'

export type Destination = { web: boolean; target: string; fragment?: string }

// Decode paths once, after separating a literal # from an encoded filename.
export function destinationFor(href: string): Destination | undefined {
  if (!href || href !== href.trim() || /[\u0000-\u001f\\]/.test(href)) return
  try {
    if (/^https?:\/\//i.test(href)) {
      const url = new URL(href)
      if (!url.hostname || url.username || url.password) return
      return { web: true, target: url.href }
    }
    if (isFragment(href)) return { web: false, target: '', fragment: href }
    const hash = href.indexOf('#')
    const target = decodeURIComponent(hash < 0 ? href : href.slice(0, hash))
    if (!target || target.startsWith('/') || /[:\\\u0000-\u001f]/.test(target)) return
    return { target, web: false, fragment: hash < 0 ? undefined : href.slice(hash) }
  } catch { return }
}

export type ReadingPlace = { id: number; pos: number; top: number; left?: number; offset?: number; source: boolean }
export type Navigation = { id: number; fragment?: string; place?: ReadingPlace }
