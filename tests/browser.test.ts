import { afterEach, expect, it, vi } from 'vitest'
import { browserOpen, browserSave } from '../src/files'

afterEach(() => { vi.unstubAllGlobals() })

function setup() {
  let data = '\uFEFF# 过去\r\n正文\r\n'
  let revision = 1
  const write = vi.fn((text: string) => { data = text; revision++ })
  const handle = {
    name: '笔记.md',
    getFile: async () => ({
      lastModified: revision,
      size: data.length, name: '笔记.md',
      arrayBuffer: async () => new TextEncoder().encode(data).buffer,
    }),
    createWritable: async () => ({ write, close: vi.fn() }),
  }
  vi.stubGlobal('showOpenFilePicker', async () => [handle])
  return { write, modify: () => revision++ }
}

it('preserves UTF-8 BOM and Windows line endings when saving with a browser handle', async () => {
  const { write } = setup()
  const note = (await browserOpen())!
  expect(note.text).toBe('# 过去\n正文\n')
  const saved = await browserSave(note.local, note.path, '# 今天\n记录\n', false)
  expect(write).toHaveBeenCalledWith('\uFEFF# 今天\r\n记录\r\n')
  expect(saved.path).toBe('笔记.md')
  await browserSave(saved.local, saved.path, '第三次', false)
  expect(write).toHaveBeenCalledTimes(2)
})

it('refuses a stale browser handle when the on-disk file has changed', async () => {
  const { write, modify } = setup()
  const note = (await browserOpen())!
  modify()
  await expect(browserSave(note.local, note.path, '新的内容', false)).rejects.toThrow('另存为')
  expect(write).not.toHaveBeenCalled()
})
