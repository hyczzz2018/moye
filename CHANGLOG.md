# 墨页 Moye 更新日志

按版本从新到旧排列。每次处理 MR（GitHub 称为 PR）时，先在「未发布」中记录改动及其影响，并附上 MR 链接。正式发布时再按版本归档。详细规则见 [智能体协作规则](AGENTS.md)。

## 未发布

## 0.5.1（2026-12-30）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.5.1) · [三端构建记录](https://github.com/hyczzz2018/moye/actions) · [PR #19](https://github.com/hyczzz2018/moye/pull/19) · [PR #21](https://github.com/hyczzz2018/moye/pull/21)

### 修复

- [Issue #20](https://github.com/hyczzz2018/moye/issues/20) 中，表格里的 `string\[\]`、`long\[\]` 等数组类型写法不再被误判为 LaTeX 语法。关闭文档后重新打开也能进入编辑模式。[PR #21](https://github.com/hyczzz2018/moye/pull/21)

### 性能

- [Issue #18](https://github.com/hyczzz2018/moye/issues/18) 的初步修复已提交到 [PR #19](https://github.com/hyczzz2018/moye/pull/19)。源码模式下，普通字符输入直接使用输入事件提供的插入长度更新光标历史，避免每次按键扫描完整 Markdown 文本。粘贴、替换和输入法组合继续使用精确差异计算。Issue #18 仍开放，编辑模式超长正文布局卡顿仍在跟进。

### 构建

- 同步 Windows、macOS 和 Linux 应用及安装包版本至 0.5.1。无需迁移文档或重置偏好设置。

## 0.5.0（2026-12-29）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.5.0) · [Windows 构建](https://github.com/hyczzz2018/moye/actions/runs/52527531239/job/162512303975) · [Linux 构建](https://github.com/hyczzz2018/moye/actions/runs/52527531239/job/162512303747) · [PR #17](https://github.com/hyczzz2018/moye/pull/17)

### 改进

- 调整中文正文、标题和侧栏的字体与间距，更新引用样式和侧栏山水插画。大纲按章节分层，点击箭头可折叠子章节。顶部格式工具栏的布局和快捷键保持不变。
- 在文件名左侧增加光标后退与前进按钮。悬停可预览目标章节、文件或光标附近的文字，点击后跳转。窗口较窄时仍可使用快捷键或「更多操作」。
- 在编辑模式点入表格即可调整整列对齐、增删行列。悬停表格边缘的加号可预览插入位置。新行沿用各列对齐方式，插入与随后输入的文字可分开撤销。宽表格可横向滚动，无需转换已有文档。

### 修复

- 修复在源码模式增删段落后，切回编辑模式再使用光标后退或前进可能跳到错误段落的问题。导航到宽表格时，表格会横向滚动以显示目标单元格。

### 构建

- 同步 Windows、macOS 和 Linux 应用及安装包版本至 0.5.0。无需迁移文档或重置偏好设置。
- GitHub 的 macOS 托管机器容量不足，本次 DMG 和 PKG 使用仓库脚本从同一提交在 Linux 上交叉构建。已校验 Intel 和 Apple 芯片架构、应用临时签名和镜像完整性，尚未在 macOS 真机上运行验证。

## 0.4.3（2026-12-29）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.4.3) · [三端构建记录](https://github.com/hyczzz2018/moye/actions/runs/52445164064)

### 新增

- 桌面版默认在启动 3 秒后向 GitHub 检查正式版更新，距离上次检查不足 24 小时会跳过。可在偏好设置关闭自动检查，仍可从「更多操作」、偏好设置或 macOS 的「Moye → 检查更新…」手动检查。关闭后重新打开检查窗口，可继续查看当次结果。发现新版可查看说明、稍后提醒或跳过此版本。仅点击下载后才会打开浏览器，需手动安装，无需迁移文档。[PR #14](https://github.com/hyczzz2018/moye/pull/14)

### 修复

- 修复 macOS 关闭窗口后直接退出的问题。点击 Dock 图标可恢复窗口和已保存的标签页。`⌘W` 关闭当前文档，关闭最后一页后重新打开会显示空白文档。`⌘Q`、应用菜单和 Dock 菜单可退出，未保存的文档会逐个提示，可取消。Windows 和 Linux 的关闭行为不变，无需调整设置。[Issue #9](https://github.com/hyczzz2018/moye/issues/9) · [PR #15](https://github.com/hyczzz2018/moye/pull/15)

### 构建

- 同步 Windows、macOS 和 Linux 的应用版本及安装包版本至 0.4.3，升级后可继续使用现有文档和偏好设置。[PR #16](https://github.com/hyczzz2018/moye/pull/16)

## 0.4.2（2026-12-29）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.4.2) · [Windows 和 Linux 构建](https://github.com/hyczzz2018/moye/actions/runs/52278883512) · [macOS 通用版构建](https://github.com/hyczzz2018/moye/actions/runs/52414645282)

### 新增

- 编辑模式和源码模式支持同一文档内及跨标签页的光标后退与前进。点击其他段落、查找、翻页移动光标或跳到文首文末后，可按 Alt + ← / →（macOS 用 ⌘ ⌥ ← / →）或从「更多操作」切换位置。滚轮浏览、连续输入和方向键微调不会新增记录。无需迁移文档。[PR #13](https://github.com/hyczzz2018/moye/pull/13)

## 0.4.1（2026-12-28）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.4.1) · [三端构建记录](https://github.com/hyczzz2018/moye/actions/runs/52273914617)

### 修复

- 修复切换标签、打开其他文件、全局搜索跳转以及调用外部程序后缺少返回记录的问题。在墨页中按 Alt + ←（macOS 用 ⌘ ⌥ ←）可返回原文的光标和滚动位置。已关闭的标签页会跳过。链接悬停时显示手形指针和轻微高亮，单击仍可编辑文字。[PR #11](https://github.com/hyczzz2018/moye/pull/11)

### 构建

- 同步 Windows、macOS 和 Linux 安装包版本至 0.4.1。升级后可直接使用原有文档和偏好设置。[PR #12](https://github.com/hyczzz2018/moye/pull/12)

## 0.4.0（2026-12-28）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.4.0) · [Windows 与 macOS 构建](https://github.com/hyczzz2018/moye/actions/runs/52265930252) · [Linux 构建](https://github.com/hyczzz2018/moye/actions/runs/52266756530)

[PR #7：外观设置、皮肤与全局搜索](https://github.com/hyczzz2018/moye/pull/7)

### 新增

- 偏好设置新增「幽兰」「素笺」「天青」「紫烟」四套皮肤，每套均支持浅色、深色和跟随系统。默认保留原配色「幽兰」，切换皮肤不改变外观模式或文档内容。
- 「编辑区使用皮肤背景」默认开启。关闭后，正文和源码区在浅色模式下使用白底，深色模式下使用幽兰深灰底，侧栏和工具栏保留所选皮肤。
- 外观可选「系统」「浅色」「深色」。新用户默认跟随系统实时切换，已有的浅色或深色偏好会保留。侧栏按钮可循环切换。
- 全局搜索支持当前窗口所有标签页和当前文档同目录下的 Markdown、TXT 文件。优先搜索未保存内容，选择结果可跳转至查找栏。macOS 使用 ⌘ ⇧ F，Windows 和 Linux 使用 Ctrl + Shift + F，另存为快捷键保持不变。
- 桌面端可在偏好设置中开启「显示独立标题栏」，通过顶栏空白处拖动窗口。macOS 保留原生窗口按钮，Windows 和 Linux 在应用内显示窗口按钮。默认隐藏独立标题栏，减少 Windows 下重复显示的文件名和深色模式顶部的亮色横条。保留已有偏好，无需迁移文档。[Issue #6](https://github.com/hyczzz2018/moye/issues/6)

### 改进

- 加深四套浅色皮肤的辅助文字和代码高亮，将大纲层级、搜索结果辅助信息和查找计数的最小字号调至 12px。正文、背景和深色配色保持不变，无需调整已有设置。

### 阅读与导航

[PR #10：专注模式、标题栏、链接跳转与 macOS 图标](https://github.com/hyczzz2018/moye/pull/10)

- 专注模式隐藏侧栏和工具栏，保留正文与表格的对比度。按 F8 或点击「退出专注」恢复。[Issue #5](https://github.com/hyczzz2018/moye/issues/5)
- Windows 一体化标题栏支持双击空白处最大化和还原，窗口按钮随状态更新。macOS 缩小程序图标，增加 Dock 中的透明边距。[Issue #6](https://github.com/hyczzz2018/moye/issues/6)
- 链接悬停显示目标，Ctrl + 单击（macOS 用 ⌘）可打开相对路径文档、支持的源码文件与网页。Alt + ←（macOS 用 ⌘ ⌥ ←）返回文档或大纲跳转前的位置，无需转换文档。[Issue #8](https://github.com/hyczzz2018/moye/issues/8)

## 0.3.2（2026-12-28）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.3.2) · [三端构建记录](https://github.com/hyczzz2018/moye/actions/runs/52214119486)

### 修复

- 带独立空锚点 `<a id="…"></a>` 或 `<a name="…"></a>` 的文档可直接进入编辑模式。点击目录中的 `#锚点` 链接即可跳转。编辑后保存会保留锚点和链接，无需修改已有文档。[PR #4](https://github.com/hyczzz2018/moye/pull/4)
- 支持正文和表格单元格内的 `<br>` 换行，修复相邻表格在保存后多出空段落的问题。切换编辑模式遇到暂不支持的语法时会提示行号。

## 0.3.1（2026-12-23）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.3.1) · [Windows 和 Linux 构建](https://github.com/hyczzz2018/moye/actions/runs/51307481747) · [macOS 通用版构建](https://github.com/hyczzz2018/moye/actions/runs/51311004019)

### 改进

- Mermaid 和传统流程图支持独立缩放、拖动、四向平移和一键复位。长图默认完整显示，展开查看后按 `Esc` 返回原视图。可一键复制图表源码。查看操作不会改动 Markdown，无需迁移文档。[PR #3](https://github.com/hyczzz2018/moye/pull/3)

## 0.3.0（2026-12-23）

[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.3.0) · [三端构建记录](https://github.com/hyczzz2018/moye/actions/runs/51301941902)

### 新增

- Windows、macOS 和 Linux 的编辑模式现已支持离线渲染 Mermaid 图表和常用的 `flow`、`flowchart` 流程图语法。支持浅色、深色主题和大图原始尺寸查看。[PR #2](https://github.com/hyczzz2018/moye/pull/2)
- 工具栏可插入流程图和时序图模板。也可以粘贴完整的图表代码块，点击图形编辑源码并查看实时预览。语法错误时保留源码并提示原因。[查看示例](docs/diagrams.md)

## 0.2.0（2026-12-23）

墨页首次在 GitHub 发布正式版，采用 [Apache License 2.0](LICENSE) 开源。[下载安装包与 SHA-256 校验文件](https://github.com/hyczzz2018/moye/releases/tag/v0.2.0)

### 编辑与保存

- 支持在可视化编辑和 Markdown 源码之间切换，可编辑表格、任务清单和代码块。
- 支持多标签页、文件树、快速打开、查找替换、专注模式、打字机模式和深色外观。
- 提供接近 Typora 的常用快捷键，按 `F1` 可搜索当前平台的快捷键。
- 保存时保留原文件的换行格式和 UTF-8 BOM。文件被外部修改或删除时，覆盖前会要求确认。

### 构建

- PR 合入 `develop` 后，GitHub Actions 会自动测试并生成 Windows EXE、Linux DEB 和 macOS 通用版 PKG、DMG。仍可手动运行工作流。[PR #1](https://github.com/hyczzz2018/moye/pull/1)

### 修复

- 补齐锁文件中的 `@floating-ui/dom`，解决三端在 `npm ci` 阶段安装依赖失败的问题。[0834ed2](https://github.com/hyczzz2018/moye/commit/0834ed2cbea27ddaa9eeb2a80ad3b950b3e29c5a)
- Windows 打包兼容不同版本的 Cargo 构建目录，能找到 x64 版 WebView2 加载器。修正 NSIS 读取程序文件时的路径分隔符问题。[216ee5c](https://github.com/hyczzz2018/moye/commit/216ee5c36ebb22b418ccbbb1197942fbe11ad75b) · [8b1e4fc](https://github.com/hyczzz2018/moye/commit/8b1e4fc3178f506d7de5698c443109a2ae73f251)

### 文档

- 明确工作分支和提交标题按改动类型命名，禁止使用编码智能体代号作为分支前缀。详见[分支命名与提交信息](AGENTS.md#分支命名与提交信息)。
- 增加版本更新日志和中文智能体协作规则，明确每次处理 MR 时如何记录、核对和归档改动。

## 0.1.0（本地构建记录）

- 已有 Windows x64 EXE、Linux amd64 DEB 和 macOS 通用版 PKG。仓库未保留该版本源码，无法逐项核实与 0.2.0 的功能差异。
