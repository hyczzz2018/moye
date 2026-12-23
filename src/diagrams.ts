export type DiagramKind = 'mermaid' | 'flow'

export function diagramKind(language?: string | null): DiagramKind | undefined {
  switch (language?.trim().toLowerCase().split(/\s+/)[0]) {
    case 'mermaid': case 'mmd': return 'mermaid'
    case 'flow': case 'flowchart': return 'flow'
  }
}

export const templates = {
  flowchart: 'flowchart LR\n  A([开始]) --> B{检查通过？}\n  B -->|是| C([完成])\n  B -->|否| D[修改]\n  D --> B',
  sequence: 'sequenceDiagram\n  用户->>编辑器: 保存文档\n  编辑器-->>用户: 保存成功',
  flow: 'st=>start: 开始\nop=>operation: 编辑文档\ne=>end: 完成\n\nst->op->e',
}

// Convert common Typora / flowchart.js syntax only for display. Use generated
// IDs and quoted labels so legacy names and punctuation remain plain text.
const shapes: Record<string, [string, string]> = {
  start: ['([', '])'], end: ['([', '])'], operation: ['[', ']'],
  subroutine: ['[[', ']]'], condition: ['{', '}'], parallel: ['{{', '}}'],
  inputoutput: ['[/', '/]'], input: ['[/', '/]'], output: ['[\\', '\\]'],
}
const label = (s: string) => '"' + s.replace(/#/g, '#35;').replace(/"/g, '#quot;')
  .replace(/</g, '#60;').replace(/>/g, '#62;') + '"'

export function diagramSource(kind: DiagramKind, source: string): string {
  const text = source.trim()
  if (kind === 'mermaid' || /^(?:graph|flowchart)\b/i.test(text)) return text
  if (!text.includes('=>')) return 'flowchart TD\n' + text
  const ids = new Map<string, string>()
  const lines = text.split(/\r?\n/).map(line => line.trim())
  const result = ['flowchart TD']
  const fail = (index: number, why: string): never => { throw new Error('第 ' + (index + 1) + ' 行：' + why) }
  lines.forEach((line, index) => {
    if (!line.includes('=>') || line.startsWith('%%')) return
    const def = /^([\w-]+)\s*=>\s*([a-z]+)\s*:\s*(.+)$/i.exec(line)
    if (!def) return fail(index, '请检查节点定义')
    const [, name, type, value] = def
    const key = type.toLowerCase()
    if (!Object.hasOwn(shapes, key)) return fail(index, '不支持的节点类型 ' + type)
    if (ids.has(name)) return fail(index, '重复的节点 ' + name)
    const id = 'N' + ids.size
    ids.set(name, id)
    const [open, close] = shapes[key]
    result.push(id + open + label(value.split(/:>|\|/)[0].trim()) + close)
  })
  lines.forEach((line, index) => {
    if (!line || line.startsWith('%%') || line.includes('=>')) return
    const chain = line.split('->').map(part => {
      const ref = /^([\w-]+)(?:\(([^)]*)\))?$/.exec(part.trim())
      if (!ref) return fail(index, '请检查节点连接')
      const id = ids.get(ref[1])
      if (!id) return fail(index, '未定义的节点 ' + ref[1])
      const branch = ref[2]?.split(',')[0].trim()
      const caption = branch && !/^(?:left|right|top|bottom)$/i.test(branch) ? branch.split('@').pop() : ''
      return { id, caption }
    })
    if (chain.length < 2) return fail(index, '请使用 -> 连接节点')
    for (let i = 1; i < chain.length; i++) {
      const { id, caption } = chain[i - 1]
      result.push(id + ' -->' + (caption ? '|' + label(caption) + '|' : '') + ' ' + chain[i].id)
    }
  })
  return result.join('\n')
}
