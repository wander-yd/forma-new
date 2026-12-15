# Sprint 视图

**状态（2026-12-14）：已决定。** Andrew 逐题回答了 10 个问题（下表）。S1（数据和图钉，#95）和 S2（Sprint 标签页，#102）已合并，S3（结束 Sprint）在做；每个 PR 开工前另发计划，等 go。

> 以仓库里这份文件为准。调研见 [sprint-findings.md](../sprint-findings.md)。上游：12-09 设计稿「Forma: braindump to mind map to kanban to sprint」（[Claude Doc](https://claude.ai/artifact/CeuFasHJiJMjf68sZHmZMN)，只读副本）、[全文件 Board](kanban.md)、[原位看板](kanban-per-object.md)、[产品决策](../decisions.md)、[词表](../glossary.md)。图在 [sprint-view/](sprint-view/)，源文件在 `sprint-view/source/`。

## 已确认的决定（2026-12-14，Andrew 在卡片上逐题选择）

| # | 问题 | 结论 |
|---|---|---|
| 1 | 卡片靠什么进 Sprint | **图钉承诺。** P1 不是门槛，只用来排序和筛选候选。P3 的快活儿可以承诺，暂时开始不了的 P1 可以不承诺。 |
| 2 | 图钉贴在哪个层级 | **谁点了图钉谁算，任何层级都可以。** 层级会一直变：一个 Node 被钉后又长出子任务，图钉还在它身上，它在 Sprint 里显示成一张带 Progress 的卡片。 |
| 3 | Sprint 是什么 | **独立模块。** 随时新建一个，自己选起止日期（默认周一到周日），用图钉加卡片；Todoist 式的筛选只用来找候选，也可以把筛出来的一次全部加入。 |
| 4 | 没做完的卡片 | **结束时逐张选，默认“下一个 Sprint”**，可改成回 Backlog 或留在旧 Sprint，再点 End Sprint（见 end-sprint 图）。不自动滚动。 |
| 5 | 收哪些文件 | **第一版只收主图**（设置里的 Master map），以后再加跨文件。设计上留路：Sprint 的 id 全局唯一，以后别的文件里的 Node 也能指向同一个 Sprint。 |
| 6 | 同时几个 | **同一时间只有一个进行中的 Sprint。** Add to Sprint 总是加进当前这个；下一个可以先建好、先钉卡片，等当前的结束才开始。 |
| 7 | 目标 | **要，一行，可以留空。** 新建时填，显示在 Sprint 顶部，结束时一起看。 |
| 8 | WIP 上限 | **不做。** 词表照旧（WIP Limit 不进界面），12-10 看板设计里的“可选 WIP 上限”作废。以后需要再提。 |
| 9 | 手机 | **桌面先做（S1–S3），手机紧跟（S4）**：竖屏列出当前 Sprint 的卡片，点一下打勾。规划和结束 Sprint 只在桌面。 |
| 10 | Daywheel 联动 | **Sprint（S1–S4）做完后再单独做。** 之后另开一个 PR：小时格或 15 分钟格可以从当前 Sprint 的卡片里选，打勾时问要不要标完成（12-09 的“只拉取，不自动改”规则不变）。 |

这改动了 12-09 设计稿里“Sprint = 固定自然周、周标签 W50”的做法：现在一个 Sprint 是有名字和起止日期的对象，图钉记的是“在哪个 Sprint”，不是“哪一周”。“一周从周一开始”（12-09）仍然是新 Sprint 的默认日期。

## 怎么用（一遍走完）

### 1. 新建 Sprint，给 Node 钉图钉

![新建 Sprint 和右键菜单里的图钉](sprint-view/new-sprint.png)

- 在 Sprint 标签页点 New Sprint：名字（默认按顺序编号）、开始、结束（默认本周一到周日，长度随意）、一句目标（可空）。
- 已有一个进行中的 Sprint 时，New Sprint 建的是“下一个”：可以先钉卡片，当前这个结束时它才开始（决定 6）。
- 在导图、整文件 Board 或原位看板上，右键 Node → Add to Sprint（加进当前的；有“下一个”时菜单多一项 Add to next Sprint）。被钉的 Node 在导图上和卡片上都显示一个小图钉。再点一次是 Remove from Sprint。
- 任何 Node 都可以钉（决定 2），包括 Note Box 和浮动 Node。不能钉的只有中心 Node 和 Reference（及其下面的 Node）：它们不是任务。

### 2. Sprint 标签页

![Sprint 标签页：左边找候选，右边是本 Sprint](sprint-view/sprint-board.png)

- 右边是这个 Sprint：顶部是名字、日期、“完成几张 / 共几张”和目标；下面三列 Backlog / WIP / Done，和总看板同一个状态，拖卡片就是改状态（同一份数据，同一个撤销）。
- 卡片显示所属路径（Health › Gym plan）和领域颜色条，不分泳道；一张有子任务的卡片显示 Progress（1/2）。
- 左边是“加卡片”：筛选条 P1 / P2 / P3、领域、未完成。点 + 加一张，或 Add all 一次全加。默认按 P1 优先排序。
- 一个 Node 和它下面的子 Node 都被钉时，只显示外层那一张，子 Node 在卡片里带图钉，不重复计数。

### 3. 结束 Sprint

![结束 Sprint：没做完的逐张选去处](sprint-view/end-sprint.png)

- 不会自动结束（决定 4 的卡片和图已说明）。到期后 Sprint 标签页顶部提示“已到期”，你按 End Sprint 才结束（调研：Notion、Plane、ClickUp 都在结束时问一次）。不会自动建下一个；结束窗口里勾选“开始 Sprint 4”就用同样长度接着开。
- 做完的留在这个 Sprint 的记录里，以后能看到“Sprint 3 交付了什么”。
- 没做完的每张选一个去处：下一个 Sprint、回 Backlog（取下图钉，卡片本身不动）、或留在旧 Sprint 当记录。默认是“下一个 Sprint”，逐张可改（决定 4）。
- 被带过不止一次的卡片显示“carried 2×”，提醒你把它改小或放弃（调研：Sunsama、Marvin 有类似标记）。
- 可写一句备注；勾选“开始 Sprint 4”就用同样长度接着开下一个。

### 4. 以前的 Sprint

Sprint 标签页顶部可以切换到以前的 Sprint，只读：做完了什么、带走了什么、备注。可以复制成文字（像 Daywheel 的 Copy）。

## 和现有功能的关系

- **总看板（整文件 Board）和原位看板**：卡片多一个图钉标记，右键菜单多 Add to Sprint / Remove from Sprint。看板本身的列、泳道、拖动规则不变。
- **Reference、Hide from board**：Reference 不能钉；钉过的 Node 改成 Reference 时取下图钉（一次撤销）。Hide from board 只影响总看板，不影响 Sprint。
- **Done 折叠**（12-10 已定：周一后折叠旧 Done）：还没做。Sprint 的 Done 列只显示这个 Sprint 的卡片，不受影响。
- **Daywheel**：以后从“当前 Sprint 的卡片”里挑到小时格或 15 分钟格（12-09：只拉取，打勾时问一下要不要标完成，从不自动改）。在 Sprint 做完后单独做（决定 10）。
- **词表**：UI 新词只有 Sprint（已在词表）、Add to Sprint、End Sprint、carried。不用 Cycle、Iteration、Commit、Story point、Velocity。

## 架构核对

符合 [architecture.md](../architecture.md) 的 Data-first、Multi-view、Modular：Sprint 不复制卡片，只读写同一棵树上的 `formaTask`，加一张 Sprint 列表；Sprint 标签页是又一个视图，和导图、看板共用 ViewHost 的撤销与保存。Daywheel 仍是独立模块，以后只按 Node id 引用卡片（§10、§11）。唯一的冲突（12-10 看板设计的 WIP 上限 vs 12-11 词表）已由决定 8 解决：不做。

## 存储（实现细节，线程自定，不问 Andrew）

- 文件级：`content.json` 的 sheet 上加可选字段 `formaSprints`：`[{ id, name, start, end, goal?, ended?, note? }]`，日期 `YYYY-MM-DD`。旧版保存时保留未知字段（`xmind.ts` 的 `RawSheet` 有 `[k: string]: unknown`）。
- Node 级：`formaTask.sprint = id`（当前所在的 Sprint，一个值，调研共同点 1）；`formaTask.carried = n`（被带到下一个 Sprint 的次数）；做完的卡片留着 `sprint`，所以结束后的记录不需要另存一份清单。回 Backlog = 删 `sprint`。
- `formaTask.week`（12-10 为 Sprint 预留，从没写过）不再使用，旧值原样保留，不读。
- 每次加钉、取钉、新建、结束 Sprint 是一次 `ViewHost.change`：一次撤销，立即保存。
- 范围是“主图”这一个文件（设置里已有 Master map，供手机速记用；决定 5）。Sprint 列表存在主图里，id 用不会重复的随机串，以后跨文件时别的文件只存 id。主图没设时，Sprint 标签页提示先在设置里选一张。

## 建议的 PR 顺序（每个先发计划等 go）

| PR | 交付 | 模型 |
|---|---|---|
| S1 | 数据和图钉：`formaSprints`、`formaTask.sprint`，New Sprint，导图和两种看板的 Add to / Remove from Sprint，图钉标记。没有 Sprint 标签页。 | Sonnet 5.5 high |
| S2 | Sprint 标签页：顶部信息、三列、加卡片（筛选条、Add all）、拖动改状态。 | Sonnet 5.5 high |
| S3 | 结束 Sprint：没做完的去处、carried 标记、备注、接着开下一个；以前的 Sprint 只读和复制。 | Sonnet 5.5 high |
| S4 | 手机查看：竖屏列出当前 Sprint 的卡片，按状态分组，点一下打勾（44 px 触控区）。 | Sonnet 5.5 high |
| S5 | Daywheel 联动：时间格从当前 Sprint 里挑卡片，打勾时问要不要标完成。先单独出小设计。 | 待定 |

每个代码 PR：先写失败的测试，CI 全绿，`/code-review` 后再给合并卡片；可见改动发 BRAT 版本。

## S2 实现时定的细节（线程自定，不问 Andrew）

- Sprint 页是主图文件的第三种呈现（Map、Board、Sprint），共用 ViewHost；只在主图（Master map）上、桌面上有。入口：空白处右键 Switch to Sprint，或命令 Switch to Sprint。
- 卡片 = 钉在这个 Sprint 上的最外层 Node；它的列是看板上显示的状态（rolledStatus）。列内先按 P1、P2、P3、无优先级，再按导图顺序。拖到别的列 = 设状态（叶子是自己的状态，有子任务的 Node 是手动状态）。
- 可加的卡片：没有子任务的 Node（任务），加上任何有优先级的 Node。不含便签盒（从右键菜单加）、Reference、已在某个进行中 Sprint 的 Node、已被本 Sprint 里某个 Node 包含的子 Node。筛选：P1/P2/P3 多选（或），领域一个，Not done 默认开。筛选只在这次打开期间有效。
- 同时开着两个 Sprint 时，页顶有两个标签切换；只有一个时有 New Sprint 按钮。
- 不在 S2：End Sprint 和“带过几次”的标记（S3）、以前的 Sprint、手机。

## S3 实现时定的细节（线程自定，不问 Andrew）

- 只有“正在进行”的 Sprint（最早开始的那个）能结束；提前建好的下一个要等轮到它。End Sprint 按钮在 Sprint 页顶部的标题行。
- 结束窗口：做完几张（它们留在这个 Sprint 的记录里）、没做完的每张三选一：Next Sprint（默认）/ Backlog / Keep in Sprint N，可写一句备注；没有“下一个”时多一个勾选“Start Sprint N: 日期”（默认勾上）。
- 去下一个 Sprint = 图钉换成下一个，`carried` 加 1（窗口和卡片上显示 carried 2×）；Backlog = 取下图钉（卡片本身不动，`carried` 保留）；Keep = 不动，仍钉在已结束的 Sprint 上。卡片的子任务如果也钉在旧 Sprint 上，随卡片一起取下（外层卡片管着它们）。做完的卡片不动。
- 没有下一个 Sprint 又没勾“Start”：Next Sprint 按钮灰掉，已选的显示成 Backlog，也不计 carried（没有地方可去）。
- 新 Sprint = 同样长度，从旧的结束日的第二天开始；名字在旧名字的数字上加 1（Sprint 3 → Sprint 4，已被占用则用 Sprint N）；结束得太晚、新的整段都已过去时，从今天开始。
- 已结束的 Sprint：`ended`（日期）、`note`、`moved`（`[{title, to: 'next'|'backlog'}]`，当时的卡片标题，记录“带走了什么”）。它不画图钉、没有看板；做完的和 Keep 的卡片靠仍然钉着的图钉找回。再把一张 Keep 的卡片加进新 Sprint 会替换图钉（也就从旧记录里消失，这是你的明确操作）。
- 以前的 Sprint：标签页顶部的 Past Sprints 下拉，只读，列出做完 / 留下 / 带到下一个 / 回 Backlog / 备注，Copy 复制成纯文本。
- 整个结束是一次 ViewHost.change：一次撤销全部回来。没有命令面板入口，也不在手机上（S4 手机只看）。
