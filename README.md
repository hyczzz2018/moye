# 墨页 Moye 0.5.1

一个面向本地 Markdown 文档的轻量桌面编辑器。Rust 负责文件、窗口、原生对话框与打包，Wry 使用系统 WebView。编辑区域由 TypeScript、React 和 Tiptap 实现。

[下载最新正式版](https://github.com/hyczzz2018/moye/releases/latest) · [版本更新日志](CHANGLOG.md) · [智能体协作规则](AGENTS.md)

## 界面预览

![墨页浅色界面](docs/latest-light.png)

![墨页深色界面](docs/latest-dark.png)

原有功能示意图见 [图表缩放预览](docs/diagram-zoom.png)。

## 使用

当前正式版为 [0.5.1](https://github.com/hyczzz2018/moye/releases/tag/v0.5.1)。可用发布页的 `SHA256SUMS.txt` 核对文件完整性。

- Windows 10/11 x64 使用 `Moye-0.5.1-windows-x64-setup.exe`，需要 Microsoft Edge WebView2。未使用商业代码签名。
- macOS 11 及以上可打开 `Moye-0.5.1-universal.dmg`，将 `Moye.app` 拖入「应用程序」，然后推出镜像。也可使用 `Moye-0.5.1-universal.pkg`，两种安装包任选其一，均包含 Intel 和 Apple Silicon 版本。应用仅使用 ad-hoc 签名，未经 Apple Developer ID 签名或公证，Gatekeeper 可能阻止打开。建议使用更新过的系统 WebKit。
- Ubuntu 22.04 及以上、Debian 12 及以上的 amd64 环境，在下载目录中运行 `sudo apt install ./Moye-0.5.1-linux-amd64.deb`。需要 GTK 3 和 WebKitGTK 4.1。

按 **F1** 或点击左下角的键盘图标可搜索快捷键。部分 Mac 键盘需要按 Fn。参考 [Typora 官方快捷键表](https://support.typora.io/Shortcut-Keys/)，实际以应用内显示为准。操作系统或输入法可能会先处理部分组合键。

| 功能 | Windows / Linux | macOS |
| --- | --- | --- |
| 标题与正文 | Ctrl + 1–6、Ctrl + 0 | ⌘ 1–6、⌘ 0 |
| 全局搜索 | Ctrl + Shift + F | ⌘ ⇧ F |
| 查找、替换 | Ctrl + F、Ctrl + H | ⌘ F、⌘ H |
| 代码块 | Ctrl + Shift + K | ⌘ ⌥ C |
| 表格 | Ctrl + T | ⌘ ⌥ T |
| 引用 | Ctrl + Shift + Q | ⌘ ⌥ Q |
| 插入链接 | Ctrl + K | ⌘ K |
| 切换源码 | Ctrl + / | ⌘ / |
| 切换侧栏 | Ctrl + Shift + L | ⌘ ⇧ L |
| 专注、打字机 | F8、F9 | F8、F9 |
| 快速打开 | Ctrl + P | ⌘ ⇧ O |

源文件使用 UTF-8。复杂 HTML、YAML 等部分不支持的语法会进入源码模式。可视化编辑时列表标记和空行可能被规范化。公式块保留可编辑的 LaTeX 原文，暂不渲染。相对路径图片保留地址并显示占位文字，文档里的 HTTPS 图片会从对应站点加载。文件树按目录归组最近文件和当前文档的同级文本文件。

## 专注与窗口

按 F8 隐藏侧栏、标签页和工具栏，正文和表格保持原有对比度。再次按 F8 或点击「退出专注」恢复。桌面版默认使用一体化标题栏。拖动顶栏空白处移动窗口，双击最大化或还原。在「偏好设置」可恢复独立标题栏、选择跟随系统或指定明暗主题、切换四套皮肤。

macOS 上，点击红色关闭按钮或选择「Moye → 关闭窗口」后，墨页会保留在 Dock 中。点击 Dock 图标可恢复窗口和已保存的标签页。`⌘W` 只关闭当前文档，关闭最后一个标签页后再次打开会显示空白文档。按 `⌘Q` 或在应用菜单、Dock 菜单选择「退出」可退出当前进程。若有未保存的修改，关闭或退出前会逐个提示。

## 链接与导航

在编辑模式悬停查看链接目标，手形指针和底色高亮会提示链接范围。单击编辑文字，按住 Ctrl（macOS 用 ⌘）单击打开。打开外部程序后，请先切回墨页再用导航快捷键。

| 光标导航 | Windows / Linux | macOS |
| --- | --- | --- |
| 后退到上一个位置 | Alt + ← | ⌘ ⌥ ← |
| 前进到下一个位置 | Alt + → | ⌘ ⌥ → |

编辑区和源码区都支持导航。点击另一段、翻页移动光标、跳到文首文末、查找、点击大纲或切换文档后，可用快捷键或「更多操作」里的后退和前进恢复光标与阅读位置。单纯滚动、连续输入和方向键微调不会新增记录。后退后跳到新位置会清空原来的前进记录。每个窗口最多保留 100 条记录，跳过已关闭的标签页。

将鼠标移到文件名左侧的后退、前进箭头上可预览目标位置，点击箭头即可跳转。窗口较窄时箭头会自动隐藏。在大纲中，点击标题可跳转，点击标题前的箭头可折叠或展开子章节。

- 相对路径从当前文档所在目录解析。请先保存未命名文档。Markdown 和 TXT 在墨页内打开，优先激活已有标签页。可写成 `[笔记](<../资料/会议 记录.md>)` 或 `[章节](../说明.md#settings)`。
- 桌面版通过系统文件关联打开 Java、Vue、Rust 等允许的源码文件，例如 `[示例](../src/Example.vue)`。HTTP(S) 链接使用默认浏览器。请只打开可信链接。绝对路径、任意协议及可执行文件不受支持。

## 文档内导航和表格编辑

在标题前单独写一行 `<a id="settings"></a>` 或 `<a name="settings"></a>`，在目录中写 `[设置](#settings)`。在编辑模式点击目录链接即可跳到目标位置。锚点名称可用中英文、数字、下划线、短横线、点和冒号。修改锚点名称时，请在源码模式同步修改目录链接。

在编辑模式点入单元格，将鼠标移到表格左侧或上方的「+」可预览插入位置。点击左侧加号在当前行下方加行，点击上方加号在当前列右侧加列。表格旁的操作栏可设置整列对齐，点「…」可向上、向左插入或删除当前行列。空间不足时，操作会收进「…」菜单。宽表格可横向滚动。

正文和表格单元格内可用 `<br>`、`<br/>` 或 `<br />` 换行。切换到编辑模式时，如果遇到不支持的语法，墨页会提示首个需要检查的行号并保留源码。

## 图表预览

在普通段落中点工具栏的「插入图表」，可选择 Mermaid 流程图、时序图或传统流程图。也可以直接粘贴完整的图表代码块，或用墨页打开[示例文档](docs/diagrams.md)。

```mermaid
flowchart LR
    A([开始]) --> B{检查通过？}
    B -->|是| C([完成])
    B -->|否| D[修改]
    D --> B
```

编辑模式下，点击图形或「编辑源码」即可修改，预览随输入更新。点「完成」收起图表源码。源码模式和保存的 Markdown 文件保留代码块。语法错误时可以直接修改原文。

- `mermaid`、`mmd` 使用内置的 Mermaid 13 离线绘图，支持流程图、时序图、类图、状态图、甘特图、饼图和思维导图等。
- `flow`、`flowchart` 支持常见的 flowchart.js 节点定义、连线、条件分支和循环，也可使用 Mermaid 的 `graph` 或 `flowchart` 写法。传统流程图的自定义样式、连线方向提示和超链接只保存在源码中。
- 单图最多 50,000 个字符。渲染需要支持 Web Worker 的现代系统 WebView。

### 缩放与平移

![图表缩放、平移、展开和复制控件](docs/diagram-zoom.png)

将鼠标移到任意图表上即可显示控件。每张图都有独立视图，缩放和平移不会改动 Markdown 文件或其他图表。

- 右下角的两个放大镜用于放大和缩小，拖动图表或点击四个方向键可平移，点击中间的复位按钮可重新查看全图。
- 右上角的双向箭头可展开图表，点击关闭按钮或按 `Esc` 返回原视图。旁边的复制按钮可复制图表源码。
- 正文中的滚轮照常翻页。按住 `Ctrl`（macOS 也可用 `⌘`）滚动滚轮，围绕指针缩放当前图表。展开后可直接滚动滚轮缩放。

## 检查更新

桌面版可从「更多操作 → 检查更新」或「偏好设置」手动检查。macOS 也可从屏幕顶部菜单栏选择「Moye → 检查更新…」。默认在启动 3 秒后异步访问 [GitHub 最新正式版接口](https://api.github.com/repos/hyczzz2018/moye/releases/latest)，距离上次检查不足 24 小时则跳过。可在偏好设置中关闭「启动时自动检查更新」。请求不包含文档、路径或账号信息。GitHub 会收到常规网络请求信息（例如 IP 地址）。

发现新版时，点击右下角提示可查看发布说明。「稍后提醒」会在下次符合条件的启动检查时再次提示，「跳过此版本」仅忽略该版本的自动提示。手动检查不受这两项设置或时间间隔限制，网络异常时可手动重试。

点击「立即下载」后由系统浏览器下载对应平台的安装包，找不到匹配的安装包时可打开发布页。请保存文档并自行安装，墨页不会自动替换应用或重启。macOS 的签名和 Gatekeeper 限制仍然适用。

## 全局搜索

「更多操作 → 全局搜索」可查找当前窗口所有标签页的正文，包括未保存的内容。桌面端还会查找当前文档同目录中的 Markdown 和 TXT 文件，跳过隐藏文件、符号链接和子目录。用 ↑ / ↓ 选择文档，按 Enter 跳到首个匹配，再用查找栏切换匹配项。未命名文档和浏览器预览只搜索打开的标签页。

## 本地开发

需要 Node.js 22.12+、Rust stable 和对应平台的桌面依赖。Linux 构建环境可参考 `.github/workflows/build.yml`。

```sh
npm ci
npm test
npm run standalone
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
```

Rust 编译时会嵌入 `build/bin/Moye.html`。修改界面后可运行 `npm run desktop` 一次性重建网页和 Rust 程序。浏览器预览用 `npm run dev`，原生菜单、文件树和部分系统快捷键需要桌面端。

打包入口是 `scripts/package-windows.ps1`、`scripts/package-linux.sh` 和 `scripts/package-macos.py`。在 Linux 或 WSL 下，用 macOS 打包脚本将两个架构的程序封装为 PKG，再运行 `python3 scripts/package-dmg.py` 生成并校验同版本的 DMG。所需工具见各脚本开头。

每当 PR 合入 `develop`，[Build Moye installers](https://github.com/hyczzz2018/moye/actions/workflows/build.yml) 会自动测试并打包，支持普通合并、Squash 和 Rebase。直接推送到 `develop` 或关闭未合并的 PR 会跳过打包。有写入权限的开发者也可以选择 **Run workflow** 手动构建。登录 GitHub 后可从运行记录的 **Artifacts** 下载开发版。本地打包的文件位于 `release/` 目录。

## 开源许可

墨页 Moye 采用 [Apache License 2.0](LICENSE)（`Apache-2.0`）。第三方依赖遵循各自的许可证。
