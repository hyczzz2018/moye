# 图表笔记

## Mermaid 流程图

```mermaid
flowchart LR
    A([草稿]) --> B{审核通过？}
    B -->|是| C([发布])
    B -->|否| D[修改]
    D --> B
```

## 时序图

```mermaid
sequenceDiagram
    作者->>墨页: 保存笔记
    墨页->>本地文件: 写入 Markdown
    本地文件-->>墨页: 写入完成
    墨页-->>作者: 已保存
```

## 传统流程图

```flow
st=>start: 开始
op=>operation: 编辑文档
cond=>condition: 检查通过？
save=>inputoutput: 保存文档
e=>end: 完成

st->op->cond
cond(yes)->save->e
cond(no,right)->op
```

## 甘特图

```mermaid
gantt
    title 写作计划
    dateFormat YYYY-MM-DD
    section 笔记
    收集资料 :a, 2026-12-23, 2d
    撰写初稿 :b, after a, 3d
    复核发布 :after b, 1d
```
