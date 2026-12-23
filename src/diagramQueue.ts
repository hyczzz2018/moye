import DiagramWorker from './diagram.worker?worker&inline'
import type { DiagramRequest, DiagramResult } from './diagramRenderer'

type Job = { request: DiagramRequest; done?: (result: DiagramResult) => void }

// One worker for all tabs. A slow diagram cannot freeze the editor or hold up
// later previews indefinitely. Drop superseded edits before they reach it.
const queue = new Set<Job>()
let worker: Worker | undefined
let busy = false
let idle: number | undefined

function stop() {
  worker?.terminate()
  worker = undefined
}

function next() {
  if (busy) return
  clearTimeout(idle)
  const job = queue.values().next().value
  if (!job) {
    idle = window.setTimeout(stop, 60000)
    return
  }
  queue.delete(job)
  busy = true
  const timeout = window.setTimeout(() => fail('绘图超时，请简化图表后重试'), 8000)
  function finish(result: DiagramResult) {
    clearTimeout(timeout)
    busy = false
    job?.done?.(result)
    next()
  }
  function fail(error: string) {
    stop()
    finish({ error })
  }
  try {
    worker ??= new DiagramWorker()
    worker.onmessage = event => finish(event.data)
    worker.onerror = event => {
      event.preventDefault()
      fail('无法启动绘图引擎，请检查系统 WebView 版本')
    }
    worker.postMessage(job.request)
  } catch { fail('当前 WebView 无法启动绘图引擎') }
}

export function requestDiagram(request: DiagramRequest, done: (result: DiagramResult) => void) {
  const job: Job = { request, done }
  queue.add(job)
  next()
  return () => {
    queue.delete(job)
    job.done = undefined
  }
}
