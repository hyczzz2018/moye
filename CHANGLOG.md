# 墨页 Moye 更新日志

按版本从新到旧排列。每次处理 MR（GitHub 称为 PR）时，先在「未发布」中记录改动及其影响，并附上 MR 链接。正式发布时再按版本归档。详细规则见 [智能体协作规则](AGENTS.md)。

## 未发布

### 构建

- PR 合入 `develop` 后，GitHub Actions 会自动测试并生成 Windows EXE、Linux DEB 和 macOS 通用版 PKG、DMG。仍可手动运行工作流。[PR #1](https://github.com/hyczzz2018/moye/pull/1)

### 修复

- 补齐锁文件中的 `@floating-ui/dom`，解决三端在 `npm ci` 阶段安装依赖失败的问题。[0834ed2](https://github.com/hyczzz2018/moye/commit/0834ed2cbea27ddaa9eeb2a80ad3b950b3e29c5a)
- Windows 打包兼容不同版本的 Cargo 构建目录，能找到 x64 版 WebView2 加载器。修正 NSIS 读取程序文件时的路径分隔符问题。[216ee5c](https://github.com/hyczzz2018/moye/commit/216ee5c36ebb22b418ccbbb1197942fbe11ad75b) · [8b1e4fc](https://github.com/hyczzz2018/moye/commit/8b1e4fc3178f506d7de5698c443109a2ae73f251)

### 文档

- 明确工作分支和提交标题按改动类型命名，禁止使用编码智能体代号作为分支前缀。详见[分支命名与提交信息](AGENTS.md#分支命名与提交信息)。
- 增加版本更新日志和中文智能体协作规则，明确每次处理 MR 时如何记录、核对和归档改动。

## 0.2.0（构建记录）

以下功能以 [0.2.0 首次入库的源码](https://github.com/hyczzz2018/moye/tree/961ef32ffc086dbcb11e0e117c97cf7b058911a6) 为准。此后项目[采用 Apache License 2.0 开源](https://github.com/hyczzz2018/moye/commit/0a7c39cfd9d3a5e137aaf1a0f66c604ab473d9cf)。

- 支持在可视化编辑和 Markdown 源码之间切换，可编辑表格、任务清单和代码块。
- 支持多标签页、文件树、快速打开、查找替换、专注模式、打字机模式和深色外观。
- 提供接近 Typora 的常用快捷键，按 `F1` 可搜索当前平台的快捷键。
- 保存时保留原文件的换行格式和 UTF-8 BOM。文件被外部修改或删除时，覆盖前会要求确认。
- 提供 Windows x64、Linux amd64 安装包，以及兼容 Intel 和 Apple 芯片的 macOS 通用版 PKG 与 DMG。

## 0.1.0（本地构建记录）

- 已有 Windows x64 EXE、Linux amd64 DEB 和 macOS 通用版 PKG。仓库未保留该版本源码，无法逐项核实与 0.2.0 的功能差异。
