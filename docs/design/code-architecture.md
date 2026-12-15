# 代码架构：现状、目标和重构路线

> Links to `wander-yd/forma` and PR numbers up to #166 point to an earlier private repository and do not open for others. They are history.

**状态（2026-12-14）：已决定：小步重构（Andrew，2026-12-14）。** 按第 7 节的顺序，由协调者逐步开线程，每步一个 PR。 只读分析，没有改代码。`main` @ f6312b5（R1 之后）。Opus 5.5。

**进度：** R7a 已完成（[#130](https://github.com/wander-yd/forma/pull/130)：`space/viewport.ts` 是唯一写 `tx/ty/scale` 的地方，`reveal` 带原因；固定看板左上角的屏幕位移搬到 `space/pins.ts`），R7b 已完成（链接打开、跳转、闪一下、返回搬到 `space/links.ts`，`linkjump.ts` 一起搬到 `space/`），R7c 已完成（标题输入框、桌面笔记编辑器、手机文本框、双击新建但还没输入的笔记搬到 `space/editing.ts`；编辑只在这里开始和结束，它不移动画面、没有自己的定时器，只向视口提出带原因的 `reveal`），R7d 已完成（指针、滚轮、双指、长按、框选搬到 `space/gestures.ts`，拖 Node 的预览和落点搬到 `space/nodedrag.ts`，拖边框改宽度搬到 `space/widthdrag.ts`；手势只通过视口移动画面，自己不改文档的树），R7e 已完成（画 Node、线、笔记、角标、折叠按钮搬到 `space/render.ts`，量标题和正在输入的笔记搬到 `space/measure.ts`；画图只读文档，只通过视口做第一次适应），R8 已完成（`space/objects/`：笔记框、原位看板、Sprint 框都是按字段登记的空间对象，画图、手势、拖 Node 只问登记表，不再按种类分支；K1–K3 已留好；原位看板的 DOM 搬到 `board/inplace.ts`），R6 已完成（[#149](https://github.com/wander-yd/forma/pull/149)），F3 已完成（审查后补边界：`boundaries.test.ts` 里的 `CALC` 名单管纯计算文件，不准碰页面、不准在运行时用 Obsidian、只准互相引用，`board/` 里的不认识 Sprint；两边共用的字段搬到 `src/sprintboxkey.ts`，解开 `board/` 和 `sprint/` 的互相依赖；笔记框的抓手和手柄几何搬到 `space/objects/notegeometry.ts`，输入框光标位置搬到 `space/caret.ts`，`space/` 不再引用 `mapview/`，两个例外去掉）。每一步做到哪里看 [progress.md](../progress.md)。

> 上游：[总体架构](../architecture.md)（产品方向）、[产品决策](../decisions.md)、[代码审查 2026-12-14](https://claude.ai/artifact/NCNaR33Z8LGAnMGBvP6Hnu)（发现 A1–D8，计划 R1–R7、V1）、[ViewHost](view-host.md)、[视口漂移](viewport-drift.md)、[Sprint 模块](sprint-module.md)。路径都相对 `obsidian-plugin/`。

## 结论（先看这里）

1. **数据模型不用重写。** `.forma` 的树（`RawTopic` 加 `formaTask`、`formaNote`、`formaKanban`、`formaKeep`、`formaSprints` 字段）封装得不错：`formaTask` 只在 4 个文件里读写，`formaKeep` 和 `formaSprints` 各只在 1 个文件里。纯函数模块（编辑、粘贴、布局、笔记解析、看板计算、Sprint 计算）都有旁边的测试。[总体架构](../architecture.md) §8 说“最重要的是底层数据模型”，这一层现在是健康的。
2. **问题集中在“画面”这一层的 3 个地方**：`view.ts`（2,497 行，一个类管 9 件事）、同一件事写了好几份（卡片 3 份、拖拽改大小 4 份、`[[…]]` 正则 4 个）、视口（画面位置）有 8 个函数直接改。今天的 bug（A1、A3、B1）和之前的漂移都出在这里。
3. **目标架构确实是一次“大规模模块化”**：`view.ts` 拆成 6 块，加一个“Forma space 里的对象”接口，让笔记框、原位看板、Sprint 框用同一套方式放进画面。
4. **但建议小步做，不建议一口气重写。** 一共约 13 个小 PR，每个只搬代码不改行为，靠现有 116 个 smoke 部分兜底，任何一步都可以停。一口气重写会让功能停好几天，而且最容易把漂移类 bug 带回来。
5. **R3 到 R7 方向对，但不够**：缺“视口只由一处控制”、“空间对象接口”、“删掉已关闭的标签页代码”、“模块边界测试”，而且 R7（拆 `view.ts`）需要拆成 5 个有顺序的小步。测试自动发现（在 R6 里）应提前做。
6. **现在就要注意一件事**：正在做的 Sprint 模块 M1 会画卡片、会有右下角改大小。如果照 `sprint/view.ts` 再写一份，就成了第 4 套卡片和第 5 套改大小。建议 M1 尽量复用原位看板的卡片和改大小代码，或者 M1 合并后马上做 R4、R5。

## 1. 现状

### 1.1 大小

源码 132 个文件、约 2.2 万行（不含测试）；单元测试 75 个文件、约 9,900 行；smoke 约 7,500 行。

| 部分 | 文件 | 行数 | 做什么 |
|---|---:|---:|---|
| `note/` | 24 | 4,993 | 笔记文本：Markdown 读写、粘贴 HTML、转导图、`formaKeep`、链接索引、编辑器外壳 |
| `planner/` | 20 | 3,377 | Daywheel，自成一体（只用 `core/` 和一个 Obsidian 外壳） |
| `src/*.ts`（平铺） | 26 | 3,048 | 编辑、粘贴、选中、布局、拖放、`viewhost.ts`、菜单 |
| `mapview/` | 14 | 2,642 | 导图的工具栏、剪贴板、笔记框绘制、**原位看板 `localboards.ts`（918 行）** |
| `view.ts` | 1 | 2,497 | Obsidian 视图 + 几乎所有画面逻辑 |
| `note/pm/` | 9 | 1,586 | ProseMirror 编辑器：命令、表格、图片、改大小 |
| `board/` | 8 | 1,355 | 任务和看板计算；整文件 Board 标签页 `view.ts`（404 行） |
| `sprint/` | 6 | 960 | Sprint 数据和结束逻辑；Sprint 标签页 `view.ts`（384 行） |
| `obsidian/` | 11 | 813 | Obsidian 接口：文件、图片、链接、弹窗 |
| `attach/` | 7 | 346 | 附件 |
| `core/` | 3 | 113 | 事件总线、存储、撤销 |

### 1.2 依赖图（按文件夹）

实线是 import。粗框是热点。

```mermaid
flowchart TD
  main["main.ts"] --> view
  main --> planner["planner/ (Daywheel)"]
  main --> obs["obsidian/"]
  view["view.ts<br/>2,497 行 · import 59 个文件"]:::hot
  view --> mapview["mapview/<br/>(localboards 918 行)"]:::hot
  view --> host["viewhost.ts<br/>文档 · 选中 · 撤销 · 命令"]
  view --> sprintv["sprint/view.ts<br/>Sprint 标签页（已关）"]:::off
  view --> obs
  view --> note
  mapview --> host
  mapview --> note
  mapview --> boardm
  boardv --> host
  sprintv --> host
  sprintv --> boardv
  host --> model
  note["note/ + note/pm/<br/>笔记文本 · 编辑器"]:::hot --> model
  note --> attach["attach/"]
  boardm["board/model · projection · display<br/>任务计算"] --> model
  sprintm["sprint/model · cards · end"] --> boardm
  model["xmind.ts · edit · paste · layout · selection<br/>数据和纯函数"] --> core["core/"]
  planner --> core
  classDef hot fill:#fde2dd,stroke:#e05a47,stroke-width:2px
  classDef off fill:#eee,stroke:#999,stroke-dasharray:4
```

好的地方，要保留：

- **底层没有反向依赖。** `xmind.ts`、`core/`、`edit.ts`、`layout.ts` 不依赖任何画面代码。
- **ViewHost 已经把“文档状态”和“导图画面”分开**（Kanban PR 2）：文档、选中、改动、保存、撤销、命令都在 `viewhost.ts`，没有 SVG 和视口。
- **已有一条边界测试**：`mapview/mapview.test.ts` 检查 `mapview/` 里的模块不互相 import、部分模块不 import Obsidian。
- **Daywheel 是独立模块**，和导图只共用 `core/`。

### 1.3 热点

| # | 问题 | 证据 | 后果 |
|---|---|---|---|
| H1 | **`view.ts` 一个类管 9 件事**：Obsidian 生命周期、SVG 绘制、手势、拖动/框选/改宽、视口、编辑会话、链接跳转、Board/Sprint 模式切换、菜单 | 2,497 行，约 70 个字段，import 59 个文件；最长的方法 `render` 196 行、`startEditing` 192 行、`onOpen` 191 行、`onUp` 150 行 | 过去 3 天 18 个提交改过它；每个功能线程都要动它，并行时冲突 |
| H2 | **视口没有唯一主人** | `tx/ty/scale` 在 8 个函数里被直接改（`reveal`、`fit`、`onMove`、`edgeScrollFrame`、`onWheel`、`zoomAt`、`goTo`、`goBack`），`revealSoon` 有 13 处调用；原位看板另有 `pinCorner` 和 `mapShift` | 0.4.2 修过的漂移、今天的 B1（拖表格边框画面跳 633 px）都是这里 |
| H3 | **笔记里的小语法散在各处** | `[[…]]` 有 4 个正则（`note/markdown.ts`、`note/wikilink.ts` 两个、`attach/embed.ts`），对 `\|` 规则不一样；`<!--bg/w/h-->` 标记在 `markdown.ts`、`fill.ts`、`htmltree.ts`；竖线转义在 `markdown.ts` | A1（图片在表格下坏掉）、A3、A5 |
| H4 | **同一件事写了几份** | 卡片绘制 3 份（`board/view.ts`、`localboards.ts` 的 `buildBoard`、`sprint/view.ts` 的 `drawCard`）；拖拽改大小 4 份（`view.ts startResize` 改 Node/笔记宽度、`localboards.ts resizeDrag` 看板右下角、`pm/sizing.ts` 表格、`pm/picture-view.ts` 图片） | 修一个 bug 要改几处；“整文件和原位看板不一致”就是这样来的 |
| H5 | **放进 Forma space 的东西各接各的** | 笔记框在布局的 `Box` 里，由 `view.ts` 画和编辑；原位看板通过 `BranchPanels` 占位、自己处理指针、自己开编辑器；Sprint 框（M1）将是第三种 | 每加一种对象，`view.ts` 的 `render`、`onDown`、`onUp`、`onKey` 都要加分支 |
| H6 | **单元测试入口是手写清单** | `src/xmind.test.ts` 列出 75 个测试文件；过去 3 天 19 个提交改过它，比 `view.ts` 还多 | 并行线程最常冲突的文件；忘了加就不跑（D4） |
| H7 | **已关闭的标签页代码还在（此行为设计当时的现状：Sprint 标签页已由 R9 删除，Board 标签页已于 2026-12-15 删除）** | 当时 `board/view.ts` 404 行 + `sprint/view.ts` 384 行，入口由 `TABS.enabled = false` 关掉；`view.ts` 里还有 `setMode`、`surface`、`away` 等模式切换 | 用户碰不到但还要维护和跑 smoke |

## 2. 目标架构

一句话：**数据和计算层不动；画面层按“谁负责什么”拆开；放进 Forma space 的每种东西实现同一个接口；视口只有一个主人；笔记小语法只有一个模块。**

```mermaid
flowchart TD
  subgraph P["平台层"]
    main2["main.ts"] --- obs2["obsidian/"]
  end
  subgraph S["Forma space（原 view.ts）"]
    shell["view.ts 外壳<br/>Obsidian 生命周期 · 载入保存 · 组装"]
    vp["space/viewport.ts<br/>唯一能移动画面的地方"]
    draw["space/render.ts<br/>画 Node、线、笔记"]
    gest["space/gestures.ts<br/>点、拖、框选、长按、双指"]
    edit2["space/editing.ts<br/>标题框、笔记编辑器、手机文本框"]
    links["space/links.ts<br/>链接跳转和返回"]
    objs["space/objects/<br/>笔记框 · 原位看板 · Sprint 框<br/>（同一个 SpaceObject 接口）"]
  end
  subgraph U["共用界面零件（有 DOM，没有导图坐标）"]
    cardui["cards/<br/>一套卡片绘制"]
    resize["ui/resize-drag.ts<br/>一套拖拽改大小"]
    editor["note/editor + note/pm/"]
    menus["viewmenu · mapview/ 工具栏"]
  end
  host2["viewhost.ts<br/>文档 · 选中 · 改动 · 撤销 · 保存 · 命令"]
  subgraph M["数据和计算（纯函数，无 DOM，无 Obsidian）"]
    syntax["note/syntax/<br/>链接 · 图片 · 单元格标记 · 竖线转义"]
    notem["note/ 读写 · 转换 · keep"]
    task["任务 · 看板 · Sprint 计算"]
    tree["xmind · edit · paste · layout · selection"]
    core2["core/"]
  end
  main2 --> shell
  shell --> vp & draw & gest & edit2 & links & objs
  gest --> objs
  objs --> cardui & resize & editor
  edit2 --> editor
  S --> host2
  U --> host2
  host2 --> M
  notem --> syntax
  editor --> syntax
```

### 2.1 各块的职责和规则

| 块 | 负责 | 规则（用测试检查） |
|---|---|---|
| `view.ts` 外壳 | Obsidian `FileView`：打开、关闭、保存、组装下面各块 | 目标 600 行以内 |
| `space/viewport.ts` | `tx/ty/scale` 的唯一主人：平移、缩放、适应、显示某处（`reveal`）、固定某对象左上角 | **只有这个文件能改 `tx/ty/scale`**。`reveal` 要带原因（导航、光标移动、输入），只有这几种原因能移动画面，其余调用直接忽略，B1 这类问题从结构上消失 |
| `space/render.ts` | 把布局结果画成 SVG：Node、连线、笔记、折叠按钮、标记 | 只读文档和布局，不改文档 |
| `space/gestures.ts` | 指针状态机：点、双击、长按 300 ms/8 px、拖动、框选、双指缩放、边缘滚动 | 只发出“意图”（选中、拖到、框选），不直接改文档 |
| `space/editing.ts` | 编辑会话：标题输入框、桌面笔记编辑器、手机文本框、新笔记的待定状态 | 编辑会话的开始和结束只有这一处 |
| `space/links.ts` | 打开链接、跳到目标、闪一下、返回（并入现有 `mapview/linkjump.ts`） | |
| `space/objects/` | **SpaceObject 接口**：`measure`（占多大）、`draw`、`hit`（点到哪）、`press`（指针）、`edit`、`keys`、`reveal`。笔记框、原位看板、Sprint 框各实现一份 | 加一种新对象不用改 `render`、`gestures`、`editing`。现在的 `BranchPanels` 就是这个接口的雏形 |
| `cards/` | 一套卡片绘制：标题（去掉标记和链接语法，修 A6）、状态点、优先级、Progress、图钉、carried | 原位看板、Sprint 框、整文件 Board（如果保留）都用它 |
| `ui/resize-drag.ts` | 一套拖拽改大小：撤销分组、拖动中不进历史、松手一次提交、Escape 取消、按缩放换算 | 表格、图片、看板右下角、Sprint 框右下角、Node 宽度共用 |
| `note/syntax/` | `[[链接]]`、`![[图片\|尺寸]]`、`<!--bg/w/h-->`、单元格竖线转义的读和写 | **只有这个文件夹能出现 `[[`、`<!--` 的正则** |
| `viewhost.ts` | 不变 | 不 import 画面代码（已有测试） |
| 数据和计算 | 不变。可选：`board/model.ts` 改名 `task/`，因为笔记和 Sprint 都用它，不只是看板 | 不 import DOM、Obsidian、画面代码 |

### 2.2 和产品方向的关系

- [总体架构](../architecture.md) §5 Hybrid Canvas 说“每个结构化组件拥有独立布局，可自由移动”。SpaceObject 接口就是这句话在代码里的样子：导图、笔记框、原位看板、Sprint 框、以后的表格视图或 Gantt，都是 space 里的对象。年、季、月页面放在 Daywheel 标签页里（见 [日期和计划视图](planner-views.md)）。
- §3 说“核心引擎不直接依赖 Obsidian API”。现在基本做到了；目标把它写成测试。
- 手机：手势和编辑会话各在一处，手机和桌面的差别（长按、44 px 触控区、手机文本框）集中，而不是散在 `onDown`、`onUp`、`startEditing` 的分支里。

## 3. 和 R3 到 R7 对比

R1（已合并 #111）、R2（进行中）是修 bug，不影响架构。

| 原计划 | 对应目标 | 够不够 | 补什么 |
|---|---|---|---|
| R3 笔记小语法收进一个模块 | `note/syntax/` | 够 | 加边界测试：`note/syntax/` 以外不准出现 `[[`、`<!--` 正则 |
| R4 三套卡片合成一套 | `cards/` | 方向对，**时间要调** | M1 正在做 Sprint 框。R4 的范围改成“原位看板 + Sprint 框”，M1 合并后马上做；Sprint 标签页的卡片随 R9 删掉，不用合并 |
| R5 表格和图片共用拖拽改大小 | `ui/resize-drag.ts` | 不够 | 范围扩大到 4 处（加看板右下角、Node 宽度），M1 的 Sprint 框右下角也用它 |
| R6 小清理，含测试自动发现 | 测试自动发现 | 顺序不对 | 测试自动发现单独拿出来做成 R0，**尽早做**：它是并行线程最常冲突的文件 |
| R7 拆 `view.ts`，每个 PR 搬一块 | `space/*` | 不够具体 | 拆成 R7a 到 R7e，有固定顺序（见下表）；视口必须第一个搬，因为其他块都要调用它 |
| — | SpaceObject 接口 | 缺 | 新增 R8 |
| — | 删已关闭的标签页 | 缺 | 新增 R9 |
| — | 模块边界测试 | 缺 | 新增 R10 |

## 4. 建议的步骤

每一步：一个 PR，只搬代码不改行为（R3、R4 会顺带修 A3、A5、A6），CI 全绿，`/code-review`，合并卡片，不发版（可见改动由发版线程合批）。任何一步之后都可以停，停下时代码比之前好，不会半拆半不拆。

| 步 | 内容 | 前提 | 改动的主要文件 | 模型 / effort | 用户看得到？ |
|---|---|---|---|---|---|
| R0 ✅ (PR 118) | 单元测试自动发现：构建时自动收集 `src/**/*.test.ts`，删掉手写清单；加检查“发现的文件数 = 磁盘上的文件数” | 无，可以马上做 | `esbuild.config.mjs`、`src/xmind.test.ts` | Sonnet 5.5 medium | 否 |
| R3 | `note/syntax/`：链接、图片、单元格标记、竖线转义的读写合成一处；`splitCells` 认识链接；往返测试；边界测试 | R2 合并 | `note/markdown.ts`、`note/wikilink.ts`、`attach/embed.ts`、`note/fill.ts` | Opus 5.5 high | 基本否（修 A3、A5） |
| R4 | `cards/`：原位看板和 Sprint 框用同一套卡片。**已完成（PR 125，只搬代码，看不出变化）**。标题去掉标记和链接语法（A6）是可见改动，要用 R3 的 `note/syntax/`，改成 R3 之后的小 PR | M1 合并 | `mapview/localboards.ts`、M1 的 Sprint 框、新 `cards/` | Opus 5.5 high | 否（A6 那个小 PR 是） |
| R5 | `ui/resize-drag.ts`：表格、图片、看板右下角、Sprint 框右下角共用；Node 宽度可以最后接 | R2、M1 合并 | `note/pm/sizing.ts`、`note/pm/picture-view.ts`、`localboards.ts` | Sonnet 5.5 high | 否 |
| R7a | **视口**：`space/viewport.ts` 拥有 `tx/ty/scale`，`reveal` 带原因；测试检查别的文件不能写 `tx/ty/scale` | R2 合并 | `view.ts`、`localboards.ts` | Opus 5.5 high | 否 |
| R7b | 链接跳转和返回搬到 `space/links.ts` | R7a | `view.ts`、`mapview/linkjump.ts` | Sonnet 5.5 high | 否 |
| R7c | 编辑会话搬到 `space/editing.ts` | R7a | `view.ts` | Opus 5.5 high | 否 |
| R7d | 手势状态机搬到 `space/gestures.ts` | R7c | `view.ts` | Opus 5.5 high | 否 |
| R7e | SVG 绘制搬到 `space/render.ts`，`view.ts` 只剩外壳 | R7d | `view.ts` | Sonnet 5.5 high | 否 |
| R8 ✅ | SpaceObject 接口：`localboards.ts` 拆成“看板控制”和“看板 DOM”；笔记框、原位看板、Sprint 框都注册成对象，`render/gestures/editing` 不再按种类分支。为以后的计划视图多留 3 个接口：按字段登记种类、原地和浮动两种摆法、接收拖进来的 Node（见 [日期和计划视图](planner-views.md) 第 2 节） | R7e、R4 | `space/objects/*`、`localboards.ts` | Opus 5.5 high | 否 |
| R9 | 删 Sprint 标签页代码（`sprint/view.ts` 和模式切换）。[Sprint 模块](sprint-module.md) 已经决定“去掉”。整文件 Board 见下面第 6 节 | M1 做到同等功能 | `sprint/view.ts`、`view.ts`、`tabs.ts`、`smoke/sprint.mjs` | Sonnet 5.5 medium | 否 |
| R10 | 模块边界测试：数据和计算层不准 import DOM、Obsidian、画面代码；运行时 import `obsidian` 的文件列成白名单（现在约 20 个），新文件默认不准，白名单只减不增 | R7e | `mapview/mapview.test.ts` 扩展 | Sonnet 5.5 medium | 否 |
| R6 | 剩下的小清理：重复的小工具函数、ProseMirror 警告、`ownerDocument`（D5、D8、C5） | 任何时候 | 多处小改 | Sonnet 5.5 medium | 否 |

V1（验证 A7、A8、A9）照原计划，和架构无关。

**顺序和并行**：

1. **现在**：R0（只动测试入口，和 M1、6b、R2 不冲突；它们合并时各自去掉清单里新加的那一行即可）。
2. **R2 合并后**：R3（笔记文件）和 R7a（`view.ts` 视口）可以并行，文件不重叠。
3. **M1 合并后**：R4，然后 R5，然后 R9。
4. **R7b 到 R7e 期间，`view.ts` 冻结**：同一时间只有一个线程改 `view.ts`。需要改 `view.ts` 的功能线程（例如卡片拖出/拖回，如果要动 `view.ts`）排在 R7 前或 R7 后，不要夹在中间。每步大约半天以内。
5. **最后**：R8、R10。

可选：R7a、R7d、R8 风险最高，合并前可以加一次 Fable 5.2 medium 的只读审查（按需，Andrew 决定）。

**做完的标准**：`view.ts` 600 行以内；除测试外没有超过 800 行的文件；只有 `space/viewport.ts` 写 `tx/ty/scale`（测试检查）；只有 `note/syntax/` 有 `[[`、`<!--` 正则（测试检查）；一套卡片、一套改大小；测试清单自动生成。

## 5. 小步还是大规模

| | 小步（推荐） | 大规模一次重写 |
|---|---|---|
| 最终结构 | 同上面的目标 | 同上面的目标 |
| 功能停多久 | 只有 R7b 到 R7e 期间，改 `view.ts` 的功能要排队；其他功能照常 | 重写期间所有功能停，估计几天 |
| 风险 | 每步小，smoke 每步都验证；出问题只回退一个 PR | 一个巨大 PR，review 看不完；漂移、手势、编辑这类只有真实输入才测得出的问题最容易回来 |
| 能不能停 | 任何一步后都能停 | 做到一半不能停 |
| 并行线程 | 冲突小 | 和所有正在做的线程冲突 |
| 适合的情况 | 数据层健康、问题集中在少数文件（现在就是） | 数据模型要换、或者要换框架（现在都不是） |

**已决定：小步（Andrew，2026-12-14）。** 真正需要“大改”的只有画面层，而画面层的行为全靠 116 个 smoke 部分和真实设备测试锁住；一次重写等于让这些保护同时失效。小步做完，结构和大规模重写一样，只是走 13 步而不是 1 步。

## 6. 需要 Andrew 决定的事（不是现在）

- **整文件 Board 标签页留不留？** 入口已关。留：它也改用 `cards/`，多一份维护和 smoke。删：少 400 行和一组 smoke，功能由原位看板代替。这影响你怎么用 Forma，所以由你决定；R4 和 R9 不受影响，可以先做。

## 7. 最终 PR 顺序（已决定小步）

每步一个线程、一个 PR：只搬代码不改行为，CI 全绿，`/code-review`，合并卡片，不动版本号（可见改动由发版线程合批）。“前提”没满足之前不开始。

| 顺序 | 步 | 内容 | 前提 | 模型 / effort |
|---:|---|---|---|---|
| 1 | R0 | 单元测试自动发现，删手写清单 | 无 | Sonnet 5.5 medium |
| 2 | R3 | `note/syntax/`：链接、图片、单元格标记、竖线转义（修 A3、A5） | R2 合并 | Opus 5.5 high |
| 3 | R7a | `space/viewport.ts`：唯一能移动画面的地方，`reveal` 带原因 | R2 合并（可和 R3 并行） | Opus 5.5 high |
| 4 | R4 | `cards/`：原位看板和 Sprint 框共用一套卡片（已完成，PR 125）；标题去掉标记（A6）在 R3 之后单独做 | M1 合并 | Opus 5.5 high |
| 5 | R5 | `ui/resize-drag.ts`：表格、图片、看板和 Sprint 框右下角共用 | R2、M1 合并 | Sonnet 5.5 high |
| 6 | R9 | 删 Sprint 标签页代码 | M1 做到同等功能 | Sonnet 5.5 medium |
| 7 | R7b | 链接跳转搬到 `space/links.ts` | R7a | Sonnet 5.5 high |
| 8 | R7c | 编辑会话搬到 `space/editing.ts` | R7a | Opus 5.5 high |
| 9 | R7d | 手势搬到 `space/gestures.ts` | R7c | Opus 5.5 high |
| 10 | R7e | 绘制搬到 `space/render.ts`，`view.ts` 只剩外壳 | R7d | Sonnet 5.5 high |
| 11 | R8 | SpaceObject 接口：笔记框、原位看板、Sprint 框；留计划视图的 3 个接口 K1–K3（[日期和计划视图](planner-views.md)） | R7e、R4 | Opus 5.5 high |
| 12 | R10 | 模块边界测试 | R7e | Sonnet 5.5 medium |
| 13 | R6 | 剩下的小清理（C5、D5、D8）；可选：4 份日期计算合成一份 | 任何时候 | Sonnet 5.5 medium |

R7b 到 R7e 期间 `view.ts` 冻结：同一时间只有一个线程改它。R1（已合并）、R2（进行中）、V1 照原计划。

## 附：怎么得到这些数字

用临时脚本统计 `src/` 的行数和 import（不提交），`git log --since="3 days ago" --name-only` 统计改动次数，`grep` 统计 `tx/ty/scale` 写入和 `[[`、`<!--` 正则。数字是 f6312b5 当时的。
