import mermaid from 'mermaid'
import { diagramSource, type DiagramKind } from './diagrams'

export type DiagramRequest = { kind: DiagramKind; source: string; dark: boolean }
export type DiagramResult = { svg: string; width: number; height: number } | { error: string }

export async function renderDiagram({ kind, source, dark }: DiagramRequest): Promise<DiagramResult> {
  if (!source.trim()) return { error: '请输入图表源码' }
  if (source.length > 50000) return { error: '图表超过 50,000 字符，已保留源码' }
  const primary = dark ? '#213d39' : '#e9f6f2'
  const border = dark ? '#66ae9d' : '#59a795'
  const ink = dark ? '#ecf7f4' : '#143f38'
  const line = dark ? '#93c6bb' : '#477b73'
  try {
    const { svg, width, height } = await mermaid.render('moye', diagramSource(kind, source), {
      config: {
        startOnLoad: false, securityLevel: 'strict', linkSchemes: [], deterministic: true,
        output: { cssVariables: false, dataAst: false },
        theme: dark ? 'dark' : 'base',
        themeVariables: {
          fontFamily: 'sans-serif', background: dark ? '#1d1e21' : '#ffffff',
          primaryColor: primary, mainBkg: primary, primaryBorderColor: border, nodeBorder: border,
          primaryTextColor: ink, nodeTextColor: ink, textColor: ink, lineColor: line,
          edgeLabelBackground: dark ? '#292b30' : '#f3f7f6',
        },
      },
    })
    return { svg, width, height }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message.split('\n')[0] : ''
    return { error: message.replace(/^Error at line (\d+), column (\d+):/, '第 $1 行，第 $2 列：').slice(0, 220) || '请检查图表语法' }
  }
}
