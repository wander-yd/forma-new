# Sprint 框里的泳道：卡片拖成泳道，泳道拖成子任务（设计）

**状态（2026-12-15）：设计稿，等 Andrew 回答 1 个问题（见「要 Andrew 选的」）。** 没有代码。实现 PR（SL1、SL2）开工前还要 go。

> 以仓库里这份文件为准。上游：[Sprint 模块](sprint-module.md)（一个 Sprint 一个框、Rows by area、M4 拖进框、M5 手机列表）、[Sprint 视图](sprint-view.md)（图钉规则、End Sprint）、[原位看板](kanban-per-object.md)（泳道 = 看板 Node 下面有任务的 Node）、[产品决策](../decisions.md)（2026-12-15 泳道、卡片、子任务是同一棵树；卡片停 0.5 秒才变子任务）。代码：`sprint/cards.ts`（`sprintColumns`、`sprintRows`、`subsOf`）、`sprint/subtasks.ts`（`takeOutSubtask`、`nestInSprint`）、`sprint/drop.ts`、`sprint/end.ts`、`sprint/box.ts`（`formaSprintBox`）、`mapview/sprintboxes.ts`（`BoardDrag`、`drawRows`）、`board/level.ts`（`changeLevel`、`takeStatus`）、`sprint/phonelist.ts`。

## 问题

Andrew（2026-12-15）：“Sprint 卡片能不能拖出来变成泳道？” 接着：“sprint also can drag and move the lane out? maybe cant because sprint share the same data from kanban, but at least can make task a lane by dragging or make lane a subtask.”

所以要两个方向：**卡片 → 泳道**，**泳道 → 子任务**。泳道拖出框（看板 L2 那样变成自己的板）不做，理由见最后。

## 先说清楚：Sprint 框里的「层级」和看板不一样

- **看板**的层级看 **树的深度**：看板 Node 下面一层是泳道，再下一层是卡片，再下面是子任务。所以看板里改层级一定是在导图里移动 Node（`changeLevel`）。
- **Sprint 框**没有自己的 Node 树。卡片 = 钉在这个 Sprint 上的最外层 Node，可以在导图任何深度；它下面的 Node 是子任务。层级看的是 **图钉**，不是深度。现在的 Rows by area 的行 = 主分支（领域），不是泳道，任务不能变成领域。

所以 Sprint 框里的泳道定义成：**一张卡片换一种画法，画成一行；它的子任务变成这一行里的卡片，按各自的状态放进 Backlog / WIP / Done。** 和 Jira 的「按 Story 分泳道」一样（Story 是一行，它的 Sub-task 是这一行的卡片，见 [Configuring swimlanes](https://confluence.atlassian.com/display/JIRASOFTWARECLOUD/Configuring+swimlanes)），也和看板 5c 的「Subtasks as Cards」同一个意思：树不变，只是下一层画成卡片。

## 怎么用（桌面）

例子：Sprint 3 里有一张卡「搬家」，下面有「订车」「打包」「退押金」三个子任务。

1. **卡片 → 泳道**：把「搬家」拖到框左边的泳道列（行名那一列）放下，或者右键卡片 → **Show as lane**。「搬家」变成一行，行名是「搬家」和它的进度（1/3）；「订车」在 Done 格、「打包」在 WIP 格、「退押金」在 Backlog 格。**导图不动，看板不动**，图钉还在「搬家」上（是它把这三张卡留在 Sprint 里）。一次撤销。
   - 框里没有行的时候（Rows by area 关着），拖卡片时框的列上方出现一条细的 **New lane** 放置条；放下后框改成按行画。只要有泳道，框就按行画；Rows by area 只决定其余卡片是按领域分行，还是放在一行「Cards」里。
   - 泳道在框里的顺序 = 放下的位置（在哪两条泳道之间）。按领域分行时，泳道排在它所在领域那一行的后面。
   - 一个子任务直接拖到泳道列：先照 S-3 的规则离开它的卡片（导图里移到卡片旁边、钉上这个 Sprint），再变成泳道。一次撤销。
   - 没有子任务的卡片也能变泳道：一行空的，格子里的 + 就是给它加子任务（S-3 的 Add subtask）。
2. **泳道里的卡片**：在同一行里拖到别的列 = 改状态（和现在一样）。拖到 **别的泳道** 的格子 = 导图里移到那条泳道的 Node 下面，变成它的子任务（状态跟着列）。拖到普通行（Cards 或领域行）= 照 S-3：离开泳道，导图里移到泳道 Node 旁边，钉上 Sprint，状态跟着列。
3. **泳道 → 子任务**：按住泳道的行名，拖到别的卡片（或另一条泳道里的卡片）上，停 0.5 秒（和看板 B2 一样，卡片亮起「Make subtask of …」）再放下：「搬家」进到那张卡下面，成为它的最后一个子任务，**导图里也跟着移动**；它自己的图钉去掉（上面的卡片已经把它留在 Sprint 里）；它下面的三个任务跟着走，成为子任务的子任务。一次撤销。
4. **泳道 → 卡片**：把行名拖进任何一列的格子，或者右键行名 → **Show as card**：它回到一张卡片，子任务回到卡片里面。放在哪一列，就照看板规则 `takeStatus` 设状态（有任务的 Node 设手动状态）。放进普通行导图不动；放进 **别的泳道** 的格子，就和第 2 条一样，在导图里移到那条泳道下面、去掉图钉。
5. **泳道之间换顺序**：拖行名到另一条泳道的上半 / 下半，和看板拖泳道标题一样。只改框里的顺序，导图不动。
6. **拖到别的 Sprint 框**：卡片或泳道拖进另一个框的列 = 照 M4 换图钉（导图不动）。在新框里它是一张卡片；在旧框里的泳道设置自然不再用到。
7. 拖出框外、放到导图上：和现在一样什么都不发生。Node 本来就在导图上；不想放在 Sprint 里就用右键 Remove from Sprint。

## 对原来的看板和导图有什么影响

| 动作 | 导图 | 原位看板（如果这个 Node 也在某块看板上） | 图钉 |
|---|---|---|---|
| 卡片 → 泳道、泳道 → 卡片（普通行）、换顺序 | 不动 | 不动 | 留着 |
| 泳道里的卡片换列 | 不动 | 状态同一份数据，看板上的卡也跟着换列 | 不变 |
| 卡片或泳道 → 别的泳道的格子 / 停在卡片上变子任务 | Node 移到新的父 Node 下 | 同一个 Node：它在看板上也移到新父 Node 下面（可能离开那块看板） | 去掉（上面的 Node 留着它） |
| 泳道里的卡片 → 普通行 | 移到泳道 Node 旁边 | 同上 | 钉上 |

泳道只是 **这个 Sprint 框的画法**，记在框自己的 Node 上（和 `foldedCards` 一样是一个卡片 id 的列表，只在有泳道时写；旧文件读起来照旧）。不写到 Node 的 `formaTask.lane`：那个标记是看板的，写了会让同一个 Node 在看板上也突然变成泳道。这符合架构 §5「每个视图自己的布局，多个视图引用同一份数据」。真正改树的动作（变子任务、换泳道）才动导图，这时看板和导图一起变，因为它们本来就是同一份数据。

## 计数、End Sprint、Copy

- **标题栏的「完成几张 / 共几张」**：泳道不算一张，算它里面的卡片（看板也是这样数的）。空泳道不算。
- **泳道的状态**：由它的卡片合计（看板 `rolledStatus` 的规则），行名旁边显示进度。
- **End Sprint**：泳道是一个钉住的 Node，所以在结束窗口里还是 **一行**（下面列出它的卡片供参考），选 next / backlog / keep 对整条泳道生效，和今天一张有子任务的卡片一样（S3：图钉移到下一个 Sprint，子任务的图钉去掉）。如果下一个 Sprint 的框已经有了，泳道在新框里 **还是泳道**（同一次撤销里写进新框）。记录卡把泳道写成一行，后面是「完成 2 / 共 3」。
- **Copy（Ctrl+C 框）**：泳道一行，它的卡片缩进列在下面。

## 手机

手机是「看 + 打勾」，不拖（决定 9：手机不改 Sprint）。手机列表（M5）照旧按 WIP / Backlog / Done 分段，泳道本身不是一行；泳道里的卡片各自出现在它状态的那一段，卡片下面用小字写泳道名（和看板子任务卡片底部写父卡名一样）。打勾 = Done ↔ Backlog，和现在一样。泳道的增删、拖动只在桌面。

## 和 `board/level.ts` 的关系

`changeLevel` 的每个去处都以一块看板为范围（`BoardScope`：看板 Node、行、列、位置）。Sprint 框没有看板 Node，层级看图钉不看深度，所以 **不硬塞进 `changeLevel`**。做法：

- 只改画法的动作（卡片 ↔ 泳道、换顺序）在 `sprint/box.ts` 改框的列表，不碰树。
- 改树的动作放在 `sprint/subtasks.ts`，和已有的 `takeOutSubtask`、`nestInSprint` 在一起：新加「卡片进泳道」（移到泳道 Node 下、去图钉、`takeStatus`）。共用看板的小块：`takeStatus`（状态跟列）、`moveTopic` / `floatTopic`、`delete growSide`；一条板进来时去掉它的看板显示（`joinBoard` 的规则）也要共用，所以把 `joinBoard` 从 `level.ts` 导出。
- 能不能放的判断照 `canNestInSprint` / `placeOf` 的写法：Reference、隐藏、Note Box、图片 / 文件、Sprint 框、打开的看板都不行。
- 拖动用现成的 `BoardDrag`：行名作为可拖的东西（看板 `reorderLane` 的样子），泳道列作为放置区（看板 `laneDropAt` 的样子），停 0.5 秒用已有的 `nestTarget` / `nest`。

## 盲点检查

- **主分支（领域）本身被钉成卡片**：它变泳道没问题；但「泳道 → 子任务」会把整个领域移到一张卡下面，导图改动太大。保守做法：主分支在框里 **不能拖成子任务**（拖不亮），要改去导图里改。卡片 → 别的泳道也同样不收主分支。
- **列表里过时的 id**：泳道的 Node 被删、去掉图钉、移到另一张钉住的卡下面，它的 id 还在框的列表里。画的时候忽略不是本框卡片的 id（`foldedCards` 也是这么做的），下一次改动时顺手清掉。
- **同一个 Node 在两块地方**：它是看板上的卡也是 Sprint 泳道时，Sprint 的泳道不影响看板（不写 `formaTask.lane`）。反过来看板上把它变泳道也不影响 Sprint 框。
- **Ctrl+X / 撤销**：每次拖动或菜单是一次 `host.change`，框的列表和树在同一步里改，撤销一起回去。
- **视图漂移**：框的位置是左上角固定（M1），泳道让框变高也不移动左上角；拖进别的泳道导致导图重排时，照 R7a 的 viewport 规则不跳。
- **两个 Sprint 都开着**：泳道列表各框各记。卡片换到另一个 Sprint，旧框里的 id 变成过时的，照上一条处理。
- **子任务很多的卡变泳道**：框会变宽变高；有手动大小时照角落规则滚动，不改大小。
- **文件格式**：框 Node 多一个可选字段。按项目规则，碰到 .forma 格式的 PR 要合并卡片，不自动合并。
- **别的应用**：Jira 用「按 Story 分泳道」让父任务成一行、子任务成卡片；Jira 里子任务和普通任务互转是菜单里的 Convert，不是拖动。Linear 能按父 issue 分组，拖到另一组就改了父 issue。这里两样都做：菜单（Show as lane / Show as card）和拖动。

## 为什么不做「泳道拖出框」

看板的泳道拖出去（L2）是把一块看板的一部分变成另一块看板，是导图里的移动。Sprint 框里的泳道本来就是导图上的一个 Node，拖出框没有新的地方可去；想离开 Sprint 用 Remove from Sprint，想在导图上看它就双击（Open in map）。这和 Andrew 自己的猜测一致。

## 要 Andrew 选的（等 :50 那一轮）

**Q1：在 Sprint 框里把卡片变成泳道，导图要不要跟着动？**

- **A（推荐）：只换框里的画法。** 卡片变成一行，它的子任务成为这一行的卡片，导图和看板都不动。好处：随时可以变回去，不会意外改你的导图结构。
- **B：在导图里把它往上提一层。** 例：「搬家」原来在「生活 › 家」下面，变泳道后移到「生活」下面，和「家」并排（Sprint 框里的行仍按 A 那样画）。好处：「层级 = 树的深度」在 Sprint 和看板里说法一致。代价：每次变泳道都改导图，再变回卡片也不会自动移回原处。

泳道 → 子任务两种选法都会改导图（它确实变成了另一张卡的子任务）。

## PR 顺序（每步开工前要 go）

- **SL1 泳道的画法和菜单**（Sonnet 5.5 high）：框的泳道列表、Show as lane / Show as card、按行画、计数、End Sprint 带到下一个框、Copy、手机列表的小字泳道名。单元测试 + smoke（新 smoke 段「sprint lanes」）。框 Node 多一个字段，要合并卡片。
- **SL2 拖动**（Opus 5.5 high，拖动的规则多）：卡片 / 子任务拖到泳道列、泳道换顺序、泳道拖进格子、泳道停在卡片上变子任务、卡片在泳道之间和普通行之间移动。`sprint/subtasks.ts` 加函数，`joinBoard` 导出共用。smoke 用真实鼠标。

## 本设计自己定的（Deviations）

- 泳道记在框里，不写 Node 的 `formaTask.lane`：不明确的是要不要和看板共用标记；选了不共用，因为共用会让看板上的同一个 Node 意外变泳道。
- 主分支不能在框里拖成子任务：保守，避免一次拖动移动整个领域。
- 泳道不算一张卡，算它里面的卡（照看板）。
- End Sprint 时泳道整条一起走，到了下一个框仍是泳道：保守，保留 Andrew 自己排好的样子。
