# 把导图上的一串 Node 拖到看板卡片上（设计）

**状态（2026-12-15）：已决定，K1 已合并（#98），K2 已写好（PR 待合并）。** Andrew 两个问题都选了 A（见下面「已确认的决定」），并对 K1 和 K2 说了 go。

> 以仓库里这份文件为准。上游：[原位看板](kanban-per-object.md)（Reference 的定义）、[显示选项](kanban-display-options.md)（Subtasks Inside / Cards）、[产品决策](../decisions.md)（2026-12-14 Reference；2026-12-15 卡片停 0.5 秒才变子任务）。代码：`board/level.ts`（`changeLevel`、`cardTakesSubtask`）、`board/objectcards.ts`（`canDropIntoBoard`、`comesIn`、`canNestCard`）、`mapview/localboards.ts`（`dropAt`、`pictureDropAt`、`dropIn`）、`space/nodedrag.ts`。

## 问题

Andrew（2026-12-15）：“我还是不能把一串 Node 拖进看板，变成某张卡的子任务或 Reference。”

## 现在的代码会做什么（盲点检查）

| 从哪拖 | 放到哪 | 现在的结果 |
|---|---|---|
| 导图 Node（带下面整串） | 看板的格子 | 变成那一格的**新卡片**，下面的 Node 变成这张卡的子任务（drag-in，旧仓库 #138）。 |
| 导图 Node | 看板**卡片上** | 没有“卡片”这个目标：卡片所在的格子亮起，放下后变成卡片**旁边**的新卡，不是它的子任务。**这就是缺的那一块。** |
| 导图 Node，有子任务 | Direct tasks 行（显示泳道时） | 拒绝（它会变成一条泳道）。 |
| 导图上已标 Reference 的 Node | 看板任何位置 | 拒绝（`comesIn`：看板不画 Reference 卡片）。 |
| 看板里的卡片或子任务 | 另一张卡片上，停 0.5 秒 | 变成那张卡的最后一个子任务（B2，#49）。 |
| 导图上的图片 | 卡片中间 | 变成卡片里的图片（F3b）。 |
| 任何 Node（右键 Move to…） | 输入名字选中一张卡 | 已经能把整串移到这张卡下面，手机也能用。只是要打字找。 |

可复用的部分已经有了：`changeLevel` 的目的地 `{ to: 'card', onto }`（“成为这张卡的最后一个子任务”）和它的检查 `cardTakesSubtask` 是 B2 写的，拖卡片和拖导图 Node 可以共用。缺的是导图拖动这一侧：`dropAt` 只认格子和泳道，不认卡片。

其他要知道的：

1. **整串都跟着走。** 移动的是 Node 本身（同一个 id、note、状态），下面多少层都一起变成子任务。Subtasks Inside 时卡片里一层层缩进显示；Subtasks Cards 时每一层都变成所在状态列里的一张小卡，底下写 `↳ 上级`。拖一大串（比如 30 个 Node）进 Cards 模式，列里会一下多出 30 张卡，这是已有规则，不另改。
2. **状态。** 被拖的 Node 原来有状态的保留；没有状态的按 Backlog 算（已有决定 2）。卡片原来没有子任务时，有了第一个子任务就改由子任务汇总（Auto），手动状态去掉（已有决定，同 Add subtask 和 B2）。所以把新的一串拖到一张 Done 卡上，这张卡会回到 WIP 或 Backlog 列。撤销一次就回来。Reference 不计数，不会让卡换列。
3. **Direct tasks 行的卡。** 显示泳道时，Direct 行的卡一旦有子任务就会变成泳道，所以它不接受（同 B2）。这时放下就和现在一样，落在格子里成为新卡。
4. **一次撤销**（一个 `ViewHost.change`），浮动看板保持左上角不动（`fx.pin`，同 drag-in）。浮动 Node 拖进去后不再浮动，`growSide` 去掉。
5. **多选几个 Node 一起拖：** 按顺序都成为这张卡的子任务（排在最后）。
6. **不接受：** 中心 Node、看板自己的 Node 或它上面的 Node、本看板已有的卡（那是卡片拖动）、Sprint 盒子、隐藏的 Node、下面还有看板的 Node、文件卡（图片照旧走 F3b）。Note Box 第一版不接受（见 K2）。和放进格子一样（`comesIn`）：一个看板拖进来就不再是看板，用这个看板的样子（2026-12-15 的已有决定）。只有 Reference 不同：放进格子不行（格子不画 Reference），放到卡片上可以（卡片有「Reference (n)」）。
7. **代码要补的检查：** `cardTakesSubtask` 只检查目标卡片，不检查被拖的 Node；`changeLevel` 的 `card` 分支也没有 `cell` 分支做的 `joinBoard` 和去掉泳道标记。K1 要对每个被拖的 Node 先跑 `comesIn`（Reference 放宽），并在 `card` 分支里同样去掉看板和泳道标记，否则会出现卡片里套看板或残留的泳道标记。
8. **手机：** 手机上看板是列表，不在导图上画，所以没有这种拖法。手机用现有的 Move to…。（规则 13：手机负责记录和查看，大整理在桌面。）

## 别的应用怎么做（REA）

- **Jira**：子任务不能在看板上拖来拖去换上级，要用“Change parent”或批量移动；“参考”用 Issue link（relates to），被链接的事项**留在原处**。[社区：在 Kanban 列里拖子任务](https://community.atlassian.com/forums/Jira-questions/How-to-drag-and-drop-subtasks-in-Kanban-column/qaq-p/2207696)，[JSWCLOUD-22718](https://jira.atlassian.com/browse/JSWCLOUD-22718)。
- **Trello**：卡片不能嵌套；参考另一张卡是把卡片链接贴进来（附件）或 Mirror（镜像卡，原卡不动，改一处两处都变）。[Card mirroring](https://support.atlassian.com/trello/docs/mirroring-cards/)。
- **Notion**：Sub-items 是“上级/下级”两个关联属性，可以在表格视图拖进去成为下级；参考用 Relation 属性，原条目不动。[Sub-items & dependencies](https://www.notion.com/help/tasks-and-dependencies)，[Board view](https://www.notion.com/help/boards)。
- **ClickUp**：把任务拖到另一个任务上就变子任务。用户抱怨误操作，要求能关掉或要明确的放置目标。[Ability to disable "Drag and drop on other task to convert to subtask"](https://feedback.clickup.com/feature-requests/p/ability-to-disable-drag-and-drop-on-other-task-to-convert-to-subtask)。Asana 看板没有拖成子任务。[Asana 论坛](https://forum.asana.com/t/boards-convert-tasks-into-subtasks/1611)。

结论：拖到卡上变子任务要有**明显亮起的目标**和撤销（Forma 已有：停 0.5 秒才亮“Make subtask of …”）。别的应用里的“参考”都是**链接，原条目留在原处**。Forma 的 Reference 不一样：它是一个被标记的 Node，不是链接，会移到卡片下面。所以问题 2 要问。

## 建议

1. 导图 Node 拖到看板卡片中间，**停 0.5 秒**，卡片亮起“Make subtask of …”，放下：整串成为这张卡的最后一个子任务（复用 `changeLevel` 的 `card` 目的地）。不停就放下，和现在一样落在格子里成为新卡。这和 B2 的已有决定一样，不另问。
2. 卡片自动展开，让新子任务看得见（同 B2）。
3. Reference 见问题 1、2。

## 已确认的决定（2026-12-15）

| # | 问题 | Andrew 的选择 |
|---|---|---|
| 1 | 拖到卡上时怎么选子任务还是 Reference | **A**：一律变子任务；导图上已标 Reference 的 Node 拖上去还是 Reference；放下后可右键切换。 |
| 2 | Reference 是移动还是链接 | **A**：移到卡片下（现在 Reference 的意思），导图原位置不再有它。要链接就在卡片 note 里用内部链接。 |

## 当时问 Andrew 的 2 个问题

**问题 1：拖到卡上时，怎么决定变子任务还是 Reference？**

- **A（建议）** 拖上去一律变子任务。导图上已经标了 Reference（灰色 Ref 标记）的 Node 拖上去还是 Reference，放进卡片底部的“Reference (n)”。放下后也可以右键 Reference 切换（已有）。好处：不用新手势，手机和 Sprint 一样。代价：要 Reference 得先标再拖，或拖完再标。
- B 拖动时卡片底部出现一条“Reference”窄条：放在卡片中间是子任务，放在窄条上是 Reference。好处：一步到位。代价：目标小，容易放错；卡片矮时更难。
- C 每次放下弹一个小菜单“子任务 / Reference”。好处：不会错。代价：每次多点一下。

**问题 2：Reference 是把那串 Node 移到卡片下面，还是留在原处、卡片上只放一个链接？**

- **A（建议）** 移过去（现在 Reference 的意思）。整串从导图原位置消失，挂在卡片的“Reference (n)”里。好处：一棵树，和已有决定一致，Back to note、搜索、拖出都照常。代价：导图上原来的位置没了。
- B 留在原处，卡片的 note 里加一行链接（用已有的 `[[#^id|文字]]` 内部链接），点击跳回导图。好处：像 Jira、Notion，资料留在自己的分支里。代价：Reference 有了第二种意思；要新代码；拖动不再是“移动”。

## PR 计划（回答后再 go）

| PR | 内容 | 模型 |
|---|---|---|
| K1 | 导图 Node 停在看板卡片上变成子任务；已标 Reference 的 Node 照样是 Reference，进卡片的「Reference (n)」。`LocalBoards.dropAt` 加“卡片”目标和 0.5 秒计时，`dropIn` 走 `changeLevel` 的 `card`。先写失败的测试：`objectcards.test.ts`（能否放、整串、状态汇总、Reference、拒绝的情况、一次撤销），smoke 部分“drag a branch onto a card”（真鼠标，1 倍和 1.5 倍缩放，看板左上角不动）。 | Opus high（跨导图和看板的拖动代码，同 B2、L3） |
| K2 | 同样的拖法用到 Sprint 盒子的卡片（Andrew：看板能做的 Sprint 盒子也要能做；Sprint 不显示 Reference），以及 Note Box 拖到卡上（先 `turnIntoCard` 读成一串）。 | Sonnet high |

两个都是用户看得见的改动。按 Andrew 2026-12-15 的项目规则（所有 PR 在 CI 全绿、代码审查无遗留后自动合并，只有存文件、同步或 .forma 格式的改动要合并卡），由批量发版线程发版。这两个 PR 不改文件格式（只移动 Node、写已有的状态字段），所以不要合并卡；若实现时发现要改格式，就改为发合并卡。

## K1 实现记录（2026-12-15）

- `board/objectcards.ts`：`canDropOnCard` / `dropOnCard`。被拖的 Node 用放进格子的同一套检查（`comesIn`），只是 Reference 可以进卡片；目标卡片用 B2 的 `cardTakesSubtask`。`board/level.ts` 的 `card` 分支补上 `joinBoard` 和去掉泳道标记，和 `cell` 分支一样。
- `board/rest.ts`：`CardRest`，停 0.5 秒、移动小于 8 px、亮着的卡片上到处都算、里面的卡片停够了才接手。和 B2 同样的规则；B2 的卡片拖动仍用 `board/drag.ts` 里自己的那份。
- `mapview/localboards.ts`：`dropAt` 先看泳道栏，再看卡片（`cardDropAt`，卡片上下边缘 10 px 内不算，那里放下是放到它前后），最后是格子。导图拖动只在指针移动时才问 `dropAt`，所以亮起时把拖动手里的那个 drop 改成“放到这张卡上”（`onto`）。停在卡片上但还没亮、下面又没有能放的格子时，放下什么都不做（`wait`）。

### Deviations

- 看板把子任务藏起来时（Subtasks 字段关掉），或 Hide Reference、Compact 卡片时拖的是 Reference Node（这两种都不画 Reference 行）：卡片不亮。不清楚：要不要照样放进去。选了保守的做法：不放，因为放下后东西看不见，像是消失了（B2 对子任务字段关掉也是这样）。
- Note Box 拖到卡片上：K1 不接受，留给 K2（设计里已经这样写）。

## K2 实现记录（2026-12-15）

Andrew：看板能做的，Sprint 盒子也要能做。K2 做两件事：把导图 Node 拖到 Sprint 盒子的卡片或子任务上（同样停 0.5 秒），以及把 Note Box 拖到看板卡片或 Sprint 卡片上。

- **共用的部分。** 停 0.5 秒的计时仍是 `board/rest.ts` 的 `CardRest`（K1 写的，Sprint 盒子直接用）；亮起的样子和 B2 一样（`fs-onto`、`data-nest`，`styles.css` 早就有）。判断“能不能放”的规则在各自的计算文件里：看板 `board/objectcards.ts` 的 `canDropOnCard`，Sprint `sprint/subtasks.ts` 的 `canDropOnSprintCard`。两边读 Note Box 用同一个读法（`note/convert.ts` 的 `turnIntoCard`，和放进格子一样），先在副本上判断，再真的转换；失败就把整份文件放回原样（`restoreSheet`）。
- **看板。** `canDropOnCard(..., notes)` 多一个参数；`dropNodesOnCard`（Node 和 Note Box 一起）。`LocalBoards.cardDropAt` 问的时候带上 Note Box，放下时走 `dropNodesOnCard`。
- **Sprint 盒子。** `SprintBoxes.dropAt` 先看卡片（`cardDropAt`，从里到外找第一张能接的卡片或子任务），停够 0.5 秒亮起，放下走 `dropOnSprintCard`（`ViewHost.change` 一次撤销，选中不变，那张卡片的列表整个展开）；没亮就按老办法按列固定（pin）。停在卡片上但还没亮、下面又没有能放的列时，放下什么都不做（`wait`）。板上卡片拖到 Sprint 盒子（`pinCard`）不受影响：它只问列。
- **Sprint 的规则（`canDropOnSprintCard`）。** 目标是盒子画出来的卡片或子任务，不是 Note Box、不是看板、不是 Reference、不是图片或文件、不是隐藏的任务（同 `canNestInSprint`）。被拖的：不是中心 Node，不是目标本身、目标的上级或目标已有的子任务；不是 Reference、Sprint 盒子、图片或文件、隐藏的任务、看板或里面有看板的 Node；没有钉在别的 Sprint 上；同时拖几个时其中一个不行就全部不行。盒子外的 Node、别张卡的子任务、这个 Sprint 的卡片都可以放（卡片自己的钉去掉，上面那张卡接管）。手机上 Sprint 是列表，没有这种拖法，用 Move to…。
- **测试。** `board/objectcards.test.ts`（Note Box 放到卡片上：能放、一个顺序、拒绝时什么都不写）、`sprint/subtasks.test.ts`（能放和不能放的全部情况、顺序、浮动 Node、钉、Note Box、拒绝时什么都不写）、冒烟 `drop a Note Box onto a card`（看板，缩放 1 和 1.5）和 `drag a Node and a Note Box onto a card`（Sprint 盒子，缩放 1 和 1.5：没停不亮、停了亮、放下是子任务、一次撤销、盒子左上角不动、没停就按列固定）。

### Deviations（K2）

见 [decisions.md](../decisions.md) 的 Deviations：别的 Sprint 的钉、图片和文件、Reference、隐藏子任务字段、空的 Note Box、同时拖几个，都选了保守的做法。
