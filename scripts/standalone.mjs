// Package the Vite production build as one file, independent of the current cwd.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const bin = new URL('../build/bin/', import.meta.url)
const read = name => readFileSync(new URL(name, dist), 'utf8').replace(/\r\n?/g, '\n')
const svg = name => 'data:image/svg+xml;base64,' + readFileSync(new URL(name, dist)).toString('base64')
const logo = svg('moye.svg')
const hills = svg('hills.svg')
const inlineImages = text => text.replaceAll('/moye.svg', logo).replaceAll('/hills.svg', hills)

// Only accept our local, single-entry Vite bundle. Never fetch remote scripts.
const html = inlineImages(read('index.html'))
const script = html.match(/<script type="module" (?:crossorigin )?src="\.?\/(assets\/[\w-]+\.js)"><\/script>/)
const sheet = html.match(/<link rel="stylesheet" (?:crossorigin )?href="\.?\/(assets\/[\w-]+\.css)"\s*\/?>/)
const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="[^"]*"\s*\/?>/)
if (!script || !sheet || !policy || (html.match(/<script\b/gi) ?? []).length !== 1) {
  throw new Error('需要仅包含一个本地入口脚本、样式表和 CSP 的 Vite 生产构建。')
}

// Escape HTML parser delimiters before hashing the exact UTF-8 script text.
const notices = ['LICENSE', 'THIRD_PARTY_NOTICES'].map(file =>
  readFileSync(new URL('../node_modules/mermaid/' + file, import.meta.url), 'utf8').replace(/\r\n?/g, '\n'),
).join('\n')
const js = inlineImages(read(script[1])).replace(/<(?=!--|\/?script\b)/gi, '\\x3c') +
  '\n/*! Mermaid\n' + notices.replaceAll('*/', '* /') + '\n*/'
const css = inlineImages(read(sheet[1]))
if (/<\/style\b|@import\b|url\((?!["']?data:)/i.test(css) || /\bimport\s*\(|\/assets\//.test(js)) {
  throw new Error('构建中还有未内联的资源，请检查分包和样式表。')
}
const hash = createHash('sha256').update(js).digest('base64')
const csp = `default-src 'none'; script-src 'sha256-${hash}'; worker-src blob:; style-src 'unsafe-inline'; img-src data: https:; base-uri 'none'; form-action 'none'`
// Use callbacks so that JS regex replacement tokens such as $& remain literal.
const output = html
  .replace(policy[0], () => `<meta http-equiv="Content-Security-Policy" content="${csp}">`)
  .replace(sheet[0], () => `<style>${css}</style>`)
  .replace(script[0], () => `<script type="module">${js}</script>`)

mkdirSync(bin, { recursive: true })
writeFileSync(new URL('Moye.html', bin), output)
console.log(`build/bin/Moye.html  ${(Buffer.byteLength(output) / 1024).toFixed(1)} KiB`)
