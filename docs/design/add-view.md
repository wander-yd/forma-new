# Add view：同一份任务，旁边多一个样子

**状态：2026-12-23 设计已定；V1、V2 已合并（看不到变化），V3（Add view → Kanban）、V4（Add view → Gantt）和 V5（Add view → Daywheel）都做好了。** 第 7 节的问题 Andrew 已经选了，第 9 节的五步他也说了 go（2026-12-23）：在重构第 9 步合并以后开始，不用每步再问。
图是示意图，不是最后的样子。图的源文件在 [add-view/source](add-view/source/gen.cjs)。

## 1. 一句话

右键一个分支 → **Add view → Kanban**，旁边多一个 Kanban 框。导图里的分支不变，两边是**同一份任务**：在一边改成 Done，另一边也是 Done。

![Add view 的样子](add-view/main.png)

## 2. 现在已经有什么

看过代码以后，“同一份任务、几个样子”一半已经有了：

| 现在有的 | 怎么读任务 | 和 Add view 的关系 |
|---|---|---|
| **Turn into Kanban** | 分支**原地**变成看板，导图里的样子就看不到了 | 一次只有一个样子，正是这次要解决的 |
| **Sprint 框** | 框里的卡片都是住在导图别处的 Node；框有自己的 Display；删掉框，任务还在 | **已经是一个 view**。Add view 照它做，不另外发明 |
| **Reference** | 只是一个标记：这个 Node 是资料，不算任务 | 不是连接，和这次没关系 |
| **门（↘）** | 一个 Node 通到另一个文件，看板和 Sprint 框读得到门后面的任务 | view 照样读得到，不用另外做 |

[整体架构](../architecture.md) 第 2 和第 4 节写的就是“一份数据，几个 View”，所以这个功能和架构一致。和两条旧决定的关系：

- [map-levels.md](map-levels.md) 没有选“活的镜子”（方案 C），原因是跨文件要同时存两个文件、撤销要管两个文件。**同一个文件里没有这两个问题**：只有一份任务、一次保存、一个 Ctrl+Z。
- 12-14 决定“Note Box 和 Kanban 是转换，不是一棵树的两个样子”。那是说**笔记的文字**，仍然有效。Add view 只给有 Node 的分支用，笔记没有这个菜单。

## 3. 怎么用（桌面）

1. **右键一个分支 → Add view →** Kanban、Gantt、Daywheel box（只看这个分支）。后面两个等它们自己做好才出现。中心 Node 也可以，就是整张导图的 Kanban。
2. 框出现在分支旁边的空位，可以拖到任何地方、拉大拉小，和 Sprint 框一样。
3. 框头写 **Thesis · Kanban view**。点 Thesis 就跳到导图里的那个分支。分支改名，框头跟着变。
4. **共用的**：名字、状态、优先级、标签、时间、子任务、备注、前后顺序。**每个框自己的**：Display（Hide Done、显示哪些字段、分不分 lane）、大小、位置、哪些折起来。所以同一个分支可以有两个 Kanban 框：一个看全部，一个藏起 Done。
5. 在框里做的事和原地的看板一样：拖卡片换状态、打字改名、加卡片、右键菜单。加的新卡片就是 Thesis 下面的新 Node。菜单多一项 **Open in map**（Sprint 框已经有）。
6. 导图上的 Node 可以拖进框里，等于搬到 Thesis 下面。**从框里拖出来**第一版不做：任务本来就在导图上，拖出来是要搬走还是多一份，说不清楚。要搬就在导图上搬。
7. **删掉框**：只少一个样子，任务都在。**在框里删卡片**：导图里也删掉，按一次 Ctrl+Z 两边都回来（问题 1，已定）。
8. 导图里把 Thesis 折起来，框还是照样显示。这样导图很小，框很清楚。

**Turn into 和 Add view 都留着。** Turn into 是“这个分支换一个样子”，Add view 是“再多一个样子”。菜单上紧挨着。

## 4. 手机

![手机上的样子](add-view/phone.png)

照“手机 = 记录和看，桌面 = 整理”：框画成一张列表（和手机上现在的看板、Sprint 框一样），能打勾、能改状态。长按分支的菜单也有 Add view，是底部弹出的表，每行 48 px。

## 5. 五种样子用同一个做法

| 样子 | 原地（Turn into） | 旁边（Add view） | 备注 |
|---|---|---|---|
| **Kanban** | 已有 | 第一个做 | |
| **Gantt** | G1（已同意） | G1 之后 | 同一个画法，画的位置不同 |
| **Daywheel 框** | 没有 | B1 是看整张导图的；“只看这个分支”是同一个框多一个范围 | 天那一层：一天只有一份，几个框看到的是同一天 |
| **Sprint 框** | 没有 | 已有（Show Sprint） | 它的范围是一个 Sprint，不是一个分支，所以菜单不变，只是共用底下的规则 |
| **列表 / outline** | 没有 | 以后 | 另外有 [outline-view.md](outline-view.md) 的侧栏，先看那个够不够 |

## 6. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 同一件事在屏幕上有两份，进度和数量算两次 | Progress、搜索、Sprint 的数字变错 | 框本身不是任务，里面也不存任务，只记“看哪个 Node”。所有数字只走导图那一份。加测试：加一个框前后，每个数字都一样 |
| 中心 Node 的 Kanban 框也挂在中心 Node 下面 | 框把自己画成一张卡片 | “是不是一个框”只问一个地方，所有计算都跳过。现在 `isSprintBox` 在约 20 个文件里各问一次，先合成一个（V1） |
| 看板的代码把“画在哪里”和“看哪个 Node”当成同一个，一张卡片只记一个看板 | 原地的看板和旁边的框同时在，点一张，另一张乱掉 | 先分开（V2），看不到变化。这是最大的一步：`localboards.ts` 约 1,700 行 |
| 选中一张卡片，哪一份亮 | 按 Delete 或打字时不知道动的是哪一个 | 点的那一份是选中，另一份只画浅色的边。打字只在点的那一份里 |
| 搜索、Copy link、Open in map 找到一个 Node | 跳到框还是跳到导图？ | 永远跳到导图。那里是它的家 |
| 分支被删掉 | 框没有东西看 | 框留着，写 “Thesis was deleted”，加一个 Remove view。Ctrl+Z 以后自己回来。Trello 和 Miro 也是留下一句话，不是默默消失 |
| 分支被剪切再贴上 | 剪切保留 Node 的 id，框继续有效；**复制**得到新的 id，框仍然看原来那个 | 不用另外做，加测试 |
| 分支搬去自己的文件（变成门） | 任务到了另一个文件 | 框继续看这个门，读得到门后面的任务，和看板现在一样 |
| 分支变成一个笔记 | 没有 Node 了，只有文字 | 框写 “No tasks here”；变回分支就回来 |
| 复制、贴上这个框 | 多一份任务，还是多一个样子？ | V3：框不复制也不剪切（和 Sprint 框一样），要多一个就再 Add view 一次。分支被复制，框不跟着多一份 |
| 框很多，每次改动都重画 | 慢 | 和 Sprint 框一样，读到的没变就不重画（`keyOf`）；远看时画灰色的外形。测 2,000 个 Node、5 个框 |
| 两台设备同时改 | 合并文件时冲突 | 框只存“看哪个 Node”和 Display，任务只有一份，所以合并规则不变 |
| 还没更新的设备 | 不认识这个框 | 旧版本保留不认识的字段，框显示成一个空的浮动 Node。发版说明里提醒两边都更新 |

## 7. 你决定的（2026-12-23）

| # | 问题 | 决定 |
|---|---|---|
| 1 | 在旁边的框里删一张卡片：[两边一起删](add-view/delete-real.png)，还是[框里不能删](add-view/delete-no.png) | **已定（2026-12-23）：两边一起删**，和现在的 Kanban、Sprint 框一样，Ctrl+Z 能救回来 |

不另外问、照现有规则做的：每个框有自己的 Display（Sprint 框现在就是这样，Notion、Coda 也是）；第一版只在**同一个 Forma space** 里（协调者提的范围，你说了 go）。以后要放到别的 space，存法已经留了位置。

## 8. 存法（内部细节，线程自己定）

- 一个浮动 topic，挂在主图的根上：`formaView: { of: "<Node id>", as: "kanban" | "gantt" | "daywheel", width?, height?, display?: {…} }`。`display` 用 `formaKanban` 现有的那几个名字，只写和默认不同的。
- 以后跨文件：多一个可选的 `file`。现在读到有 `file` 的就写 “This view is in another Forma space”，不猜。
- 框的 `title` 就是分支的名字，分支改名时跟着改（`settleViews`，在同一步 undo 里）：旧版本看得懂，分支被删掉以后框也说得出是谁。框头的 “· Kanban view” 是画的，不存。
- 一个共用的判断 `isViewBox(t)`（Sprint 框、Daywheel 框、view 框都算），放在只计算的模块里。**V1 已做好**：`obsidian-plugin/src/viewbox.ts`，新的一种框在它的 `KINDS` 里加一项，任务计算就会跳过它；还要在 `floatKind`（`floating.ts`）里给它名字。屏幕上“这个 id 现在画成框了吗”问画出来的对象（`SpaceObjects.staysOut`），新的框要实现 `staysOut`。
- 看板拆成两样：**source**（看哪个 Node）和 **frame**（框的 id、Display、大小）。原地的看板两样是同一个 Node，view 框是两个。Gantt 从第一天就这样写（G1 已做好：`obsidian-plugin/src/gantt/open.ts` 的 `openGantts`，V4 在那里多给一对）。**V2 已做好**：`obsidian-plugin/src/board/frame.ts`（哪些看板开着、每个的 source 和 frame、一张卡片现在画在哪几个看板里），`mapview/localboards.ts` 里 `frame` 是框的 id，`source` 是任务的 id。
- **V3 已做好**：
  - 字段、放在哪里、看不到时写哪句话、改名：`src/board/branchview.ts`（只计算）；字段名和“是不是 view 框”：`src/viewkey.ts`。
  - 画框头：`src/board/boardname.ts`；没有东西看的框（“Thesis was deleted”、No tasks here、别的文件、不认识的样子）和菜单里的 Add view：`src/board/viewboxes.ts`。
  - 选中一个 Node，点的那一份是选中，别处画浅色的边（`pressedIn`；导图问画出来的对象 `pickedInside`）。
- V4、V5 从这里接着做：新的样子加进 `branchview.ts` 的 `ViewLook` 和 `LOOK_WORDS`（Gantt 还要在 `openGantts` 里多给一对 source 和 frame），`menuitems.ts` 的 `addViewItem` 就多一行；不认识的 `as` 现在写 “Update Forma to see this view”，框和字段都留着。
- 和原来写的不一样的地方，都选了保守的做法，在 [decisions.md](../decisions.md)（2026-12-24，V3）。
- Add view、改 Display、删框，都是一步 undo。
- **V4 已做好**（Add view → Gantt）：`formaView.as = "gantt"`，这个框自己的刻度在 `display.scale`（Months 是默认，不写）。`gantt/open.ts` 的 `openGantts` 多给每个 Gantt 框一对 frame → source；刻度读写用 `frameScale` / `setFrameScale`。一个 Node 可以同时是几个 Gantt 的一行、也在导图上：`mapview/gantts.ts` 记住最后在哪一份上按的（`pressedIn`），那一份是选中，别处是浅色的边。横条和原地的 Gantt 一样能拖（G2）。框里的行只能看：改字在导图上。
- V5 从这里接着做：新的样子加进 `ViewLook` 和 `LOOK_WORDS`，`menus.ts` 的 `viewItems` 里加上它。
- **V5 已做好**（Add view → Daywheel）：`formaView.as = "daywheel"`，大小在 `width` / `height`，Columns / Wheel 在 `display.look`。画和操作就是 Daywheel 框（`mapview/daywheelbox.ts`），多一行分支的名字；卡片只限这个分支（`planner/levels.ts` 的 `branchIds`，经 `LevelHooks.read().only`）。一天的小时还是那一天的，几个框看到的一样。电脑和手机都有这个菜单（B4 已合并，手机的框是一张列表，大小和电脑上一样）；iPhone、iPad 上没有（和 Daywheel 框一样，是普通 Node）。选了保守做法的地方在 [decisions.md](../decisions.md)（2026-12-24，V5）。

## 9. 分步计划（已同意，五步都做）

| 步 | 做什么 | 你看得到 | 模型 | 合并 |
|---|---|---|---|---|
| **V1** | “是不是一个框”合成一个判断 | 看不到 | Sonnet 5.6 high | 自己合并 |
| **V2** | 看板把“看哪个 Node”和“画在哪里”分开，一张卡片可以画在几个地方 | 看不到 | Opus 5.6 high | 自己合并 |
| **V3** | Add view → Kanban，桌面和手机，删框、找不到分支时的样子 | 旁边多一个 Kanban | Opus 5.6 high | 合并卡（新字段） |
| **V4** | Add view → Gantt | 旁边多一个 Gantt | Sonnet 5.6 high | 自己合并 |
| **V5** | Add view → Daywheel box，只看这个分支 | 只看 Thesis 的年、季、月、周 | Sonnet 5.6 high | 自己合并 |

### 和已经同意的十步的关系

[时间层级的十步](planner-levels.md#11-分步计划已同意按顺序做)内容和顺序都不变，只有两个小地方：

1. **V1 放在 B1 前面。** Daywheel 框也是一个框；先有共用的判断，B1 就不用再去约 20 个文件各加一行。
2. **G1 从一开始就把“看哪个分支”和“画在哪里”分开写。** 多花很少时间，V4 就变成很小的一步。

顺序：V1 → A1 → A2 和 B1 … 照原来的；V2、V3 不等它们，可以和 A1、A2 同时做；V4 在 G1 后，V5 在 B2 后。全部都在重构第 9 步合并以后。

## 10. 别的 App 怎么做（REA，2026-12-23，只写读到的）

| App | 读到的 | 我们拿什么 |
|---|---|---|
| **Notion**（linked database） | 内容改了，原来那个也改；view、filter、sort、group 只属于这一个，不影响原来的（[指南](https://www.notion.com/help/guides/using-linked-databases)、[帮助](https://www.notion.com/help/data-sources-and-linked-databases)）。在里面删一页会怎样：这两页没写 | 内容共用，Display 各自的 |
| **Coda**（connected table view） | 一个 view 里的改动，原来的表和其他 view 都跟着变；每个 view 可以有不同的 filter（[帮助](https://help.coda.io/hc/en-us/articles/39555897467021-Create-connected-table-views)）。删一行：没有直接写 | 同上 |
| **Trello**（mirror card） | 两边实时同步；**在镜子上不能删卡片，要去原来那张删**；拿走镜子不影响原来的；原来的被 archive，镜子留着并写一句话（[帮助](https://support.atlassian.com/trello/docs/mirroring-cards/)） | “框里不能删”就是它的做法，问过了，没有选；找不到时留一句话 |
| **Miro**（synced copy） | 副本只能看，要改就去改原来的；位置和大小是自己的；原来的被删，副本留着并写明（[帮助](https://help.miro.com/hc/en-us/articles/21211471744018-Synced-copies)） | 不学“只能看”：我们要两边都能改 |

Workflowy、Logseq、MindManager 的做法在 [map-levels.md](map-levels.md)，没有重查。
