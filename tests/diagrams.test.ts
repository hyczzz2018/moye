import { describe, expect, it } from 'vitest'
import { renderDiagram } from '../src/diagramRenderer'
import { diagramKind, diagramSource, templates } from '../src/diagrams'

describe('offline diagrams', () => {
  it('recognizes diagram fences without treating normal code as charts', () => {
    expect(diagramKind('MERMAID title')).toBe('mermaid')
    expect(diagramKind('mmd')).toBe('mermaid')
    expect(diagramKind('flowchart')).toBe('flow')
    expect(diagramKind('Flow')).toBe('flow')
    expect(diagramKind('mermaid-js')).toBeUndefined()
    expect(diagramKind('js')).toBeUndefined()
    expect(diagramKind(null)).toBeUndefined()
  })

  it.each([
    ['flowchart', templates.flowchart],
    ['flowchart', 'graph TD; A-->B; B-->C;'],
    ['sequence', templates.sequence],
    ['class', 'classDiagram\n  Animal <|-- Duck'],
    ['state', 'stateDiagram-v2\n  [*] --> Ready'],
    ['pie', 'pie title 进度\n "完成" : 70\n "待办" : 30'],
    ['gantt', 'gantt\n  dateFormat YYYY-MM-DD\n  写作 :2026-01-01, 2d'],
    ['mindmap', 'mindmap\n  root((中心))\n    分支'],
  ])('renders %s as a real SVG without a DOM', async (type, source) => {
    const result = await renderDiagram({ kind: 'mermaid', source, dark: false })
    if ('error' in result) throw Error(result.error)
    expect(result.svg).toContain('<svg')
    expect(result.svg).toContain('mermaid-' + type)
    expect(result.width).toBeGreaterThan(0)
    expect(result.height).toBeGreaterThan(0)
  })

  it('renders Chinese legacy flow nodes, branches, loops and shapes in both themes', async () => {
    const source = [
      'st=>start: 开始', 'op=>operation: 编辑|current', 'c=>condition: 通过？',
      'io=>inputoutput: 输出', 'e=>end: 完成', 'st->op->c', 'c(yes)->io->e', 'c(no,right)->op',
    ].join('\n')
    for (const dark of [false, true]) {
      const result = await renderDiagram({ source, dark, kind: 'flow' })
      if ('error' in result) throw Error(result.error)
      for (const word of ['开始', '编辑', '通过？', '输出', '完成', 'yes', 'no']) expect(result.svg).toContain(word)
      expect(result.svg).toContain(dark ? '#213d39' : '#e9f6f2')
      expect(result.svg).not.toContain('|current')
    }
  })

  it('allows Mermaid graph or edge syntax in a flowchart fence', () => {
    expect(diagramSource('flow', 'graph LR\nA-->B')).toBe('graph LR\nA-->B')
    expect(diagramSource('flow', 'A-->B')).toBe('flowchart TD\nA-->B')
  })

  it('returns actionable errors for unfinished or excessive diagrams', async () => {
    const render = (source: string) => renderDiagram({ source, dark: false, kind: 'mermaid' })
    expect(await render('flowchart TD\n  A -->')).toMatchObject({ error: expect.stringContaining('第 2 行') })
    expect(await render(' ')).toHaveProperty('error')
    expect(await render('X'.repeat(50001))).toHaveProperty('error')
    expect(() => diagramSource('flow', 'st=>start: 开始\nst->x')).toThrow('未定义的节点')
  })
})
