# Sprint 模块：放在 Forma space 里的 Sprint 框

**状态（2026-12-14）：已决定。** Andrew 选了 A（一个 Sprint 一个框）。M1 已合并（PR 114，见文末“M1 实现时定的细节”），M1b 已合并（PR 121），M2 已合并（PR 127），M3 已合并（PR 136），M4 见文末“M4 实现时定的细节”，M5（手机）见文末“M5 实现时定的细节”。其余每步先发计划等 go。

> 以仓库里这份文件为准。起因是 Andrew 的话：“为什么 sprint 又是占着整个屏幕的，我要它好像我现在的模块才对”。上游：[Sprint 视图](sprint-view.md)（10 个决定仍然有效，只改“在哪里显示”）、[原位看板](kanban-per-object.md)、[架构](../architecture.md) §5 Hybrid Canvas、[产品决策](../decisions.md)。示意图：[sprint-module/in-map.png](sprint-module/in-map.png)，源文件在 `sprint-module/source/`。

![Sprint 框在 Forma space 里，旁边是导图和一个已结束的 Sprint](sprint-module/in-map.png)

## 一句话

Sprint 不再是 Map / Board 之外占满屏幕的第三个标签页，而是 **主图里的一个框**：和导图、原位看板、Note Box 并排放在同一个 Forma space 里，可以拖动、改大小，一个 Sprint 一个框。框里的内容和 S2/S3 的 Sprint 页一样（顶部信息、Backlog / WIP / Done 三列、加卡片、End Sprint、以前的记录），只是换了地方。

这正是架构 §5 说的：“每个结构化组件拥有独立布局，可自由移动及切换 View，不影响其他组件的位置。允许多个 View 引用同一份数据。”Sprint 框是又一个引用同一棵树的视图，不复制卡片。

## 不变的

[sprint-view.md](sprint-view.md) 的 10 个决定全部不变：图钉承诺、任何层级都能钉、一次只有一个进行中的 Sprint（可以提前建好下一个）、一行目标、不做 WIP 上限、只收主图、结束时逐张选去处（默认下一个 Sprint）、carried 标记、手机只看和打勾、Daywheel 联动最后单独做。S3 的结束逻辑（`src/sprint/end.ts`）和结束窗口原样复用。

## 怎么用

### 1. 放一个 Sprint 框

- **在空白处右键 → New Sprint here…**：弹出现有的 New Sprint 窗口（名字、起止日期、目标），确定后在你右键的位置出现这个 Sprint 的框。一次撤销。
- **右键 Node → Add to Sprint**，还没有任何 Sprint 时是 New Sprint…：建好后框放在最右边那个 Sprint 框的右侧；一个框都没有时放在导图右侧、和中心 Node 顶端对齐。框在屏幕外时视图移动一次让你看到它（这是你明确的操作，和 Open in map 一样，不算漂移）。
- **空白处右键 → Show Sprint ▸**：列出还没有框的 Sprint（进行中的在前，以前的按时间倒序），选一个就在右键处放它的框。已经有框的 Sprint 不在列表里；命令面板的 **Show Sprint** 把视图移到当前 Sprint 的框，没有框时先放一个。
- 0.4.25 里已经建好的 Sprint 没有框。打开文件时 **不会自动加框**（不悄悄改文件），用 Show Sprint 放出来即可。

### 2. 框里有什么

和 S2/S3 的 Sprint 页一样，只是缩进一个框里：

- **标题栏**：名字、日期、“完成几张 / 共几张”、目标；到期后显示 Past its end date；右边是 **Add cards** 和 **End Sprint**（只有进行中的那个有 End Sprint）。提前建好的下一个 Sprint 显示“Starts 21 Dec”，没有 End Sprint。
- **三列** Backlog / WIP / Done：卡片 = 钉在这个 Sprint 上的最外层 Node，带领域颜色条、P1–P3、Progress、carried 2×。拖到别的列 = 改状态（和看板同一份数据、同一个撤销）。
- **点卡片**选中（Shift 加选），选中的 Node 在导图上也同时高亮（同一个 Node 的两个样子）。**右键卡片**：Status、Priority、Remove from Sprint、Open in map（在导图里选中这个 Node 并移过去）。**双击卡片** = Open in map。框里不直接改卡片文字，去导图或原位看板里改（以后需要再加）。
- **Add cards**：点了在框左边展开一列“可加的卡片”（筛选 P1 / P2 / P3、领域、Not done，每张一个 +，Add all N），框变宽；再点收起，框恢复原宽。展开与否只记在这次打开期间。规则和 S2 完全相同。
- 每个框只加卡片到它自己的 Sprint：在“下一个 Sprint”的框里点 + 就是钉到下一个。右键菜单的 Add to Sprint / Add to next Sprint 照旧可用。

### 3. 移动、改大小、删除

- **移动**：拖框的标题栏（不是卡片），和把一个浮动 Node 或浮动的原位看板拖走一样。框总是浮动的：拖到别的 Node 上不会变成它的子 Node。
- **改大小**：拖右下角，和原位看板同一个规则（宽高存进文件，双击右下角回到自动大小）。
- **删除**：选中框按 Delete，**只删框，Sprint 和图钉都不动**，可以再用 Show Sprint 放回来。一次撤销。框不能复制、剪切或 Duplicate（一个 Sprint 只有一个框）；Ctrl+C 在选中的框上复制这个 Sprint 的文字小结（和 Copy 按钮一样）。

### 4. 结束 Sprint

- 点框上的 End Sprint，弹出现有的结束窗口（S3），逐张选去处、写备注、勾选“Start Sprint N”。整个结束是一次撤销。
- 结束后：**旧框原地折叠成一张记录卡**（名字、日期、ended、“完成 5 / 共 7”、备注、Copy），点 ▸ 展开看做完的、留下的、带到下一个的、回 Backlog 的（S3 存的快照，Node 以后改了也不变）。展开与否存进文件。
- **新的 Sprint**（勾了 Start，或提前建好的那个）有框就留在原处；没有框时紧挨着放在旧框右边，同一高度。
- 以前的 Sprint 不再需要 Past Sprints 下拉：记录卡就在 space 里，删掉的可以用 Show Sprint ▸ 再放回来。

### 5. 全屏 Sprint 标签页

**去掉。**入口（Switch to Sprint，空白右键菜单和命令）已由另一个 PR 先关掉，代码和数据保留；换成上面的 Show Sprint。理由：你要的就是不占全屏；同一件事两个入口要维护两份界面和两套 smoke 测试。全文件 Board 标签页不在这次范围，照旧。

## 已决定：一个 Sprint 一个框（2026-12-14，Andrew 选 A）

**一个框对应一个 Sprint，还是一个框永远显示“当前的 Sprint”？**

- **A（推荐）：一个 Sprint 一个框。**例：Sprint 3 结束时，它的框折叠成记录卡留在原处，旁边出现 Sprint 4 的框；提前建好的 Sprint 4 一开始就有自己的框，你直接往里加卡片。几个月后 space 里会有一排记录卡，不要的可以删框（Sprint 记录还在，随时放回来）。好处：看得见的就是存在的，和原位看板“一个 Node 一块板”一样。
- **B：只有一个“Sprint”框，总是显示当前的。**例：Sprint 3 结束后，同一个框立刻变成 Sprint 4；要看下一个或以前的，用框顶部的切换标签和 Past Sprints 下拉（就是现在 Sprint 页的做法搬进框里）。好处：space 里永远只有一个框。

Andrew 选了 A。下面的 PR 顺序按 A 写。

## 和其他功能的关系

- **框自己的 Node 不是任务**：它不是卡片、不能被钉、没有状态徽章、不进全文件 Board、不进原位看板、不算候选、不算 Progress、Turn into Kanban / Note Box 对它不出现。所有收集任务的地方共用一个判断（和 Reference 一样只写一处）。
- **原位看板**：不变。卡片上的图钉、右键 Add to Sprint 不变。框和看板都是 space 里的“面板”，按同一套布局避让和漂移标准（[viewport-drift.md](viewport-drift.md)）。
- **导图**：被钉的 Node 照旧显示小图钉。框和导图分开布局，加卡片、改状态不会移动导图或别的框。
- **其他 Forma 文件**：只有主图能有 Sprint 框（决定 5）。别的文件右键菜单里没有 New Sprint here / Show Sprint。
- **词表**：新增 UI 词只有 New Sprint here 和 Show Sprint。不用 canvas、board、panel、widget 这些词。

## 手机（S4 怎么变）

原来的 S4 是“竖屏单独一个页面列出当前 Sprint 的卡片”。改成框以后：

- 手机上框照样画在 space 里它的位置，但用 **竖向一列**：标题行（名字、日期、完成几张）、然后按 Backlog / WIP / Done 分组的卡片，每张左边一个勾选框（44 px 触控区），点一下 Done / Backlog 切换（一次撤销）。没有 Add cards、End Sprint、拖动和改大小（规划和结束只在桌面，决定 9）。
- 手机右键菜单（长按 300 ms）里的 **Show Sprint** 把视图移到当前 Sprint 的框并缩放到屏宽。
- 在 M5 之前，手机上框显示成一个普通的浮动 Node（标题就是 Sprint 名字），不会坏。
- 这是第一个在手机上画出来的面板（原位看板在手机上仍画成导图），所以 M5 要用真触控 smoke 测试（CDP touch）。

## 文件格式

- **不变**：`formaSprints`（sheet 上的 Sprint 列表，含 S3 的 ended / note / done / kept / moved）、`formaTask.sprint`、`formaTask.carried`。
- **新增一个可选字段**：框是主图根上的一个浮动 topic，带 `formaSprintBox: { sprint: <id>, width?, height?, open? }`（open = 记录卡展开）。位置用浮动 topic 现有的坐标。topic 的 title 跟着 Sprint 名字写（改名时一起改，一次撤销），所以 XMind 导出、旧版 Forma 和 M5 之前的手机都看到一个叫“Sprint 3”的浮动 Node。
- 旧版（0.4.25 及更早）打开带框的文件：框是一个普通浮动 Node，字段原样保留（`xmind.ts` 保留未知字段）；旧版可能把它当成一个任务显示，这只在 BRAT 更新前有。
- 一个 Sprint 最多一个框：读文件时多出来的框（手改文件或合并造成）只画第一个，其余按普通 Node 画，不删。

## 建议的 PR 顺序（每个先发计划等 go；只合并，不发版，发版由发版线程批量做）

| PR | 交付 | 模型 |
|---|---|---|
| M1 | **框本身**：`formaSprintBox`、New Sprint here、Show Sprint（菜单和命令）、框的标题栏和三列（复用 `src/sprint/view.ts` 的画法，抽成框和标签页都能用的部件）、拖列改状态、选中、右键卡片菜单、Open in map、移动、改大小、Delete 只删框、框的 Node 不算任务。布局层把 `BranchPanels` 从“只有原位看板”扩成两类面板。全屏标签页的入口已由另一个 PR 关掉（2026-12-14，代码和数据保留），M1 不依赖它。 | Opus 5.5 high（动布局面板接口，漂移风险） |
| M1b | **按领域分行**（Andrew 2026-12-14 要，紧跟 M1，不依赖 M2/M3）：框里一个开关，打开后每个主分支一行（领域名在左边一列，和原位看板的 Left column 一样），浮动 Node 的卡片放在最后一行“其他”；关掉是现在的三列。开关存在框的字段里，一次撤销。 | Sonnet 5.5 medium |
| M2 | **Add cards 搬进框**：框左侧展开的候选列（筛选、+、Add all），smoke 改成驱动框。入口已关掉的整页外壳（`SprintView`、`view.ts` 的 mode 'sprint'）在框有了全部功能后顺手删掉，不另开 PR。 | Sonnet 5.5 high |
| M3 | **End Sprint 在框里**：按钮、结束后旧框折叠成记录卡（▸ 展开、Copy、展开状态存文件）、新 Sprint 的框放在旧框右边。 | Sonnet 5.5 high |
| M4 | **在 space 里拖**：把导图上的 Node 拖到框上 = 钉进这个 Sprint（Node 不移动）；把卡片从一个框拖到另一个框 = 换 Sprint。 | Opus 5.5 high（导图拖放容易出回归） |
| M5 | **手机（原 S4）**：框在手机上画成竖向一列，点勾选框打勾，长按菜单 Show Sprint。 | Sonnet 5.5 high |
| S5 | Daywheel 联动，照原计划最后单独设计。 | 待定 |

每个代码 PR：先写失败的测试，CI 全绿，`/code-review` 后再给合并卡片；漂移按 viewport-drift.md 的标准，在 1× 和 1.5×、根在屏内外，比较新增、拖列、移动、改大小、删除及撤销前后的视口。M1–M3 合起来就能替代现在的 Sprint 页；M4、M5 可以按你的优先级往后排。

## 实现时定的细节（线程自定，不问 Andrew）

- 框的 Node 放在根的浮动列表（detached）里；布局把它当作一个量好尺寸的面板，和原位看板共用测量、绘制和 `clearPanelOverlaps`。
- 框里的选中、拖动沿用 `BoardDrag` 和 ViewHost 的选中；每个改动是一次 `ViewHost.change`，立即保存。
- 默认宽度：三列约 720 px，Add cards 展开时加约 260 px 在左边（框的右边缘不动，不推开右边的东西）。
- `src/sprint/view.ts` 的标题、三列、候选、记录画法抽成不依赖“整页”的函数；M2 删整页外壳。样式继续用 `fs-*` 类名。

## M1 实现时定的细节（线程自定，不问 Andrew）

- 框是根的浮动 Node，`formaSprintBox: { sprint, width?, height? }`，`position` 是框的左上角（布局里面板的 anchor 是 0×0），所以卡片变多时框往下长，不会移动。代码：`src/sprint/box.ts`（数据）、`src/sprintboxkey.ts`（“不是任务”的判断）、`src/mapview/sprintboxes.ts`（画框和输入）。
- “不是任务”只写在一处 `isSprintBox`，用在：不能钉（`canPin`）、没有状态和 Reference（`canMarkReference` / `takesStatus`）、没有优先级（`takesPriority`）、不能变看板（`canBeBoard`）、不是候选卡片（`sprint/cards.ts`）。
- 框的右键菜单只有 End Sprint…（进行中的那个）和 Delete。Ctrl+C / X / D / V 跳过框，只对选中的其他 Node 起作用。拖 Node 不会放进框，拖框也不会进分支，只会移动。
- 在框里：按卡片 = 选中它的 Node（Shift/Ctrl 加选同一个框里的卡片），拖到别的列 = 改状态；双击卡片 = Open in map；按标题栏或空白处 = 选中框，拖动 = 移动框；右下角拖动改大小，双击右下角回到自动大小。
- 新建 Sprint（命令或 Node 菜单里的 New Sprint…）的框放在最右边那个框的右边 40 px，没有框时放在导图右边 80 px、和中心 Node 顶端对齐，然后视图移过去。New Sprint here… 和 Show Sprint ▸ 放在右键处，视图不动。
- 只在桌面、主图上画框；手机和别的文件把框的 Node 画成普通浮动 Node（M5 再做手机）。
- 已结束的 Sprint 在 M1 里显示它的记录（做完的、留下的、带走的、回 Backlog 的、备注），折叠成记录卡和 Copy 在 M3。结束后新的 Sprint 先没有框，用 Show Sprint 放出来（M3 自动放）。
- 测试：`src/sprint/box.test.ts`；`smoke/sprint-box.mjs`（真实鼠标：New Sprint here、拖列、菜单、移动、改大小、Delete 和 Show Sprint、从框结束 Sprint，1× 和 1.5× 下地图、框和视图都不动）。

## M2 实现时定的细节（线程自定，不问 Andrew）

- 候选列的画法在 `src/cards/addcards.ts`（纯 DOM，用 `cards/sprintcard.ts` 的卡片，不复制卡片代码），筛选规则在 `sprint/cards.ts`（`candidates`、`toggledPriority`、`usableFilter`），规则和 S2 的 Sprint 页完全一样。已结束的 Sprint 没有 Add cards 按钮。
- 展开与否、每个框的筛选、列表滚动位置只存在 `SprintBoxes` 里（这次打开期间），不写文件，也不是撤销步骤；换文件时清掉。
- 展开时框宽 +274 px（列 260 + 间隔 14），**框的右边缘和顶不动，向左展开**：存的位置仍是收起时的左上角，布局的 anchor 用 `2×274` 让左上角往左移一列。左边如果有导图或别的框，展开时会盖在它们上面（按设计“不推开东西”），再点一次按钮收起。拖框、改大小都照常：右下角拖出来的宽度是“三列自己的宽度”，写文件时扣掉候选列。
- 候选列里的卡片不是框的卡片（`data-cand`，没有选中和拖动），只有 +；列里按下不会选中或拖动框；滚轮在列上能滚动时滚列，不平移地图（Ctrl/捏合照常缩放）。
- 整页 Sprint 页的删除由 R9（PR 124）做，M2 不动它。

## M3 实现时定的细节（线程自定，不问 Andrew）

- 已结束 Sprint 的框是**记录卡**：宽 380 px（`FOLDED_WIDTH`），标题行有 ▸/▾、名字、日期、“N of M done”、Copy，下面一行 Ended 日期。**展开后宽度不变**（记录卡始终 380 px，没有右下角，Sprint 框原来拖出来的宽度不算），只往下长：这样展开不会盖住右边新 Sprint 的框（设计文档原来写展开后同 Sprint 框一样宽，会盖住旁边的框，所以改了）。记录卡没有右下角、没有 Add cards。新框不检查那个位置有没有别的框，被盖住就手动拖开。
- 展开与否是框字段里的 `open`（折叠不写字段），一次撤销，选中不变。
- 结束 Sprint 时（`endSprint` 里，所以和结束同一次撤销）：旧 Sprint 有框、新 Sprint（刚建的或提前建好的）没有框 → 新框放在旧框存的左上角右边 `FOLDED_WIDTH + 40` px、同一高度（`placeNextBox`）。旧 Sprint 没有框就不建；新 Sprint 已有框就留在原处。视图不动。
- 结束后旧框的 Show Sprint 不再出现（两个 Sprint 都有框）。

## M4 实现时定的细节（线程自定，不问 Andrew）

- **拖到框的哪一列，就是哪个状态**：导图上的 Node、原位看板的卡片、别的框的卡片，放到框的某一列上 = 钉进这个框的 Sprint，并且状态变成那一列（和拖进原位看板的格子一样：任务直接改状态，有子任务的 Node 改成手动状态；Note Box 没有状态，只钉）。一次撤销。设计原文只写了“钉进这个 Sprint”，状态跟列走是照原位看板拖入时 Andrew 定的规则。
- **什么都不移动**：Node 留在导图原处，看板卡片留在看板上（看板保持左上角），两个框都保持左上角，视图不动。拖完被拖的 Node 仍然选中。
- 放在框的标题上、已结束 Sprint 的记录卡上：什么都不发生（Node 也不会浮到那里去）。
- 不收：中心 Node、Reference 及其下面、Sprint 框本身、已经在这个 Sprint 某张卡片下面的 Node（那张卡片已经包含它）。拖的几个 Node 里只要有一个不收，整个不收（和原位看板一样）。已经在另一个 Sprint 的 Node 换到这个 Sprint，carried 不变。钉在已结束 Sprint 上的 Node 也可以拖进来（和右键 Add to Sprint 一样），已结束 Sprint 的记录是存下来的快照，不会变。一起拖的 Node 里有上下级时不收（不会出现钉在自己卡片里面的情况）。下面已有这个 Sprint 卡片的 Node 可以拖进来：它的卡片把那些卡片包进去（和右键 Add to Sprint 钉上级 Node 一样，计数会变），它自己按列手动设状态，下面的卡片保留各自的状态。
- 框里选中多张卡片再拖其中一张到别的框：选中的一起过去（和框里拖列一样）。看板卡片一次拖一张（和看板里一样）。
- 按 Rows by area 分行的框：落在哪一行都行，只看列；卡片按它自己的领域显示在对应行。列标题（分行或不分行）也能接住。
- 框里卡片按优先级和导图顺序自动排，所以拖过来时只高亮整列，不画卡片之间的插入线（框里拖列也一样）。
- 代码：规则在 `src/sprint/drop.ts`（`canDropOnSprint`、`dropOnSprint`），`ViewHost.dropOnSprint` 包成一次撤销；Sprint 框作为 space object（R8）实现 `dropAt` / `endDrop` / `dropIn`，导图拖动通过注册表问到它，拖动代码不用为 Sprint 另加分支；看板卡片拖过来用 `SprintBoxes.pinCard`（经 `LocalBoardEffects.sprint`，两个 mapview 模块不互相引用）；标格子用 `board/drag.ts` 的 `markCell` / `clearCells`，看板卡片拖动、导图拖进看板、拖到 Sprint 框三处共用。`BoardDrag` 新增 `takes` / `take`：卡片在“不移动它、只接收它”的地方（Sprint 框）放下时用，拖动预览不显示“离开看板”的虚线框。
- 测试：`src/sprint/drop.test.ts`；`smoke/sprint-box.mjs` 的 drag a Node onto the box（1× 和 1.5×）、drag a card to another box、drag a board card onto the box（真实鼠标，检查格子高亮、数据、撤销、导图和框都不动）。

## M5 实现时定的细节（线程自定，不问 Andrew）

- **手机上的框就是一列清单**：宽 360 px（`PHONE_WIDTH`，手机 100% 缩放时的屏宽；不管桌面拖出来的宽度）。标题行（名字、日期、“完成几张 / 共几张”）、一行目标，然后按 WIP、Backlog、Done 分组：组标题带数量（“WIP · 3”）；Done 默认收成一行“Done · 5 ▸”，点一下展开（▾）。展开与否只记在这次打开期间，不写文件。已结束的 Sprint 照旧是记录卡（▸/▾ 在手机上也能点），没有 Copy。
- **每张卡一行**：高至少 44 px，左边勾选框（44 px 触控区，只有能有状态的 Node 才有；Note Box 和折进笔记的卡没有勾），标题最多两行，右边一个小标签：优先级（P1–P3），没有就“carried 2×”，再没有就它所在的分支名（自己就是分支的卡没有标签）。左边保留领域颜色条。Sprint 卡没有桌面 Display 选项，所以标签规则是固定的，不用“取 Display 里第一个字段”。
- **勾选**：没做完 → Done；已经是 Done → Backlog（做完之前是 WIP 也回 Backlog，之前的状态不保存）。一次撤销，视图不动。设计文档里“Done ↔ 原来的状态”改成了“Done ↔ Backlog”，因为文件里没存原来的状态，为这个加字段不值得。
- **点卡片文字**：有笔记的卡打开笔记页，并在页关掉时把视图带回清单（`sprintReturn`，笔记页会把笔记带进视野）；没有笔记的 Node 只是选中它，什么都不改。这一下由“点到对象自己的内容”处理（`SpaceObject.tapAt`，在按下时问，抬起时执行），地图不再选中框、也不会把连点两下当成编辑框的标题。手指移动超过一点就照常平移地图，所以从卡片上开始滑动也能移图；只有勾选框和折叠按钮是框自己的控件（按住不平移）。
- **手机上不能**：End Sprint、Add cards、Rows by area、拖卡片、拖角改大小、Copy（决定 9：规划和结束只在桌面）。长按一个框仍会像长按别的浮动 Node 一样把它提起来移动（可撤销）；设计没要求禁掉，没有另做。选中框本身时，手机的深色菜单和底部的加同级 / 加子级按钮不出现（框不是 Node 可以编辑或加子的东西）。
- **Show Sprint 在手机上**：点空白处出现的菜单在 Paste 旁多一个 **Sprint**（主图上有进行中的 Sprint 才有）；命令 Show Sprint 也能用。它把视图跳到进行中那个 Sprint 的框，放大到框的宽度正好填满屏宽（左右各留 8 px，顶部留 56 px 给撤销键），不选中任何东西。那个 Sprint 还没有框时先放一个（一次撤销，位置在其他框右边），因为手机上不能 New Sprint here。手机上仍然不能新建 Sprint 或把 Node 加进 Sprint（右键菜单没有这些项）。
- **平板也一样**：`Platform.isMobile` 为真就画清单（和原位看板“手机画成导图”同一个判断）。
- 测试：`src/sprint/phonelist.test.ts`（分组、标题、标签、勾选、`phonePan`）、`src/space/gestures.test.ts`（点对象内容、移动就平移）、`smoke/sprint-box.mjs` 的 `phone sprint box`（真触摸 411 × 917：空白处菜单、Sprint 按钮、框占满屏宽、分组、44 px、勾选和撤销、Done 展开、点文字选中、点笔记卡开页并回到清单、从卡片上滑动平移、选中框时没有菜单）。
