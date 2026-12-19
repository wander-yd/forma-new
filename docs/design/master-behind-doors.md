# 门后面的文件算主图：Sprint、看板、快速记录读写门后面的卡片（LV4）

**状态：已决定 2026-12-19（§6 你选了 A：通知里的 Undo，Ctrl+Z 指过去）。LV4a（接上的读）、LV4b（Sprint 框读穿门）、LV4c（写回那个文件）、LV4d（End Sprint 跨文件、门后面文件里的 Add to Sprint、删门提示）、LV4e（快速记录的 # 清单读穿门）已做；§4.4 门当看板卡 2026-12-19 补做（LV4e 第二部分，见 Deviations）。** 每个 PR 要你说 go 才开始。

> 仓库里的这份是正本。相关：[map-levels.md](map-levels.md)（门 LV2、搬到自己的文件 LV3）、[sprint-module.md](sprint-module.md)（Sprint 框）、[kanban-per-object.md](kanban-per-object.md)（就地看板）、[research/2026-12-19-review.md](../research/2026-12-19-review.md)（跨文件改动和撤销）、[decisions.md](../decisions.md)。

## 1. 你要的（已定）

- 2026-12-18：**从主图经过门能走到的文件，算主图的一部分。** Sprint（Add cards）、主看板、快速记录都能拿到它里面的任务；在卡片上改的东西写回那个文件。
- 2026-12-19：**撤销只管一个文件。** 改两个文件的操作，要么是跟着算出来的，要么是有明确反向操作的文件操作，不做成撤销步骤；Ctrl+Z 不跟进另一个文件。

例子：主图 `Master.forma` 里 Academic 分支下有一扇门 `RA ↘2`，门后面是 `RA.forma`（Dr J、Dr Y）。今天 Dr J 钉在本周 Sprint 上，Sprint 框却看不到它（LV3 搬出去时会提示这一句）。LV4 之后它照常是 Sprint 框里的一张卡。

## 2. 今天的代码（读 `main` 90fd37f，2026-12-19）

| 地方 | 今天怎么做 | LV4 要改什么 |
|---|---|---|
| 哪个是主图 | 一个设置（Settings ▸ Quick capture 的 master map，`prefs.captureMap`）；`sprint/master.ts` 的 `isMasterMap(path)` 只认这一个路径 | 加一个"这个文件是不是经过门能走到"的判断 |
| Sprint 框画什么 | `sprint/cards.ts` 全部是只计算的函数，参数是**一张** `RawSheet`（`pinnedCards`、`sprintColumns`、`candidates`、`sprintTally`、`sprintBoxRows`…）；`sprint/reads.ts` 从这张 sheet 算出"框读到的东西"，不变就不重画（I5） | 给它一张**把门后面的文件接进来的 sheet**（§4），这些函数本身不用改 |
| Sprint 框改东西 | `mapview/sprintboxes.ts` 里所有改动都走 `host.change`（主图的一步撤销）：打勾、换列、加子任务、拖动、钉上 / 取下、End Sprint | 按"这个 Node 住在哪个文件"送到那个文件（§5） |
| 钉子 | `formaTask.sprint` 写在 Node 自己身上；Sprint 列表（`SPRINTS_KEY`）写在主图的 sheet 上。LV3 搬出去的卡片钉子还在 | 不变：钉子跟着 Node 住在 RA，Sprint 列表留在主图 |
| 菜单 Add to Sprint | 只在主图出现（`mapview/menus.ts:150`） | 门后面的文件也出现 |
| 快速记录 | `capture.ts`：`#` 从主图的分支清单里挑（`branchList`），没挑就进 Inbox；主图没开着时经过 `MapStores` 打开那个文件、`store.edit`、等存好（`captureToFile`），通知里有 Undo | 分支清单加上门后面的文件；挑中了就写进那个文件（同一条 `captureToFile` 路） |
| 主看板 | 12-09 定的"主看板"原来是整文件的 Board 标签页，12-15 删了。现在的看板都是主图里的就地看板（一个 Node 变成看板） | 见 §4.4：门如果是看板上的一张卡，它的子任务从门后面的文件读 |
| 读别的文件 | `note/linkindex.ts` 的 `FormaIndex`（按修改时间和大小缓存，门的预览、往上的路都用它）；写别的文件只经过 `store/`（X2：`DoorFiles`、`MapStore.edit`，边界测试守着） | 读：同样经过一份缓存；写：只经过那个文件自己的 `MapStore` |

## 3. 别的 App 怎么做（REA，2026-12-19，只写读到的）

问题是：**一个视图（Sprint、看板、查询）里显示好几个文件的任务，在视图里改了要写回原文件。** 这在笔记和任务工具里很常见。

| 工具 | 怎么显示、怎么写回 | 撤销、出错 | 来源 |
|---|---|---|---|
| **Obsidian Tasks 插件** | 查询结果里显示各个笔记的任务；点结果里的勾，和在阅读模式里点一样，去改原文件 | 写回时要**按文字找原来那一行**；找不到就隔一会儿再试，试 10 次以后放弃并提示"Could not find the correct task line to update"，建议关掉再打开文件、把一模一样的两行改得不一样。查询里点了勾**不能撤销**：用户 2022-08 报告（issue #1016），维护者回答 Obsidian 缺这个功能，要把改动放进编辑器的事务才行 | 读了[贡献者文档：状态怎么改](https://publish.obsidian.md/tasks-contributing/Code/How+does+Tasks+handle+status+changes)、[源码 `src/Obsidian/File.ts`](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/main/src/Obsidian/File.ts)（重试和提示的原文）、[issue #1016](https://github.com/obsidian-tasks-group/obsidian-tasks/issues/1016)、[论坛：阅读模式点勾不能撤销](https://forum.obsidian.md/t/cant-undo-mark-task-as-completed-in-reading-view/41776)（回答"There is no undo in reading mode"） |
| **Dataview** | `TASK` 查询："if you check a task through a dataview query, it'll get checked in its original file, too" | 用户报告：改过任务的显示文字以后，点勾不再写回（2021-08）；仪表板上打的勾过 20 秒自己又没了（2025-03，最后切换编辑模式才好）。都没有官方解释 | 读了[官方说明 Query Types](https://blacksmithgu.github.io/obsidian-dataview/queries/query-types)、[论坛 2021](https://forum.obsidian.md/t/dataviewjs-and-tasklist-checking-item-does-not-update-source-when-text-modified/22513)、[论坛 2025](https://forum.obsidian.md/t/checking-off-tasks-on-a-dashboard/98258) |
| **MindManager** Map Roll-up | 从链接的图把 topic **复制**进上层图，要刷新 | 社区专家："does not synchronise back if you edit the top level map"；另一个用户的提议（2021-03，14 票）：刷新以后在上层图里的改动全没了，建议改成只读或双向 | 读了[社区问答](https://community.mindmanager.com/topic/471-how-can-i-link-maps-or-topics-between-maps-so-if-i-update-the-task-in-one-it-updates-in-the-other)（回答者是"MindManager Expert"，不是员工）、[双向 roll-up 提议](https://community.mindmanager.com/topic/191-bi-directional-map-roll-ups-or-locked-view) |
| **Jira** | 一个 Sprint 不属于某个项目；一块看板用筛选条件（JQL）拿好几个项目的任务；Sprint 会出现在**所有**筛选到它里面任务的看板上 | 管 Sprint 的人要在每个项目都有权限，否则不能开始或结束 Sprint（社区回答）；官方知识库说 Sprint 出现在好几块看板上常让人以为是两个 Sprint | 读了[Atlassian 知识库：Sprint 出现在多块看板](https://support.atlassian.com/jira/kb/sprints-appearing-on-multiple-boards-in-jira-data-center-server-or-cloud)、[社区：一个 Sprint 跨几个项目](https://community.atlassian.com/forums/Jira-questions/How-to-run-a-sprint-on-issues-from-several-projects/qaq-p/2922692) |
| Logseq 查询里直接改块 | — | **没查到**一手资料（只找到论坛的功能请求标题，没读） | — |

**读到的东西说明什么：**

- **写回本身大家都做，难的是"找到原来那一个"。** Tasks 和 Dataview 按文字和行号找，文字一变就找不到或找错。Forma 每个 Node 有 id，门也按 id 找文件（LV2），所以按 id 写回，不会找错行。要防的是同一个 id 出现在两个文件里（§7）。
- **不要复制。** MindManager 的 roll-up 是复制，结果一边改了另一边不知道，刷新还丢东西。LV4 不把门后面的 Node 存进主图，只在画的时候读，改的时候写回它自己的文件。
- **视图里的改动不能 Ctrl+Z 是常见的痛点**（Tasks 的 issue、Obsidian 论坛）。所以 §6 要你选怎么撤回。
- **一个 Sprint 跨好几个"地方"是正常的**（Jira），它的代价是权限和"哪个看板显示它"。Forma 对应的是：只读的冲突副本、找不到的文件、两扇门指向同一个文件（§7）。

## 4. 设计：读的时候把门"接上"，写的时候送回家

### 4.1 一条规则

> **读：** 门在 Sprint、看板、快速记录眼里就像一个普通 Node，它的子项是门后面那个文件第一层的东西（中心 Node 的分支，然后浮在 space 上的 Node），再往下照常。门后面的文件里还有门，照样接上。
> **写：** 每个改动只写它要改的 Node **住的那个文件**，经过那个文件自己的 `MapStore`（和快速记录写进没开着的图一样）。一个改动如果要动两个文件里的 Node（例如把主图里的 Node 拖成 RA 里一张卡的子任务），**不做**，提示一句。东西在文件之间搬家只有 LV3 的 "Move to its own file" / "Bring back"。

主图在**地图上**照旧不画门后面的东西（那是你没选的方案 C）。只有 Sprint 框、看板的卡、快速记录的清单读穿门。

### 4.2 哪些文件算（我定的）

- 从主图开始，顺着门走：主图里每扇门，门后面那个文件里的每扇门……一直走到底。走过的文件不再走（A 门到 B、B 门到 A 不会转圈）；指回主图的门不走。
- 门在 Reference 下面、在 Sprint 框里、在图片 Node 上：不走（Sprint 本来就不读这些地方）。
- 两扇门指向同一个文件：只读一次，算在先走到的那扇门下面（主图的分支顺序，先分支后浮动）。
- 算不算只看"走不走得到"，不看你怎么打开的：从 Obsidian 文件列表直接打开 RA，它也算主图的一部分（右键有 Add to Sprint）。
- 门找不到文件（灰色 `↘?`）、文件读不了：那个文件不算，Sprint 框底下多一行灰字"RA 读不到，里面的卡片没显示"（不悄悄少卡片）。
- 门指向只读的冲突副本：卡片照样显示，但不能改（点了提示"RA 是只读副本"）。

### 4.3 Sprint 框

- **卡片**：钉在这个 Sprint 上的 Node，不管住在哪个文件，都是卡片。卡片的路径从主图开始：`Academic › RA › Dr J`；颜色和"按领域分行"用门所在的主图主分支（Academic）。
- **Add cards**：候选也来自所有算进来的文件；领域筛选照上一条。
- **打勾、换列、优先级、标签、改标题、加子任务、取下钉子**：写回那个 Node 住的文件（§5）。
- **拖动**：同一个文件里的拖动照旧（例如子任务拖出来变成卡，Node 在 RA 里搬到它的卡后面）。要跨文件的拖动不做，提示"Dr J 在 RA，Paper 在 Master：不同文件之间要用 Move to its own file / Bring back"。
- **Lanes、Display、折叠**：写在主图的框 Node 上（今天就是），卡片 id 来自哪个文件都可以。
- **End Sprint**：Sprint 的记录写在主图；没做完的卡片的钉子要改成下一个 Sprint，这些卡片可能在好几个文件里。照 12-19 的规则，**End Sprint 碰到门后面的文件时不是撤销步骤**：先写好每个文件（经过各自的 `MapStore`，等存好），再写主图；主图的撤销从这里重新开始，提示里说"End Sprint 不能用 Ctrl+Z 撤回"。只碰主图的 End Sprint 照旧是一步撤销。原因：主图撤回了 Sprint 记录，RA 里的钉子却已经指向下一个 Sprint，下一个 Sprint 如果是 End 时才建的，那些卡片就哪里都不显示了。
- **手机**：Sprint 列表一样读穿门。门后面的文件在第一次画完以后才读（不拖慢打开），读到了再补上卡片，框上写"正在读 RA…"。

### 4.4 看板（"主看板"）

12-09 的"主看板"是整文件 Board 标签页，已经删了。现在主图上的就地看板就是它的后继，所以：

- 一扇门如果是就地看板上的一张卡（或一条 lane），它的子任务从门后面的文件读（第一层，照 §4.1），显示进度，打勾写回那个文件。
- 门在地图上的状态点：照"父 Node 跟着子任务"的规则（Auto roll-up），读门后面文件的任务来算，只显示，不写进文件。

这一步排在最后（LV4e），你用了 Sprint 那几步觉得不需要可以不做。

### 4.5 快速记录

- `#` 的分支清单加上门后面文件的分支，路径从主图开始：`Academic › RA › Dr J`。挑中了就写进 RA（经过它的 `MapStore`），通知照旧写"在 Academic › RA › Dr J"，Undo 照旧只撤这一条。
- 没挑分支的还是进主图的 Inbox。
- `#` 清单变长：排序照旧（最近用过的先），只是多了路径。

### 4.6 门后面的文件里的菜单

- RA 算主图的一部分，所以 RA 里的 Node 右键也有 Add to Sprint（Sprint 列表读主图的）。
- Sprint 框只画在主图那个文件里（框 Node 住在那里）。在 RA 里按 Sprint 按钮，照今天"Sprints live in your Master map"的提示，加一个"Open"直接去主图的框。

## 5. 写回怎么做（我定的，内部做法）

- **接上的 sheet 是只读的副本。** 画 Sprint 框时，把主图的 sheet 和走到的文件拼成一张"接上的 sheet"（门 Node 下面挂上那个文件的第一层的副本），再记一张表：每个 Node id → 它住的文件。`sprint/cards.ts`、`sprint/reads.ts` 这些只计算的函数拿这张 sheet，什么都不用改，I5 的"读到的东西不变就不重画"自动包括门后面的文件。
- **这张 sheet 永远不存。** 它是冻住的（`Object.freeze`），也不进任何 `MapStore`。加一条边界测试：保存的路上拿到接上的 sheet 就报错。原因：把它存进主图 = 每个 Node 两份，正是你说不要的。
- **改一个 Node**：查表找到它住的文件。是主图：照旧 `host.change`。是 RA：打开 RA 的 `MapStore`（`MapStores.open`，和快速记录一样），先让开着 RA 的标签页交出正在打的字（`settle`），用**同一个**改动函数改 RA 自己的 sheet（`store.edit`，RA 自己的一步撤销），等存好，释放。存失败：提示，卡片回到原样（重新读）。
- **一个改动涉及几个 Node**（例如 Add cards 的"全部加上"）：按文件分开，每个文件一步，各自的撤销。
- **跨文件的树改动**（拖成别的文件里的子任务、拖进别的文件的 lane）：查表，涉及的 Node 不在同一个文件就不做（§4.3）。
- **读**：门后面的文件经过一份按版本缓存的读（`FormaIndex` 已经按修改时间和大小缓存）；那个文件的 `MapStore` 开着时（有标签页开着它，或刚写过）直接读它的文档，这样在 RA 标签页里打的字、刚打的勾马上出现在 Sprint 框里。主图的框在这些 `MapStore` 变了时重画。
- **门、搬家、合回来**：门被删、"Bring back"、"Move to its own file" 以后，下一次画就按新的门重新走一遍，不用另外处理。删一扇门、而门后面有钉在 Sprint 上的卡时，提示"RA 里 3 张 Sprint 卡片不再显示"。
- **`.forma` 格式不变。** 不加字段：钉子、状态、子任务都已经在 Node 上；门已经有 `formaDoor`。所以 LV4 不需要格式的合并卡，但写别的文件的几步照规矩走合并卡（§9）。

## 6. 在门后面的卡片上改了东西，怎么撤回？（已选 2026-12-19：**A**）

在主图的 Sprint 框里给 RA 里的 Dr J 打了勾。这个勾写在 RA.forma 里，是 RA 的一步撤销，不是主图的。12-19 你定了"Ctrl+Z 不跟进另一个文件"。这时在主图按 Ctrl+Z 会怎样？

- **A（推荐）：通知里的 Undo，Ctrl+Z 指过去。** 打勾后右下角提示"Dr J → Done（在 RA）· Undo"，点 Undo 就撤回（只在 Dr J 之后没被改过时）。在主图按 Ctrl+Z：如果上一个改动是在别的文件里做的，**这一次 Ctrl+Z 不撤任何东西**，只再出这个提示（带 Undo）；再按一次 Ctrl+Z 才撤主图自己的上一步。打开 RA 按 Ctrl+Z 也能撤。
  - 好处：照 12-19 的规则（撤销只管一个文件），代码小，不会撤错东西。
  - 代价：撤回门后面的卡片要多点一下（Undo），不能连按 Ctrl+Z。
- **B：Ctrl+Z 直接撤回。** 主图的撤销里记一步"把 RA 里 Dr J 的状态改回 WIP"；按 Ctrl+Z 时 Dr J 还是 Done 就改回，被改过了就提示"RA 里已经变了，没撤"。
  - 好处：和主图里的卡片一样顺手。
  - 代价：**改了 12-19 的规则**（Ctrl+Z 跟进另一个文件，只限卡片上的改动）；撤销历史里出现一种新的步骤，主图重新读文件时还要处理它；审查里说的"跨文件撤销会一轮一轮修"的风险变小但还在。
- **不选的样子**（今天的默认，不推荐）：Ctrl+Z 跳过它，撤掉主图里更早的一步，可能是你看不到的地方。

## 7. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 把接上的 sheet 存进了主图 | 门后面的 Node 两份（你最不想要的） | §5：冻住、只读、边界测试；所有写都在那个 Node 住的文件自己的文档上做 |
| 同一个 id 在两个文件里（审查 F2：同步合并留下的；或复制了一个文件） | 一张卡出现两次，改了一份另一份不变 | 只显示一次（先走到的那份），框底下灰字"Dr J 在两个文件里：Master、RA"，点了打开第二个。根子上的修是 X3（合并规则），不在 LV4 里 |
| Ctrl+Z 撤了别的东西 | 以为撤了勾，其实撤了主图里看不到的一步 | §6 |
| 门后面的文件读不到 / 被删 / 搬家 | 卡片悄悄少了 | 搬家：门按 id 找回（LV2 已做）；读不到：框底下一行灰字（§4.2）；删门：提示（§5） |
| 改的时候 RA 正在另一个标签页里打字 | 打的字丢了或者把勾盖掉 | 先 `settle`，让那个标签页交出正在打的字（FS2，快速记录已经这样做） |
| RA 被 Syncthing 换成新版本 | 框里还是旧的 | RA 的 `MapStore` 读到新版本会通知；不开着时缓存按修改时间失效，下次画重读 |
| 两台设备：一台在 Sprint 框打勾（写 RA），另一台直接改 RA | — | 就是普通的单文件改动，照 N5b 合并，没有新情况 |
| 文件多、文件大，手机打开慢 | 主图打开变慢 | 第一次画不读门后面的文件；读完再补卡片；缓存按版本；PR 里量一次：20 扇门、每个 500 个 Node，手机模拟下主图打开时间不变，补卡片 < 300 ms，写进测量记录 |
| 门转圈（A↔B）、门指回主图 | 无限走 | §4.2：走过的不再走 |
| 跨文件的拖动 | 一个 Node 在两个文件 / 一个都没有 | 不做，提示（§4.3） |
| End Sprint 写好几个文件，中途一个存失败 | 一半卡片改了，一半没改 | 先写门后面的文件、等存好，全部成功才写主图的 Sprint 记录；有失败就停，提示哪个文件，已经改了的钉子留着（下一次 End Sprint 时这些卡片已经在下一个 Sprint，不会丢） |
| Sprint 框的"读到的东西不变就不重画"（I5）没包括门后面的文件 | 框显示旧的 | 接上的 sheet 进 `sprintReads`，自动包括；加一个测试：RA 里改了一张卡，主图的框重画 |
| 门后面的文件是页面式 space（PG1 以后） | 第一层是什么 | 照 Sprint 今天读页面的规则：站在页面上的 Node 是第一层 |
| 只读的冲突副本 | 改了存不了 | 卡片照显示，不能改（§4.2） |
| 旧版本 Forma（另一台设备没更新） | — | 格式不变；旧版本的 Sprint 框只是看不到门后面的卡片，钉子不丢 |

## 8. 存法

`.forma` 不加任何字段（§5 最后一条）。设置也不加：哪些文件算主图是算出来的（顺着门走），不是一个列表。

## 9. 小 PR 计划（每一步等你 go）

| 步骤 | 做什么 | 看得见 | 合并 | 模型 |
|---|---|---|---|---|
| LV4a | 只计算：从主图顺着门走（`reach`：走过的不走、Reference 等不走、读不到的记下）、拼接上的 sheet、id → 文件的表；冻住和"不能存"的边界测试。测试：转圈、两扇门同一文件、同 id 两个文件、页面式文件 | 否 | 自己合并，不发版 | Opus 5.5 high |
| LV4b | Sprint 框读穿门：卡片、路径和颜色、Add cards、手机列表、读不到时的灰字、RA 改了框重画。门后面的卡片这一步**只读**（点了提示"下一版能改"）。smoke "Sprint box shows a card behind a door (desktop, phone)" | 是 | 自己合并（只读，不写文件） | Sonnet 5.5 high |
| LV4c | 写回：打勾、换列、优先级、标签、标题、子任务、钉上 / 取下；按文件分开；跨文件的拖动不做；§6 A：通知里的 Undo（只在那个 Node 之后没被改过时），主图的 Ctrl+Z 在上一个改动在别的文件时只再出提示。先写失败的测试：在主图的框里给 RA 的卡打勾，RA 文件里变 Done、主图文件一个字节不变 | 是 | **合并卡**（写别的文件） | Opus 5.5 high |
| LV4d | End Sprint 跨文件（§4.3）；门后面文件里的 Add to Sprint 菜单；删门时的提示 | 是 | **合并卡** | Sonnet 5.5 high |
| LV4e | 快速记录的 `#` 清单读穿门（§4.5）；门在看板上当卡、门的状态点（§4.4） | 是 | **合并卡**（写别的文件） | Sonnet 5.5 high |

顺序：a → b → c → d → e。b 做完你就能在 Sprint 框里看到门后面的卡片。X3（同步合并时门下面出现那个文件已有的 id）和 LV4 不冲突，但 X3 先做更好：它去掉 §7 第二行的根子。

## Deviations

- LV4a（2026-12-19，`src/joined.ts`）：门自己的子项在前，门后面文件的第一层在后；文件里浮动的东西照普通子项挂上（照文件里从上到下的顺序）；笔记框不挂在门下面，浮在接上的 sheet 上（记在 `notes`），所以它照样是笔记框：不进 Add cards、不当子任务，它留着的卡片照算；同一个 id 在第二个文件里出现时那一份不显示，记在 `dupes`，它下面只有那个文件有的东西往上挂到最近显示的 Node 下（不丢卡片，也不出现两次；根子的修是 X3）；只读主图的 Sprint 列表；门的字段从 `doorkey.ts` 读（X3 #274 建的）；怎么读文件（缓存、手机先画再读）由 LV4b 给。详细见 [decisions.md](../decisions.md) 2026-12-19 LV4a 一行。
- LV4b（2026-12-19，`src/doorsheets.ts`、`mapview/sprintboxes.ts`）：门后面的文件由 `DoorSheets` 在后台读（按文件版本缓存，读新版本时旧的先顶着），读到了重画；Sprint 框和 Add cards 从接上的 sheet 画，所有写还是写这张图自己的文档，门后面的卡片现在点不了（提示它在哪个文件）。读的是磁盘上存好的文件，不是另一个标签页里还没存的字；在这张图里打字时（门已接上）所有框按现在的图画，不按存好的字；手机先画再补卡片。详细见 [decisions.md](../decisions.md) 2026-12-19 LV4b 一行。
- LV4c（2026-12-19，`src/cardedits.ts`、`src/doorpatch.ts`、`src/doorwrite.ts`、`mapview/sprintboxes.ts`）：同一个改动函数在接上的 sheet 的一份副本上跑，改出来的差别按 Node 住的文件分开写；写的时候按那个文件现在的样子检查，读了以后又变了就不写（提示再试一次）。门下面挂的第一层：拿走、或放在其中一个旁边，写到那个文件的中心 Node（页面上是留在页面上的中心 Node）下面同一个位置；换顺序、放在浮动 Node 旁边不做（提示去那个文件里改）。同时改两个文件的卡片：每个文件各一步，主图那一步用 Ctrl+Z，通知里的 Undo 只撤别的文件那部分。通知里的 Undo 只在这次改到的 Node（包括跟着变了状态的父 Node）都没变过时才撤。悬停快捷键、Show as lane 还不能用在门后面的卡片上；双击、Open in map、手机点它会打开它自己的文件。详细见 [decisions.md](../decisions.md) 2026-12-19 LV4c 一行。
- LV4d（2026-12-19，`src/doorwrite.ts` 的 `endSprint`、`src/sprint/outside.ts`、`src/sprint/doorgone.ts`）：End Sprint 在接上的 sheet 的一份副本上跑一次，改出来的差别按 Node 住的文件分开；先看每个文件（只读副本、读了以后变了就都不写），门后面的文件先写、等存好，主图最后写（连同 Sprint 记录和新建的 Sprint，它们在 sheet 上不在 Node 上，所以单独带过去）。**一个文件存失败时，已经写好的文件按它们的改动原样放回（设计 §7 写的是留着钉子，但那样新建的 Sprint 没写进主图，卡片会哪里都不显示，所以改成放回，保守）。** 碰到别的文件时，每个写过的文件和主图的撤销都从这里重新开始，提示说 Ctrl+Z 撤不回来；只碰主图时照旧是主图的一步撤销。窗口里的卡片（含门后面的）、记录里的"完成"都来自接上的读。Add to Sprint：门后面的文件的标签页读主图的 Sprint 列表（读磁盘上存好的主图，跟着门走到本文件才算；每次打开和 vault 变化时重读），菜单出现 Add to / Remove from Sprint，钉子写在 Node 自己的文件里，钉子标记也显示；主图没有开着的 Sprint 或本文件没有门通到时不出现（没有 "New Sprint…"、没有 Open 按钮，下一版再看要不要）。删门或"Remove door"时，如果门后面有钉在开着的 Sprint 上的卡片，提示几张、在哪个文件（钉子留在文件里，门回来就又出现）。
- LV4e（2026-12-19，`src/capture.ts` 的 `doorBranches`、`readDoorBranches`，`src/obsidian/capture.ts`）：# 清单 = 主图自己的分支 + 每扇门下面那个文件的分支（路径从主图开始），分支多一个 `file` 字段说它住哪个文件；挑中了写进那个文件（它自己的 `MapStore`，或开着的标签页：那个文件里的一步撤销），通知里的路径从主图开始，Undo 只撤这一条。门后面的文件在面板打开以后才读（读存好的文件），读到了才补进清单；草稿里存着的分支，清单补上时再接回来。分支在那个文件里已经没了：报错不写（不悄悄进它的 Inbox）；只读冲突副本：提示不写。**§4.4（门当看板上的卡、读它文件的任务、门的状态点）没做**：要让就地看板的画、状态往上算、拖动、编辑都读接上的 sheet 并按文件分开写，改动落在每天用的看板代码上，设计里说过可以不做；门在看板上还是一个普通 Node，它自己的子项就是子任务，Sprint 框已经能看到门后面的卡。详细见 [decisions.md](../decisions.md) 2026-12-19 LV4e 一行。
- LV4e 第二部分（2026-12-19，`src/doorjoin.ts`、`src/board/doorboard.ts`、`mapview/localboards.ts`、`space/render.ts`）：§4.4 补做了。看板从这个文件的接上的 sheet 画（门下面挂着它文件的第一层）：门上显示那些任务的进度和 Auto 状态，lane 关着时它们是门这张卡的子任务，lane 开着时门照规则是一条 lane、它们是卡。打勾、换列、在那个文件里换顺序或换 lane、放到那个文件的卡上、Back to Auto、lane 换顺序、在门后面的 lane 或卡里加新卡或子任务：写进那个文件（和 LV4c 一样：那个文件的一步撤销，通知里有 Undo）；从一个文件搬到另一个文件：不做，照 LV4c 提示。跟设计不一样的地方：任何 Forma 文件里的看板都读它自己的门（不只主图）；地图上门上面的 Node 的状态点也跟着往上算（只显示）；门后面的卡不在看板上改字（双击、Enter、F2、手机点它都打开它的文件），右键只有 "Open in RA"；地图上的 Node 不能拖进门后面的 lane 或卡；看板先画、读到文件再长大，大小不存在设备上；在这张图里手设给门的状态（Status、悬停快捷键、看板拖动）同时记作手设状态，接上任务以后它优先；Backlog 或 Auto 去掉它，门就跟着任务。用 Move to its own file 变成门时带上的状态不算手设。从这张图往门的 lane 或卡里放东西（+ 新卡、Add subtask、拖卡或 Node 进去）不做，提示去那个文件里加；门后面的卡不能拖到 Sprint 框上（用它自己文件里的 Add to Sprint 或框的 Add cards）。详细见 [decisions.md](../decisions.md) 2026-12-19 LV4e part 2 一行。
