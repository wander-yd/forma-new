# F O R M A — Architecture

![Forma logo](architecture/forma-logo.png)

Forma 是一个 **XMind + OneNote** 风格的 Obsidian Plugin（不再只叫 XMind plugin，范围已扩大）。

| 名称 | 用途 |
|---|---|
| **Forma** | Obsidian Plugin |
| Forma Core | 共享核心引擎 |
| Forma Canvas | 混合知识画布 |
| Forma Board | 在线协作平台 |
| Forma Studio | 未来独立软件 |

> 初步架构方向，并非最终 Technical Specification。代码现在的模块、热点和目标拆分见 [design/code-architecture.md](design/code-architecture.md)。

## 1. Goal

建立一个统一、可扩展、低维护成本的视觉知识管理系统，结合：

- **XMind** — 层级思考、自动布局。
- **OneNote** — 无限画布、自由摆放与编辑。
- **Obsidian** — Markdown、Wikilink、Backlink、Search。
- **Online Board** — 选择性分享、多人实时协作。

长期允许脱离 Obsidian 独立运行，但现阶段以 Obsidian Plugin 为主。

## 2. Core Design Principles

- **Data-first**：数据独立于呈现方式。
- **Multi-view**：同一份数据可以切换不同布局。
- **Modular**：各功能模块独立，避免互相依赖。
- **Obsidian-first, Web-ready**：优先支持 Obsidian，同时保留网页移植能力。
- **Single Source of Truth**：同一份内容只有一个权威数据来源。
- **Local-first**：私人资料默认储存在本地，只分享指定内容。

## 3. System Architecture

| Layer | Responsibility |
|---|---|
| Data Model | 节点、内容、ID、层级关系 |
| Core Engine | 增删改、排序、Undo/Redo |
| Layout Engine | 计算不同布局的位置 |
| Renderer | 呈现及编辑不同视图 |
| Canvas Engine | 自由摆放、缩放、拖动、选择 |
| Platform Adapter | 连接 Obsidian、Browser 或未来独立 App |
| Collaboration Layer | 权限、共享、实时同步 |

核心引擎不直接依赖 Obsidian API。

```
            Unified Data Model   (Content · ID · Hierarchy)
                      │
            Core Editing Engine  (Add · Delete · Move · Undo)
                      │
     ┌──────────┬─────┴─────┬──────────┐
  Mind Map     List       Cards      Table
     └──────────┴─────┬─────┴──────────┘
              Hybrid Canvas Engine
     Structured Views · Free Notes · Images · Connections
                      │
     ┌────────────────┼────────────────┐
  Obsidian         Webboard        Future App
 (Local Vault)  (Cloud/Realtime)  (Independent)

   One Engine · Multiple Views · Multiple Platforms
```

## 4. Multi-view System

同一份树状数据支持：Mind Map、Hierarchical List、Cards、Hierarchical Table。切换 View 不改变原始数据。

| Mind Map | List |
|---|---|
| ![](architecture/view-mindmap.png) | ![](architecture/view-list.png) |
| **Table** | **Cards** |
| ![](architecture/view-table.png) | ![](architecture/view-cards.png) |

统一编辑操作：

| Shortcut | Action |
|---|---|
| Tab | Add Child |
| Enter | Add Sibling |
| Shift + Tab | Promote Node |
| Delete | Delete Node |
| Collapse | Fold Children |

Hierarchical Table 根据父子关系自动计算 Cell、Row Span 和层级列。所有 View 共享同一套编辑逻辑，不分别实现数据管理。

## 5. Hybrid Canvas

![Hybrid canvas mockup](architecture/hybrid-canvas-mockup.png)

左边是自动布局的 XMind，右边和下方是自由摆放的 OneNote 内容。

同一个无限画布允许同时存在：

- Mind Map / List / Cards / Hierarchical Table
- Floating Markdown Notes
- Linked Files / Headings / Blocks
- Images
- Connections

每个结构化组件拥有独立布局，可自由移动及切换 View，不影响其他组件的位置。允许多个 View 引用同一份数据。

早期想法：

- Floating note 像 OneNote 一样，也许对应一个 heading。
- 可以嵌入（embed）另一个 note，或只作为 hyperlink。
- 可以插入图片。

## 6. Data & Storage

- Markdown：文字内容。
- JSON：节点关系、布局、坐标、大小、View 配置。
- Stable ID：稳定识别节点及内容。
- Attachments：图片及其他媒体。
- XMind：保留 Import / Export 兼容能力。

Markdown 内容可通过 Obsidian 原生搜索、链接及编辑。

## 7. Online Collaboration

未来通过独立 Web Adapter 支持：分享单个 Board、浏览器直接查看及编辑、无需安装 Obsidian、多人实时编辑、权限管理、Obsidian 与 Webboard 同步。

私人 Vault 不自动上传。共享 Board 需要明确的数据边界及同步规则。

设计（2026-12-24）：先做只能看的分享链接，再做一起编辑，见 [design/share-link.md](design/share-link.md)。一起编辑的设计（2026-12-26，还没做）：[design/edit-together.md](design/edit-together.md)。全屏一段一段放（Pitch）也用在朋友的页面上，见 [design/pitch-mode.md](design/pitch-mode.md) 第 8 节。

## 8. Development Roadmap

- Phase 0 — Existing XMind Plugin
- Phase 1 — Core Decoupling
- Phase 2 — Multi-view System
- Phase 3 — OneNote-style Hybrid Canvas
- Phase 4 — Markdown & Obsidian Integration
- Phase 5 — Standalone Webboard
- Phase 6 — Realtime Collaboration
- Optional — Independent Note-taking App

开始顺序：

1. 保留现有 XMind Plugin，不推翻重做。
2. 分离现有的编辑逻辑、布局算法和界面。
3. 定义统一的 Tree Data Model。
4. 实现 Hierarchical Table，验证同一份数据能否自由切换布局。
5. 将不同 View 封装成可以自由摆放的 Canvas Component。
6. 再加入 OneNote 式 Markdown 自由笔记。
7. 最后才处理 Webboard 和在线协作。

**目前最重要的不是 Canvas，而是底层数据模型。** 数据模型设计正确，未来增加 Kanban、Outline、Tree Table 等视图，也不需要重写整个软件。

## 9. Constraints

- 不完整复制 XMind、OneNote 或 Obsidian。
- 不重复开发不同平台的核心功能。
- 不过早引入服务器及协作系统。
- 优先考虑性能、手机兼容性及长期维护成本。
- 每个 Phase 必须能够独立测试及使用。

## 10. Day Planner

双层规划：**Quarter 是方向，Hour 是执行，Checkpoint 是检查。**

Categories: Sleep · Personal · Routine · Work · Relax

| 层级 | 功能 |
|---|---|
| Quarter（3h） | 设置大方向 |
| Hour（1h） | 安排具体活动 |
| Checkpoint（每 3h） | 像 sprint 结束：检查该 Quarter 的 deliverable |

Decisions:

- **Hour 是唯一储存的记录**：`date`、`hour (0–23)`、`category`、`label`、`status (planned/done/skipped)`。空格子 = 没有记录（保留弹性）。
- **Quarter 按时钟对齐**：00/03/06/09/12/15/18/21。只储存 `date`、`start_hour`、`direction`；包含的 hours 由计算得出。
- **Checkpoint** 在每个 Quarter 结束：`note`、`energy`、deliverable 检查。**不会自动修改任何 hour。**
- 活动可以跨越 Quarter 边界（例如 11:00–13:00）。
- 交互：点击格子编辑一小时；拖选多个格子安排连续活动；点击 Checkpoint 查看该 Quarter。
- **Views**：Circle（24h 圆环）与 Grid，同一份数据，可切换或同时显示。
- Future：Calendar view；可能同步 Google Calendar（作为外加功能，不改变数据模型）。

## 11. Open Questions

- Markdown 与 JSON 的具体数据边界。
- XMind 格式兼容范围。
- 同步机制。
- **Day Planner 的位置**：它以时间为轴，不是树，因此不适合 Tree Data Model。建议作为独立模块：共用 Core 的 Undo 与储存、Platform Adapter，但有自己的数据模型；也可以作为 Component 放进 Canvas。
