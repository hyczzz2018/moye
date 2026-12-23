import { renderDiagram, type DiagramRequest } from './diagramRenderer'

self.onmessage = async (event: MessageEvent<DiagramRequest>) => {
  self.postMessage(await renderDiagram(event.data))
}
