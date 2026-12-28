import { mac } from './files'

// Typora's documented desktop defaults: https://support.typora.io/Shortcut-Keys/
// Tokens are platform specific. Ctrl in a Mac chord means the physical Control key.
export type Binding = readonly [id: string, label: string, windows: string, apple?: string]
export const groups: ReadonlyArray<readonly [string, readonly Binding[]]> = [
  ['文件', [
    ['new', '新建文档', 'Ctrl+N'], ['window', '新建窗口', 'Ctrl+Shift+N'],
    ['tab', '新建标签页', '', 'Cmd+T'],
    ['open', '打开', 'Ctrl+O'], ['quick', '快速打开', 'Ctrl+P', 'Cmd+Shift+O'],
    ['reopen', '重新打开关闭的文件', 'Ctrl+Shift+T'],
    ['save', '保存', 'Ctrl+S'], ['saveAs', '另存为', 'Ctrl+Shift+S'],
    ['preferences', '偏好设置', 'Ctrl+,'], ['close', '关闭文档', 'Ctrl+W'],
    ['switch', '切换文档', 'Ctrl+Tab', 'Cmd+`'],
  ]],
  ['编辑', [
    ['undo', '撤销', 'Ctrl+Z'], ['redo', '重做', 'Ctrl+Y', 'Cmd+Shift+Z'],
    ['cut', '剪切', 'Ctrl+X'], ['copy', '复制', 'Ctrl+C'], ['paste', '粘贴', 'Ctrl+V'],
    ['copyMd', '复制为 Markdown', 'Ctrl+Shift+C'], ['plain', '粘贴为纯文本', 'Ctrl+Shift+V'],
    ['selectAll', '全选', 'Ctrl+A'], ['selectLine', '选择当前行或表格行', 'Ctrl+L'],
    ['deleteRow', '删除表格行', 'Ctrl+Shift+Backspace'],
    ['selectScope', '选择样式范围或单元格', 'Ctrl+E'], ['selectWord', '选择单词', 'Ctrl+D'],
    ['deleteWord', '删除单词', 'Ctrl+Shift+D'],
    ['top', '跳到文首', 'Ctrl+Home', 'Cmd+↑'], ['jumpSelection', '跳到选区', 'Ctrl+J'],
    ['bottom', '跳到文末', 'Ctrl+End', 'Cmd+↓'],
    ['back', '后退到上一个位置', 'Alt+←', 'Cmd+Alt+←'],
    ['forward', '前进到下一个位置', 'Alt+→', 'Cmd+Alt+→'],
    ['globalSearch', '全局搜索', 'Ctrl+Shift+F'],
    ['find', '查找', 'Ctrl+F'], ['next', '查找下一个', 'F3', 'Cmd+G'],
    ['prev', '查找上一个', 'Shift+F3', 'Cmd+Shift+G'], ['replace', '替换', 'Ctrl+H'],
  ]],
  ['段落', [
    ['enter', '新段落', 'Enter'], ['break', '段内换行', 'Shift+Enter'],
    ...[1,2,3,4,5,6].map(n => ['heading' + n, '标题 ' + n, 'Ctrl+' + n] as const),
    ['paragraph', '正文', 'Ctrl+0'], ['headingUp', '提升标题级别', 'Ctrl+='],
    ['headingDown', '降低标题级别', 'Ctrl+-'], ['table', '插入表格', 'Ctrl+T', 'Cmd+Alt+T'],
    ['fence', '代码块', 'Ctrl+Shift+K', 'Cmd+Alt+C'],
    ['math', '公式块', 'Ctrl+Shift+M', 'Cmd+Alt+B'],
    ['quote', '引用', 'Ctrl+Shift+Q', 'Cmd+Alt+Q'],
    ['ordered', '有序列表', 'Ctrl+Shift+[', 'Cmd+Alt+O'],
    ['bullet', '无序列表', 'Ctrl+Shift+]', 'Cmd+Alt+U'],
    ['indent', '增加缩进', 'Ctrl+['], ['outdent', '减少缩进', 'Ctrl+]'],
    ['tabIndent', '缩进或下一单元格', 'Tab'], ['tabOutdent', '取消缩进或上一单元格', 'Shift+Tab'],
  ]],
  ['格式', [
    ['bold', '加粗', 'Ctrl+B'], ['italic', '斜体', 'Ctrl+I'], ['underline', '下划线', 'Ctrl+U'],
    ['code', '行内代码', 'Ctrl+Shift+`'], ['strike', '删除线', 'Alt+Shift+5', 'Ctrl+Shift+`'],
    ['link', '链接', 'Ctrl+K'], ['image', '图片', 'Ctrl+Shift+I', 'Cmd+Ctrl+I'],
    ['clear', '清除格式', 'Ctrl+\\'],
  ]],
  ['视图', [
    ['sidebar', '显示或隐藏侧栏', 'Ctrl+Shift+L'],
    ['outline', '大纲', 'Ctrl+Shift+1', 'Cmd+Ctrl+1'],
    ['articles', '文档列表', 'Ctrl+Shift+2', 'Cmd+Ctrl+2'],
    ['tree', '文件树', 'Ctrl+Shift+3', 'Cmd+Ctrl+3'],
    ['source', '源码模式', 'Ctrl+/'], ['focus', '专注模式', 'F8'], ['typewriter', '打字机模式', 'F9'],
    ['fullscreen', '全屏', 'F11', 'Cmd+Alt+F'],
    ['reset', '实际大小', 'Ctrl+Shift+0', ''], ['zoomIn', '放大', 'Ctrl+Shift+=', ''],
    ['zoomOut', '缩小', 'Ctrl+Shift+-', ''],
    ['help', '快捷键速查', 'F1'],
  ]],
]
export const bindings = groups.flatMap(([, rows]) => rows)
export function chord(binding: Binding, apple = mac) {
  return apple ? binding[3] ?? binding[2].replace(/^Ctrl\+/, 'Cmd+') : binding[2]
}
export function hint(id: string, apple = mac) {
  const row = bindings.find(([name]) => id === name)
  if (!row) return ''
  const key = chord(row, apple)
  return apple ? key.replace('Cmd+', '⌘').replace('Alt+', '⌥').replace('Ctrl+', '⌃').replace('Shift+', '⇧') : key
}

function buildKeymap(apple: boolean) {
  const map = new Map<string, string>()
  for (const row of bindings) {
    const key = chord(row, apple)
    if (key) map.set(key, row[0])
  }
  if (!apple) {
    map.set('Ctrl+Shift+Z', 'redo')
    map.set('Ctrl+Shift+Tab', 'previousTab')
  }
  map.set(apple ? 'Cmd+Q' : 'Ctrl+Q', 'quit')
  return map
}
const maps = [buildKeymap(false), buildKeymap(true)]
const physical: Record<string, string> = {
  BracketLeft: '[', BracketRight: ']', Backquote: '`', Backslash: '\\', Slash: '/',
  Minus: '-', Equal: '=', Comma: ',', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
}
const fallback: Record<string, string> = {
  '{': '[', '}': ']', '~': '`', '|': '\\', '+': '=', '_': '-', '?': '/', '!': '1',
  '@': '2', '#': '3', '%': '5', ')': '0', '，': ',', '【': '[', '】': ']', '、': '\\',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
}
export function actionFor(e: KeyboardEvent, apple = mac): string | undefined {
  if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || (!apple && e.getModifierState?.('AltGraph'))) return
  if (!apple && e.metaKey) return
  const primary = e.metaKey ? 'Cmd+' : ''
  const modifiers = primary + (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '')
  // Use the produced letter for alternate Latin layouts, the physical key for
  // punctuation, shifted digits, IMEs and Option-generated characters.
  const key = !e.altKey && /^[A-Za-z]$/.test(e.key) ? e.key.toUpperCase()
    : physical[e.code] ?? (/^(Key[A-Z]|Digit\d)$/.test(e.code) ? e.code.slice(-1)
      : fallback[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key))
  return maps[Number(apple)].get(modifiers + key)
}

export const nativeKeys = new Set(['enter', 'break', 'cut', 'copy', 'paste', 'selectAll', 'undo', 'redo'])
export const searchKeys = new Set(['back', 'forward', 'globalSearch', 'find', 'replace', 'next', 'prev'])
