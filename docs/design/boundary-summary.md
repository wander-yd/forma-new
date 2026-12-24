# Boundary 和 Summary：框住 Node、note box、看板

**状态（2026-12-24）：用法已定；B1（框和 Summary 跟着对的 Node）、B2（画出树里的框，能建、写名字、拖、改范围）、B3（Summary，搜索和大纲）、B4（自由的框）、B5（折起、颜色、Fit to contents、Boundary here）和 B6（Move to its own file、Copy as outline、看板来回）做好了：六步全部做完。** 三个用法问题你都答了（第 8 节），正文按答案写。六步都有 go，按顺序做（B1 → B6），等重构第 8 步和第 9 步都合并后开始。

> 仓库里的这份是正本。相关：[page-space.md](page-space.md)（新的 space 是页面，东西都自由放）、[top-bar-display.md](top-bar-display.md)（Hide Done）、[kanban-notebox-roundtrip.md](kanban-notebox-roundtrip.md)（变成 note box 再变回来）、[map-levels.md](map-levels.md)（门）。读的代码：`main` 6d1850a。图是真的 Forma 画面加上画上去的框，源文件在 `boundary-summary/source/`。

![三样东西](boundary-summary/desktop.png)

## 1. 一句话

选中几样东西，右键 → **Boundary**，它们外面就有一个能写名字的框。选中的是一棵树里的 Node，框贴着它们走；选中的是自由放的东西（note box、图片、看板、Sprint 框、整棵树），框是一块有自己大小的地方，能拖进拖出。**Summary** 只给树里的 Node：旁边一个括号，加一个写结论的 Node。

XMind 也是这样分的：Boundary 和 Summary 给树，另外有 **Zone** 给自由的 topic。Obsidian Canvas 的 group 就是第二种。

## 2. 现在有什么

- 从 XMind 打开的文件带着 boundary 和 summary，Forma 一直原样留着，但**不画，也找不到**：搜索和大纲只看普通的子 Node，summary 里的字搜不到。
- 它们记的是“第几个到第几个”。Forma 今天在前面加一个或换顺序时**不会改这个数字**，所以旧文件里的框可能已经指错了。XMind 自己排序后也有同样的问题（第 10 节）。
- 有 boundary 或 summary 的 Node，今天不能 Move to its own file，菜单里直接没有这一项，也没说为什么。

## 3. 树里的 Boundary

| 做什么 | 会怎样 |
|---|---|
| 选中同一个 Node 下面相邻的几个 → Boundary | 一个框，包住它们和它们下面的全部 |
| 选中的不相邻，或者在不同分支 | 每一段各一个框（XMind 对不同分支也是各一个） |
| 只选一个 Node | 框住它和它下面的全部 |
| 写名字 | 建好就能打字；以后双击名字，或者选中框按空格。可以没有名字 |
| 在框里的 Node 上按 Enter | 新的在框里，最后一个后面也是。不要它就拖出去 |
| 拖一个 Node 进框 / 出框 | 看放手时指针在框里还是框外。框外就离开，框里的顺序照拖的位置 |
| 拖框的上边或下边 | 多框一个或少框一个。选中框时才出现把手 |
| 拖框的边或名字 | 整段 Node 一起搬，框跟着走 |
| 里面全部删掉或搬走 | 框也没了，Ctrl+Z 回来 |
| 选中框按 Delete | **只删框，Node 都留着** |

- 颜色跟着框里第一个 Node 的分支。框里可以再有框。
- 中心 Node 不能有框。中心 Node 的分支分在左右两边时，左右各画一块，名字只写一次。
- 框需要地方：上面留一行名字，四周留一点空，旁边的 Node 会让开。

![拖进拖出](boundary-summary/drag.png)

## 4. Summary

- 选中相邻的几个 → **Summary**：外侧一个括号，加一个 Node，直接打字。它是真的 Node，Tab 可以往下加，能放链接和图片。往左长的分支，括号在左边。
- 括号的范围和框一样改：拖上下两头，拖 Node 进出。
- **它不是任务**：没有状态，不算进度，不会变成看板的卡片，也不进 Sprint。它是结论，不是要做的事。
- 括起来的 Node 全部没了时，**写的字不丢**：summary 变成那里的一个普通 Node。整段一起搬，就一起走。
- 把 summary 自己拖到别处，它变成普通 Node，括号消失。
- 一段 Node 可以同时有框和 summary。

## 5. 自由的框（note box、图片、看板、整棵树）

![框的两种做法](boundary-summary/choice-size.png)

框有自己的大小（问题 1）：

| 做什么 | 会怎样 |
|---|---|
| 选中几样自由的东西 → Boundary | 框正好包住它们，多一圈空 |
| 空白处右键 → Boundary here | 一个空框，先画地方再放东西 |
| 拖框的边或名字 | 里面的全部一起走，一步 Ctrl+Z |
| 在框里面的空白处按住拖 | 和平时的空白一样：框选、双击新建 note（新的 note 就在框里） |
| 拖四个角 | 改大小。盖到了别的东西，那个东西就算在里面；缩到不包住，就算出去 |
| 拖东西进来 / 出去 | 框变亮就是会进去 |
| note 越写越长 | 框自己变大，不让字跑出去。**不会自己变小**，右键 → Fit to contents |
| 选中框按 Delete | 只删框，里面的都留着 |
| 选中框 Ctrl+C / Ctrl+X | 框和里面的一起 |

- **算不算在里面，看东西的位置，不另外记名单**。看起来在框里，就是在框里。
- 框可以放进框；一样东西在两个框里时，算小的那个，搬大的也会带着小的。
- 颜色：灰色，右键可以换成分支的 6 种颜色之一。
- 整棵树可以在框里，但树里的一个 Node 不行，那是第 3 节的框。混着选时，两种各做各的。

### 折起

![折起来](boundary-summary/folded.png)

点名字旁边的 ▾，框收成一条，写着里面有几样。别的东西不移动，打开就回到原样。搜索或链接跳进去时自动打开。Canvas 没有这个，用户一直在要；XMind 的 Zone 有。

## 6. 和别的功能一起时

| 情况 | 会怎样 |
|---|---|
| **折起上面的 Node** | 框和 summary 跟着藏起。只折起框里的一个 Node，框变小 |
| **Hide Done、筛选** | 树里的框只包看得见的；全部藏起时框也不画。summary 只要还有一个看得见就留着。自由的框永远留着，大小不变 |
| **只看一个分支** | 看得见的框照画；你看的那个 Node 自己外面的框不画 |
| **Turn into Kanban** | 看板里不画框和 summary（问题 2）。文件里留着，变回导图就回来；中间拖过顺序也认得原来的 Node |
| **看板里的卡片** | 看板本身可以放进自由的框。框里面的几张卡片不另外框，看板已经有 Lane 做这件事 |
| **Turn into note box** | 文字里没有框。变回导图时，还在的那几行重新框起来；summary 的字也回来（今天已经保留，但是按数字，改过行数就会错） |
| **Copy as outline** | 框的名字不写；summary 写成一行，不丢字 |
| **搜索、大纲** | 框的名字和 summary 都搜得到。大纲里 summary 排在它括的最后一个后面，自由的框是一行，里面的缩进在下面 |
| **Move to its own file** | 不再挡住：里面的框和 summary 一起走。直接框在搬走的那一层上的框，在新页面里变成自由的框；那一层有 summary 时，先告诉你为什么不能搬 |
| **Gantt、时间、标签、状态** | 框没有这些。要给一批 Node 同一个标签，用标签 |
| **两台设备同时改** | Node 的改动照旧合并；同一个框两边都改了，后改的算 |

## 7. 手机（竖屏）

![手机](boundary-summary/phone.png)

- 长按进多选，点几个 → ⋮ → Boundary 或 Summary。
- 点名字或边选中框（可以点的范围 44 px，名字空着时也留一块能点的地方）；选中后拖圆把手改范围。
- 手指在框里面滑动是移动画面，不会拖走框；要搬框，先点选它再拖名字。
- 没有名字的框也要选得到：Obsidian 的 iPhone 版就坏在这里（第 10 节）。

## 8. 你决定的（2026-12-23）

| # | 问题 | 你选的 |
|---|---|---|
| 1 | 自由的框：**有自己的大小**（像 Canvas 和 Zone），还是**紧贴里面的东西**（像树里的框） | **有自己的大小。**能留空位，拖出去也清楚：放在框外就是出去 |
| 2 | 变成看板时，框在卡片上要不要看得见：**不显示**，还是**卡片上写框的名字** | **不显示。**看板已经有 Lane 和标签，多一个标签更挤 |
| 3 | 叫什么：两种都叫 **Boundary**，还是自由的那种叫 **Frame** | **都叫 Boundary**，少记一个词。Group 不用：12-11 已定它只用在 Group By |

![看板里显示不显示](boundary-summary/choice-board.png)

## 9. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 加、删、搬、排序的地方有二十多处，漏改一处框就指错 | 框跑到别的 Node 外面 | 不在每一处改。每次编辑都经过 `ViewHost.apply`，在那里比较前后，用 id 找回同一批 Node（和 `preserveFloatingPositions` 同一个位置）。撤销是整份快照，不用另外处理 |
| 不经过那里的改动：合并、写到门后面的文件、快速记录 | 同上 | 框里除了数字也存 Node 的 id，读的时候 id 说了算 |
| 旧的 XMind 文件突然多出框 | 可能框错（第 2 节） | 没有 id 的按数字画；第一次改的时候存 id。发版说明写清楚。指到不存在的就不画，也不删 |
| 自由的框是一个浮动 Node，而 `isSprintBox` 这种“它不是普通 Node”的检查散在约 20 个文件 | 漏一处，框会被当成任务、放进看板、数进搜索 | 先写一个测试，把一个框放进每一个读浮动 Node 的函数；`FloatKind` 多一种 `frame` |
| 框比里面的东西大，挡住点击和框选 | 点不到里面的 note | 永远画在最底下；只有边和名字接指针；框选时要整个框都在里面才算选中它 |
| 粘贴和新东西会自动避开已有的（`placeClear`） | 粘到框里会被推到框外 | 框不算障碍物，框里面的东西才算 |
| 页面上，树太靠边时画的位置和存的位置不同（`keepOnPage`） | 看起来在框外，算在框里 | 用看得见的位置（`drawnPlace`） |
| 搬一个框压到别的 note 上 | 那个 note 变成在里面，下次跟着走 | 搬的时候会被带进去的 note 先亮起来；Ctrl+Z 撤回 |
| 框要占地方，很多层套在一起 | 导图变高 | 最多加名字一行加 9 px；量过再定。2,000 个 Node 加 100 个框，重画不超过现在的 10 % |
| 增量重画、只画屏幕上的、缩很小时的画布 | 框残留或不见 | 框有自己的钥匙（`keyOf`），屏幕范围按框的外缘算，缩小时画在同一张画布上；每次重画和整张重画比对的检查（I1）也看框 |
| 还没更新的设备 | 旧版本把自由的框画成一个普通的浮动 Node，里面的东西都在 | 和 Sprint 框当初一样；提醒两边都更新 |
| summary 在 `children.summary`，不在普通子 Node 里 | 键盘方向键、选择、拖动、搜索都走不到它 | 布局把它放进同一份方块清单，标上 `summaryOf`；`parentOf` 今天只认 `attached` 和 `detached`，要教它认 `summary`，用到它的操作逐个加测试 |

## 10. 别的 App 怎么做（REA，2026-12-23，只写读到的）

| App | 读到的 | 我们拿什么 |
|---|---|---|
| **XMind Boundary** | 选一个或几个 topic，同一分支的归进同一个框，不同分支各一个；中心 topic 不行；双击写字；拖上下边改范围；Delete 删框（[说明](https://xmind.com/user-guide/boundary-new)）。旧版明写不同父 topic 的不能在一个框里（[旧说明](https://xmind-help.github.io/en/boundary.html)）。排序后框留在原来的位置，框到别的 topic（[用户的报告](https://support.xmind.net/hc/zh-cn/community/posts/360050338211-XMind-Pro-8-boundary-sort-creates-unexpected-result)，没有回复） | 做法一样；认 Node，不认位置 |
| **XMind Summary** | summary topic 能打字，能加下一层，拖蓝边改范围（[说明](https://xmind.com/user-guide/summary-new)）。2019 年有人抱怨：在最后加一个，会进到括号里，想改范围改不了（[帖子](https://support.xmind.net/hc/zh-cn/community/posts/360055878771-Problem-Request-Summary-Function-ability-to-edit-the-range-contained-in-the-summary)） | 一样；进出都能拖 |
| **XMind Zone** | 只装浮动 topic 和它下面的；整块搬；能改大小，也有自动大小，手动改了就关掉自动；能折成只剩标题；能重叠；Remove Zone 只去框，Clear Content 只清里面（[说明](https://xmind.com/user-guide/zone)）。2015 年就有人想要一个框住几个浮动 topic（[讨论](https://groups.google.com/g/xmind/c/UXaWd0x8-N8)） | 第 5 节几乎全部，包括折起 |
| **Obsidian Canvas** | 右键 Create group，双击改名；手机说明写明搬 group 卡片一起走（[帮助](https://obsidian.md/help/plugins/canvas)）。文件格式里 group 只有位置、大小、名字、颜色，没有成员名单（[JSON Canvas](https://docsearch.algolia.com/mcp/docs/repo/obsidianmd/jsoncanvas)）。用户的抱怨：只有点名字才能搬（[帖子](https://forum.obsidian.md/t/canvas-group-menu-selection/49918)）；不会自动变大（[帖子](https://forum.obsidian.md/t/canvas-groups-automatic-resizing/54229)）；不能折（[帖子](https://forum.obsidian.md/t/canvas-collapsable-groups/49542)）；iPhone 上名字删空后选不到（[帖子](https://forum.obsidian.md/t/ios-canvas-group-with-empty-name-cant-be-renamed-or-selected-moved-via-its-border/119732.md)） | 按位置算在里面；边也能搬、会变大、能折、空名字也选得到 |
| **FigJam Section** | 框一起搬；拖进来、把框盖上去、改大小都算进去；Delete 连里面一起删，Ctrl+Backspace 只删框（[帮助](https://help.figma.com/hc/en-us/articles/4939765379351)） | 进出的规则一样；删除选安全的：只删框 |
| **iThoughts** | 分成 boundary（一个 topic 和它下面全部，新加的自动进去）和 group（几个不相关的，不能加减，只能重做）（[说明](https://www.toketaware.com/ithoughts-howto-boundaries-and-groups)） | group 不能加减正是问题 1 选 B 时要避开的 |

没查到：XMind 的 boundary 遇到折起、筛选、删光时怎样；选了不相邻的几个时怎样；中心 topic 左右两边都有时怎样。这些是我定的。没有打开 XMind 实测。

## 11. 存法（内部细节，线程自己定）

- **树里的框**：用文件里已经有的 XMind 写法，放在父 Node 上，`boundaries: [{ id, range: "(0,1)", title? }]`；框一个 Node 是它自己身上的 `range: "master"`。加一个 `formaIds: [...]`（框住的子 Node 的 id），以它为准，`range` 每次一起更新，XMind 仍然读得懂。
- **Summary**：`summaries: [{ id, range, topicId, formaIds }]` 加 `children.summary`，同样的规则。
- **自由的框**：中心 Node 下的一个浮动 topic，`title` 是名字，`position` 是左上角，`formaFrame: { width, height, color?, folded? }`。里面有什么不存，算出来。
- 新模块 `src/spans.ts`（只计算）：读、修、前后对照、建、删、拖进拖出。`src/frame.ts`（只计算）：谁在框里、包住、变大。自由的框和树里的框一起画在最底层，不是 `SpaceObject`（原来打算是，第 16 节说为什么）。
- `materialize`（粘贴）要把 `formaIds` 换成新 id；`keep.ts` 收起和放回时用 id，不用数字。

## 12. 分步计划（2026-12-23 全部 go，先框 Node）

| 步 | 做什么 | 你看得到 | 模型 | 合并 |
|---|---|---|---|---|
| **B1** | `spans.ts`：认 id、每次编辑后对好、粘贴和 note box 来回都对 | 看不到 | Opus 5.6 high | 合并卡（新字段） |
| **B2** | 画树里的框，建、写名字、删、拖进拖出、改范围，手机 | 能框 Node | Opus 5.6 high | 自己合并 |
| **B3** | Summary：括号、Node、键盘、搜索和大纲 | 能写摘要 | Opus 5.6 high | 自己合并 |
| **B4** | 自由的框：建、搬、改大小、拖进拖出、自动变大，手机 | 能框 note box 和看板 | Opus 5.6 high | 合并卡（新字段） |
| **B5** | 折起、颜色、Fit to contents、Boundary here，大纲缩进 | 能折 | Sonnet 5.6 high | 合并卡（新字段） |
| **B6** | Move to its own file、Copy as outline、看板来回的收尾 | 不再挡住 | Sonnet 5.6 high | 合并卡（写文件） |

**顺序：** B1 → B2 → B3，然后 B4 → B5 → B6。B4 不靠前三步，但你选了先框 Node。B2 和 B4 都改画图和拖动的代码，不要同时跑，也要等重构第 8 步（菜单表）和第 9 步（拆 `mapscreen.ts`）合并后再开工，免得同一处改两次。

## 13. B1 做成什么样

- `src/spans.ts` 管全部规则。每次编辑（画面里的 `ViewHost.apply`，和写到别的文件的 `MapStore.edit`）做完后都调用 `settleSpans(root, before)`，在同一个撤销步骤里。编辑自己知道得更清楚时先说一声：`keepSpans`（改之前）、`joinSpans`（在它旁边新建）、`movingSpans`（拖动的前后）。
- `formaIds` 以外的情况：没有碰过的 Node 一直在框里；放进框中间的在框里；整段搬到别的 Node 下，框跟着走；一个不剩，框就去掉，Summary 写的字变成原处的一个普通 Node。
- 从没编辑过的文件不会被改写；第一次编辑时才写上 `formaIds`。

## 14. B2 做成什么样

- **建**：右键 → Boundary（在 Add view 下面），手机在 ⋮ 里；命令 “Boundary around selected”，没有默认快捷键。建好就能打字，Enter 或点别处保存，Esc 保留原来的名字。建和写名字是两个撤销步骤。
- **选中**：点名字或边。点框里的空白不算点到框，所以里面的 Node 跟以前一样好按。框和 Node 不会同时选中。选中后：空格、F2 或双击名字改名，Delete 只去掉框，方向键进到第一个 Node，Esc 取消。右键有 Rename 和 Remove boundary。
- **改范围**：选中的框在外侧上下各有一个圆点，拖它时虚线显示会框到哪里，过了下一个 Node 的一半才算进去，至少留一个。
- **拖**：Node 放手时指针在框里就进框，在框外就出框，拖的时候会亮出要进的那个框。抓着名字或边拖，整段一起走。
- **手机**：选中后上面有 Rename / Remove boundary。手指在框上滑动是移动地图；只有抓着选中的框的名字才是拖整段。名字和圆点至少 44 px 好按。
- **看板、Hide Done、只看一支、折起**：按第 6 节。框的颜色跟着第一个看得到的 Node 的分支。
- 代码：位置和大小 `src/treeframes.ts`（只计算），画 `space/framedraw.ts`，手势后面的动作 `space/boundaries.ts`，布局在 `layoutTree` 里给框留位置。给 Node 加框不会让主分支换边。
- 速度：约 2,000 个 Node 的地图，改一次约 9 ms；加了 100 个框约 12 ms（目标 20 ms 以内）。没有框时多出来的计算约 0.1 ms。

## 15. B3 做成什么样

- **建**：选中相邻的几个 Node，右键 → Summary（在 Boundary 下面），手机在 ⋮ 里；命令 “Summary of selected”，没有默认快捷键。写着 “Summary” 的 Node 马上可以打字，建和打字是两个撤销步骤。选的不相邻时一段一个，打第一个的字。同一段已经有 summary 时只是选中它。
- **它是真的 Node**：Tab 加下级，能放链接、图片、标签，能折起，能搜到。**不是任务**，它下面的也不是：没有状态、优先级、When、Sprint、进度，不能变成看板、Gantt、note box、门，也没有 Add view。检查只有一处：`underReference`（`board/model.ts`）和 `inSummary`（`xmind.ts`）。
- **括号**：选中 summary 的 Node 时，括号上下两头有圆点，拖它改范围，规则和框一样。点括号等于点它的 Node，右键也是那个 Node 的菜单。手机上深色菜单会让开括号，两个圆点都碰得到。
- **拖**：Node 放进这一段里就算进去，拖出去就不算；放在 summary 的 Node 上就成为它的下级。把 summary 自己拖走，它变成普通 Node，括号去掉。
- **方向键**：从 summary 往里是它括的第一个 Node，往外是它的下级；从没有下级的 Node 往外是括着它的 summary。
- **搜索和大纲**：框的名字和 summary 都搜得到，点框的名字会去到框里第一个 Node。大纲里 summary 排在它括的最后一个后面（框没有自己的一行，它只是围着几行）。指向 summary 的链接、反向链接、附件“还在用”的检查也看得到它。
- **Hide Done、只看一支、折起**：按第 6 节。搜索或链接跳到藏起来的 summary 时，它括的第一个 Node 会一起出现。
- 代码：括号也是 `src/treeframes.ts` 里的一种框（`sum`），画在 `space/framedraw.ts`；它的 Node 由 `layout.ts` 的 `placeSummaries` 放，方块上有 `sum`，`parentId` 是空的，问“挂在谁下面”要用 `hangsFrom`。按阅读顺序列出子 Node 用 `inReading`（`spans.ts`）。
- 存的东西没有新字段：还是 XMind 的 `summaries` 和 `children.summary`，加 B1 的 `formaIds`。

## 16. B4 做成什么样

- **建**：选中自由放的东西（note box、图片、文件、看板、整棵树、Gantt、Sprint 框、Daywheel 框、Add view 的框、有 `.md` 文件的 note box，或别的框），右键 → Boundary，手机在 ⋮ 里。只选一个也可以。同样几样东西已经有框时，只是选中那个框。树里的 Node 一起选了，它们另外有自己的框，同一个撤销步骤。
- **选中**：点名字或边（手机 44 px，没有名字也一样）。它和 Node 一起算在选中的东西里，所以可以和别的一起多选、一起搬；全选会选到它，框选要整个框都在里面。右键：Rename、Cut、Copy、Duplicate、Remove boundary。
- **搬**：抓着边或名字，里面的一起走，包括被 Hide Done 藏起来的和里面的小框。手机先点选它，再抓它的边或名字。和树里的 Node 一起选中时，抓那个 Node 只搬 Node，框留着。
- **谁在里面**：看得见的样子有一半以上在框里就算，算进最小的那个框。整棵树看它连同下面全部占的地方。
- **自己变大**：里面的东西变大（打字、加卡片、加下级），框跟着变大，打字时马上看得到；存的时候和那次改动是同一个撤销步骤。只有改到框里的东西才会存；只看一支时改了框里的树，框也会跟着存大。打开、看（Hide Done、只看一支）、换了字体、图片晚一点才载入，都不会改文件。变大后盖到旁边的东西，那个东西就算在里面。
- **复制**：框和里面的一起，贴出来位置关系不变，里面的树长在原来那一边（贴到中心 Node 的另一边也一样）；贴进一个 Node 下面时，只贴里面的东西。Ctrl+D 的那份排在原来的框下面，那里有别的东西就再往下，不会把它框进去。和树里的 Node 一起复制时，那些 Node 排在贴出来的框下面。文字版（贴到别的 App）只有里面的字，没有框的名字。
- **页面**：框不会被搬到标题上面或左边外面；快速记录的新 Node 排在框的下面，不会掉进框里。Turn into page 和变回导图时，框和里面的东西保持原来的相对位置，树长在原来那一边。Bring back into this map 时，那一页的树照旧变成分支：只框着树的框，变成围着这些分支、同名的 Boundary；里面还有 note 或图片的框，自己也浮着过来。
- 代码：规则 `src/frame.ts`、认框 `src/framekey.ts`（都只计算），地图上的 `space/freeframes.ts`；选中、名字、拉角还是 `space/boundaries.ts`，搬动在 `space/nodedrag.ts`。它不在方块清单（`boxes`）里，因为那份清单的每一项都会挡住点击、当放手的目标、算成避让的障碍；它放在 `drawing.frames.frames` 最前面，标着 `free`，所以永远在最底下，也用同一套增量重画和检查。`isViewBox` 认得它，所以不是任务、不是分支、没有状态。
- 测试：`frame.test.ts`（规则，加 1,500 张随机的图），`framereaders.test.ts`（同一份文件有框和没有框，每个读浮动 Node 的函数答案要一样），`space/freeframes.test.ts`（真的手势和撤销），`smoke/free-frames.mjs`（真的鼠标和手指）。
- 速度：约 2,000 个 Node 加 200 个 note，重画约 9 ms；再加 100 个自由的框约 10 ms，改一次从约 14 ms 到 15 ms。没有框时只多看一眼有没有框。

## 17. B5 做成什么样

- **折起**：点名字前面的 ▾（手机 44 px），或右键 / ⋮ → Fold，或选中框按 `/`。框收成一条：原来的左上角和宽度，左边 ▸ 和名字，右边写直接在里面的有几样。里面的东西和它们下面的都藏起，别的东西一样也不动。再点 ▸（或 Unfold）就回到原样。折起和打开各是一个撤销步骤，存进文件，另一台设备也是折起的。
- **折起时**：框不能改大小，也不会自己变大。拖那一条，藏着的东西一起走。复制、Duplicate、剪切会带上藏着的东西，出来的也是折起的。Delete 只删框，里面的东西重新出现。放在藏起来的地方的新东西看得见，不算在框里。
- **自动打开**：搜索、链接、反向链接、大纲跳到藏起来的东西时，挡着它的框自动打开。
- **颜色**：右键 / ⋮ → Colour：Grey（默认）和 6 种分支颜色。线、底色和名字一起变。选了几个框时一起换。
- **Fit to contents**：框缩到刚好包住里面的东西，多一圈空。空框和折起的框没有这一项；已经刚好时也没有。
- **Boundary here**：空白处右键（手机：点一下空白，在弹出的那条里）→ 在点的地方放一个空框，马上写名字。只看一支时不能建，会提示先 Show all branches。
- **手机**：框上面那条菜单多了 ⋮（Fold、Colour、Fit to contents 在里面）；窄的手机上那条菜单分两行。
- **大纲**：框是一行，里面的东西缩进在它下面，框里的框再缩一层；圆点是框的颜色。
- 存的东西：`formaFrame` 里多两个可选字段：`color`（分支颜色的序号）和 `folded`（折起时里面东西的 id 名单）。旧版本的 Forma 不认它们，会把框画成打开的灰框，东西都在。
- 代码：`frame.ts`（`heldBy`、`foldedAway`、`foldedOver`、`layFrames` 的 `holds`），`space/freeframes.ts`（`fold`、`open`、`fit`、`colour`、`addAt`），箭头画在 `space/framedraw.ts`、点哪里在 `treeframes.ts`。藏起的东西在 `render.ts` 排好版之后从画的清单里拿掉，所以别的东西不会移动。

## 18. B6 做成什么样

- **Move to its own file**：有框的 Node 现在可以搬了。搬走那一层上的框，在新页面里变成围着同样几棵树的自由框，名字不变；更深处的框和 summary 跟着它们的 Node 走。框住 Node 自己的框留在原处（门上）。
- **不能搬的两种情况**（菜单里照样有这一项，点了会说为什么，什么都不动）：这一层有 Summary（页面上没有它的位置，先把它拖走或删掉）；这一层有两个互相交叉、或者框着同样几样的框（页面上分不开，先删一个）。
- **Bring back into this map**：围着树的自由框变回 Boundary（B4 已经会）。现在谁在框里按屏幕实际排出的大小算，不再靠估。
- **Copy as outline**：summary 写成一行，排在它括的最后一个后面，下级缩进；它括的 Node 全被选中时也带上它。框的名字不写。
- **看板来回**：不用改代码，加了测试：在看板里换 Lane 顺序、换卡片顺序、跨 Lane 搬卡片，变回导图后框和 summary 还在原来的 Node 上。
- 代码：`doormove.ts`（`moveRefusal`、`framePage`、`Sizes`），`paste.ts`（`outlineText`）。存的东西没有新字段：用的是 B4 的 `formaFrame`。

## Deviations（小的不清楚，我选了保守的）

- B6：XMind 给 boundary 存的样式在搬到新页面时不带过去（名字带过去）；Forma 本来就不画这些样式。
- B6：自由框没有分支颜色的要求，新页面上的框是灰色的。
- B6：Make it a door to a file… 遇到有框或 summary 的分支，和以前一样：分支留在门下面，不搬。
- B6：两个框互相交叉、或框着同样几样时不搬（不然回来时会少一个）。
- B6：“summary 不丢字”只做在 Copy as outline；Ctrl+C 贴到别的 App 的纯文字照旧，不写 summary。
- B5：第 5 节说“看位置，不另外记名单”。折起是唯一的例外：藏起来的东西和一样位置上的别的东西分不开，所以折起时记下里面东西的 id。打开后名单删掉，又回到只看位置。名单里的东西被别的设备搬到远处时，它重新看得见。
- B5：折起时，拖东西到那一条上不会放进去；放进藏起来的地方的东西也不收进框。
- B5：折起前，先把里面东西现在看到的位置存下来，存的框也长到包住它们，打开后和折起前一样。
- B5：那一条上的数字只数直接在里面的东西（里面的小框算一样）。
- B5：只看一支时不藏东西；Ctrl+A、Delete 不会碰到藏起来的东西。
- B5：跳转自动打开框，是一个单独的撤销步骤。
- B5：围着一个折起的框做 Boundary，或对外面的框用 Fit to contents 时，按里面那个框打开时的大小算，打开后还在里面（所以外框下面会空出一块）。
- B5：Colour 和 Fold 只给自由的框；树里的 Boundary 还是跟分支的颜色。

- B4：框里有 Sprint 框、Daywheel 框或 Add view 的框时，搬框会带着它们，复制不会（它们本来就不能复制）。
- B4：框不能单独看（Show this only），也不在 Level 那一行和路径的列表里：它不是一层。只看一支时不画自由的框。小地图里也不画。
- B4：框和别的东西一起选中时，上面的按钮和右键菜单是给别的东西的；Delete 删掉选中的东西和框，框里没选中的留着。
- B4：树里的 Node 贴着框放手，看它放下的位置算不算在框里，不看指针。
- B4：用上下方向键在自由放的东西之间走时，会跳过框。
- B4：框和别的东西一起选中时（框选、Ctrl+点），按钮和按键是给别的东西的，不管先选哪个。
- B4：框里的看板变高或变矮时，左上角不动，框只在下面长；看板的新位置也存进文件（框外的看板照旧只在这次打开时保持；一旦被框住，就按看到的位置存）。
- B4：复制出来的框不会落在别的框上，空的框也不会（不然两个框会互相装进去）；贴上时可以落在一个更大的框里。
- B4：Bring back 时那个文件没有打开，树有多大是估的，再用地图上同一条规则（一半以上在框里）决定谁在框里。
- B4：Bring back 时两个框围着同样的几棵树，只留一个 Boundary，名字写成 “Trip / Day 1”；框里有图片或 note 时，框自己也过来。
- B4：文件开着时，从别处（总图的 Sprint 框、Quick capture）改了框里的东西，框变大也会存；文件没打开时量不到大小，框不变，下次改框里的东西时才跟上。
- B4：开着 Hide Done 或筛选时，框也按整棵树的大小存（藏起来的 Node 也算），所以框里可能看到空的地方。
- B4：在框里的 note 打字变长时，一直留在自己的框里，框跟着变大；旁边一样大或更小的框（例如刚复制出来、排在下面的那个）
  不会把它抢走。文件重新打开时没有“之前在哪里”可以看，就先找装得下它八成以上的最小的框，再找装得下一半的。
- B4：手机上，框的名字和左上角的把手挨着：碰到圆点是拉大小，碰到名字是搬框或改名。按角时滑了几个像素不算拉。
- B4：选中的东西里有一个已经在别的框里、别的在框外时，新框把那个旧框整个框进去（一个东西只能直接在一个框里）。
- B4：图片晚加载时框会画得比存的大：复制、剪切、搬动时按看到的大小；撤销和重做后，框里还是原来那些东西。
- B4：从思维导图文件 Bring back 时，那边有自由的框的话，自由放着的东西整组移到空处；没有框时照旧放在原来的位置。放到页面上时，
  框和里面的东西一起移进页面左边和标题下面，框里的树保持原来的方向。
- B4：两台设备同时改了同一个框：四条边分开合并（一台搬、一台拉大小，两个都算）；两边改了同一条边才用较晚的那台，并照旧提示。
- B4：已知的小问题：开着 Hide Done 或筛选时，拉框的角或放下一棵树，算不算在框里看的是看得见的部分。全部显示之后，
  靠在框边上的树可能变成在框里或框外。画面上看得到，搬开就好；要每次都按整棵树算，大的图会变慢。
- B4：选着中心 Node 贴上带框的内容时，贴在空白处，不变成分支（剪切后中心 Node 会被选中）；选着别的 Node 时照旧只贴框里的东西。
- B4：贴出来的框碰到已有的东西时排到它下面，画面跟过去；不会因为画面满了就叠上去（叠上去会把它框进来）。
- B4：没有名字的框在大纲里写 “Boundary”，搜索找不到它（没有字可以找）。
- B4：方向键从选中的框走到里面最左上的东西；Enter、Tab、/ 在框上不做事。
- B4：旧版 Forma 会把框画成一个普通的浮动 Node。如果在旧版里往它下面放了 Node，新版打开时它就是一个普通 Node，不会把那些 Node 藏起来。在旧版里把框拖进树里，新版打开时它就是一个普通 Node（字留着，不再是框）。
- B4：大纲里框是一行，里面的东西还不缩进在它下面（B5）。

- B3：中心 Node 的左右两边都有它括的 Node 时，两边各有一个括号，字只写在右边。
- B3：在 summary 上按 Enter 是加下级，不是加旁边的（它旁边没有位置）；Ctrl+D 复制出来的是一个普通 Node，排在括的最后一个后面。
- B3：选中 summary 再粘贴，东西进到它下面。XMind 是交给上面那个 Node。
- B3：括号没有颜色和样式可选，跟着它括的第一个看得到的 Node 的分支。
- B3：拖括号本身不会把整段搬走（框的边可以）。点它是选中它的 Node，要搬整段就多选。
- B3：整段连同 summary 一起选中再拖，summary 跟着走；只拖整段也一样。
- B3：剪切或复制时，它概括的 Node 全都一起选了，贴到一个 Node 下面还是它们的 Summary；贴到空白处，或只拿了其中几个，就没有括号。贴到空白处的那个标成 Reference，不会变成任务；只拿了它（或少拿了几个）时，贴出来是普通 Node，跟把它拖走一样。
- B3：Quick capture 的分支列表里没有 summary，也不能对它用 Show this branch only。Copy as outline 还不写 summary 的字，和 Move to its own file 一起在 B6 做。

- B1：在框里的 Node 上按 Enter 或 Ctrl+D，新的在框里；在框后面那个 Node 上按 Shift+Enter、在父 Node 上按 Tab，新的在框外。
- B1：在看板或 Sprint 框里换位置时，如果分不清是相邻两个里的哪一个动了，就谁都不出框（可能多框进一个，不会漏掉一个）。
- B1：几个相邻的 Node 合成一个 note，只框住其中被收进去的那几个的框，改成框住这个 note，名字不会丢；note 在别处或是浮着的，框就变成它自己的。
- B1：note 里删掉了框住的几行，变回思维导图时框先记着，和这些行一起找回来；Summary 不会再概括回去，它写的字留着当一个 Node。`.md` 文件里的行可能只是暂时不在（在别的编辑器剪掉、还没贴回来），所以那里的 Summary 也一起等，它的字不会写进 `.md`（在 Forma 里删掉这些 Node 就跟平常一样：字变成一个 Node，也就是文件里的一行）。只剪掉框里的一部分再贴回来：框在中间的会回来，在最边上的算在框外。
- B1：Summary 概括的 Node 全没了，它写的字变成的 Node 标成 Reference，不算任务，所以已经 Done 的不会变回 Backlog。
- B1：拖到框的边上算在外面。从 B2 起在地图上拖，看的是指针：放手时在框的线里面就在框里，在外面就不在；其他改动（看板里换位置、合并）还是照旧。
- B1：只框一个 Node 的框跟着这个 Node 走；它变成自由的 Node 时，框变成它自己的（`range: "master"`）。Node 自己身上的框，在它单独变成 note 时也留着；几个 Node 合成一个 note 时，框记在 note 里，变回来时回到原来的 Node。
- B2：几个 Node 的框整段拖到空白处不动，会回到原处（一个 Node 的框可以，跟拖那个 Node 一样）。几个分开的浮动 Node 要等 B4 的自由框才能一起框住。
- B2：有藏起来的 Node（Hide Done、筛选）夹在中间时，拖进框的 Node 会排到框里看得见的 Node 旁边，藏着的留在外面。另一个框或 summary 如果同时包着这两边，拖进来的也算在它里面（一段不能中间有洞）。
- B2：浮动的 Node 和中心 Node 不给框（选中它们时菜单里没有 Boundary）；从 XMind 来的、框住浮动 Node 的框照样画，能改名和去掉。
- B2：只看一支（Show this branch only）时，不画框住那个 Node 本身的框，也不能在那里给它加。
- B2：名字最宽 320 px，再长就用 “…” 截短；打字时是完整的。
- B2：缩得很小、Node 变成灰条时，框和名字照样画，方便认位置。小地图里不画框。
- B2：搜索还找不到框的名字（B3 做好了）。
- B2：看板的卡片菜单没有 Boundary：框是思维导图里的东西（第 8 节的决定）。
- B1：数字指不到任何 Node 的框原样留着，以后新加的 Node 不会被它框住。
- B1：两台设备都往同一个框里加 Node，两边的都在；一边删了框就是删了，除非另一边改了它的名字。一边把框里的 Node 全拿走、另一边改了框的名字：框去掉，但留一份冲突副本，并在提示里说。
- B1：把思维导图文件「Bring back into this map」时，中心 Node 上的框和 Summary 也一起回来（以前会丢）。「Move to its own file」遇到框还是不给做，留给 B6。
- B1：旧版 Forma 不认识 `formaIds`，用旧版编辑后框可能又错位，所以两台设备都要更新。
- B1：`parentOf` 认 `summary` 里的 Node 留给 B3（做好了）。

- 快捷键先不给。XMind 用 Ctrl+B，但在 Forma 打字时它是粗体，单独的 B 是 Backlog。两个命令都可以在 Obsidian 的 Hotkeys 里自己设。
- 不做样式面板（线的形状、粗细）。XMind 有很多，Forma 只给颜色。
- XMind 的关系线（relationship）也留着没画，不在这次范围里。
