# 日期和以后的计划视图：重构时只留最少的位置

**状态（2026-12-14）：已决定（只定数据和接口，不做功能）。** Andrew 选了：一个 Node 只有一个日期段，周计划以后做成 Sprint 框的“按天”排列。其余的（Gantt 放在哪、年/季/月的细节）等真要做时再问，避免想太多变成 waterfall。只读设计，没有改代码。`main` @ 5c102de。Opus 5.5。

> **2026-12-23：** 下一步的设计在 [planner-levels.md](planner-levels.md)（时间层级、Daywheel 框、Gantt）。`formaDate` 的两个日期不变，多一种写法“某一层里随便什么时候”。读写它的代码在 `obsidian-plugin/src/when.ts`（A1）；日期计算的 4 份已合成 `src/core/days.ts`。
>
> 以仓库里这份文件为准。起因：Andrew 问“重构时也要考虑 gantt、year、month、quarter、week planner 吗”。上游：[代码架构](code-architecture.md)（R8 SpaceObject）、[Sprint 模块](sprint-module.md)、[年视图](year-view.md)、[总体架构](../architecture.md) §11。路径相对 `obsidian-plugin/`。

## 结论

1. **现在没有东西要迁移。** 没有一个 Node 带日期（`formaTask.done` 只记做完那天，`formaTask.week` 已废弃）。Sprint 的起止日在 Sprint 自己身上（`formaSprints`），Daywheel 的小时格是自由文字。
2. **日期只存一处：Node 上一个日期段**，以后所有计划视图都读它（见第 1 节）。
3. **重构只需要 R8 多留 3 个小接口**（见第 2 节），其余等做功能时再加。
4. 计划功能本身是新工作，重构做完以后，每个先发计划等 go。

## 1. Node 上的日期（Andrew 已选：一个日期段）

用起来：

- 一个 Node 可以有一个日期段：开始日到结束日。结束日就是截止日。只有一天的事只填一天。
- 任何 Node 都可以有（卡片、分支、Note Box）。
- 父 Node 没填日期时，显示子 Node 的总跨度；填了就用自己的。和状态的 Auto / 手动一样。
- 第一版只有日期，几点做什么还在 Daywheel 里排。

存法（内部细节，线程自己定的）：

- topic 上一个新字段 `formaDate: { start: "YYYY-MM-DD", end?: "YYYY-MM-DD" }`，和 `formaTask` 并列。`end` 没有 = 同一天；`end` 早于 `start` 读成同一天（手改坏的文件不能弄坏导图）。只在有值时写，`forma.json` 仍是 version 1。
- 以后要带时间就写 `"YYYY-MM-DDTHH:mm"`（本地时间），不用迁移；现在读到只取日期。
- 不放进 `formaTask`：Note Box、Reference 也可能有日期，而且计划视图读日期不该依赖看板代码。
- 父 Node 的总跨度每次算，不存。Sprint 日期不抄到 Node 上。以后 Daywheel 小时格要指向 Node 时只存 Node id，不存日期。
- 参考（REA，只看了公开文档）：XMind 的任务也是开始日 + 结束日（可带时间）（[Task info](https://xmind-help.github.io/en/taskinfo.html)、[Gantt](https://xmind.com/user-guide/gantt-chart)），以后导入能一一对上。

这个字段等第一个日期功能 PR 才写代码，重构不碰它。

## 2. R8 要多留的 3 个接口

以后的计划视图有两种：**Forma space 里的对象**（周计划 = Sprint 框按天排列；Gantt 以后再定）和 **Daywheel 标签页里的页面**（年、季、月，已决定的年视图）。后一种不进导图视图，重构不用管。前一种走 R8 的 SpaceObject 接口，R8 只要多留下面 3 个，不写任何计划代码：

| # | 接口 | 为什么 |
|---|---|---|
| K1 | **按字段登记对象种类**：一个 topic 字段（`formaKanban.open`、`formaSprintBox`）对应一种对象，新种类只加一个登记，`render`、`gestures`、`editing` 不按种类写分支 | 以后加 Gantt 之类不用改 `view.ts` |
| K2 | **原地和浮动两种摆法都留在接口里**：原地替换一个 Node 的子树（原位看板），浮动左上角固定（Sprint 框） | 两种现在都有，以后的计划对象可能是任一种；不要只做成一种 |
| K3 | **接收拖进来的 Node**：对象说“这个点能接什么”，松手时对象决定改什么，一次 ViewHost `change` | 卡片拖出/拖回本来就要；以后拖到某一天 = 设日期也用它 |

**已做（R8）：** 三个接口都在 `obsidian-plugin/src/space/objects/object.ts`：K1 `field`（每种一个字段，登记表 `registry.ts` 不允许重复），K2 `placement`（`in-place` / `floating`），K3 `dropAt` / `endDrop` / `dropIn`（原位看板的拖入已经用它）。新种类实现这个接口、在 `view.ts` 的 `SpaceObjects` 里登记一行即可。

其他以后才用得到的（在对象里滚动不动导图、过了午夜重画、手机列表画法）等做到那个功能时再加，现在不留。

## 3. 开放问题（以后再定，现在不问）

- Gantt 放在哪：原地把一个分支变成 Gantt（像原位看板），还是单独一个框。
- 周计划（Sprint 框按天）的细节：跨几天的卡片怎么显示，没有 Sprint 时怎么办。
- 年 / 季 / 月页面里怎么显示有日期的 Node。用词注意：Daywheel 的 “Quarter” 是 3 小时，年里的季度界面写 Q1–Q4。
- 日期计算现在有 4 份（`board/model today`、`sprint/model`、`sprint/end`、`planner/store`），合成一份可以放进 R6 小清理。
