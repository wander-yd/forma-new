# 很高的分支：大纲和其他看法

**状态：已选（2026-12-16）。** 你选了：先做 B（只看一个分支 + 主分支标签 + 折叠到第几层，O1），再做 A（大纲侧栏，看和跳，O2），再做 D（小地图，O6）；C 分栏以后再考虑。O1 已做（2026-12-16，选择见 [decisions.md](../decisions.md)）；O2 已做（2026-12-16，PR 开着，选择见 [decisions.md](../decisions.md)）；O6 已做（2026-12-16，PR 开着，选择见 [decisions.md](../decisions.md)）。

![现在：Work 分支比屏幕高好几倍，只能上下滚，右边空着](outline-view/now.png)

## 1. 问题

你说（2026-12-16）：有些分支超高，只能上下滚。要不要一个大纲 view？能不能用上左右的空间？可是东一块西一块又难找；如果上下左右都用，又能利用空间和位置记忆。大纲 + 分支标签？别的 App 怎么做？

现在的 Forma（读码，`layout.ts`、`fold.ts`）：

- 主分支像 XMind 一样分到中心 Node 的左右两边，哪边短就放哪边（`rightCount`）。
- 一个分支里面，子 Node 全部叠在**一条竖线**上。所以一个分支有 40 个 Node，它就有 40 行高；宽度只跟层数有关。左右平衡只能分主分支，帮不了一个特别高的分支。
- 已经有：每个 Node 的折叠（XMind 的写法，存在文件里），搜索（Ctrl+F，跳过去、选中、闪一下，Alt+← 回来），Recentre，打开时停在上次的位置，链接跳转。
- 还没有：只看一个分支、折叠到第几层、全部展开、大纲、小地图（这些后来都做了，见上面的状态行）。
- 已经定了但没做：手机上的 Jump to + Focus（P7）和 Outline 视图（P8，[phone-notes.md](phone-notes.md)）；一个 Forma 标签页的名字是“文件 · 正在看的主分支”（[decisions.md](../decisions.md) 2026-12-16）。
- 任务分支已经有一个办法用上宽度：Turn into Kanban（状态变成列）。但它只适合任务，不适合一般的笔记分支。

## 2. 别的 App 怎么做（REA）

来源都是官方帮助页和论坛，2026-12-16 查的。Reddit 从这里打不开，没看。没有拆任何 App。

| App | 很高或很大的图怎么办 | 读到的还是推断 | Forma 借什么 |
|---|---|---|---|
| [XMind](https://xmind.com/user-guide/branch-new) | **Show Branch Only**（Ctrl+;，再按一次或 Show Full Content 回来）；折叠一个 Node（Ctrl+/），从中心 Node 一次折叠或展开全部；**Outliner** 是另一种模式，右下角按钮切换，在大纲里能 Enter、Tab 缩进、拖动 | 读到 | 只看一个分支、全部折叠、整页大纲 |
| [XMind 结构](https://xmind.com/blog/how-to-combine-different-structures-in-xmind-and-why) | 可以只给一个子分支换结构（选中 › Format › Structure），比如 Tree Chart、Org Chart、Timeline，别的分支不变 | 读到；“哪种结构适合很高的分支”页面没说，是我推断 | 给一个分支换排法（分栏） |
| [MindNode](https://www.mindnode.com/support/guides/focus-mode) | **Focus Mode**：正在看的分支清楚，其他变淡（不是藏起来）；[大纲和地图随时同步](https://www.mindnode.com/support/guides/outlining)，可以并排看 | 读到 | 聚焦、大纲和地图同一份数据 |
| [MindManager](https://community.mindmanager.com/topic/809-map-and-outline-side-by-side) | 大纲和地图只能切换，不能并排；用户在论坛要求并排，还要一个开关决定“两边的折叠要不要同步” | 读到（2021 年的帖子，没有官方回复） | 并排大纲；折叠同步是一个真实的选择 |
| [Ayoa](https://help.ayoa.com/portal/en/kb/articles/auto-focus-and-collapsing-branches-useful-for-presenting-revising-or-simply-for-tidying-up-a-mind-map) | **Auto Focus**：先只显示主分支，点一个才展开它的下一层 | 读到 | 折叠到第 1 层 |
| [MindMup](https://www.mindmup.com/help/features/fold-all-nodes/) | 折叠全部、展开全部、一次折叠或展开一层（Alt+F / Shift+F），然后 Zoom to fit | 读到 | 一层一层展开 |
| [Miro](https://community.miro.com/ideas/mind-map-collapse-or-expand-entire-node-12233) | 思维导图只能一个一个折叠；用户在要“一次折叠整层” | 读到 | 说明“折叠到第几层”是大家想要的 |
| [Workflowy](https://community.workflowy.com/t/boards/1670) | 大纲里任何一项可以换成 Board：第一层变成并排的列，第二层是列里的卡片 | 读到 | 把一个分支的孩子横着放（分栏的另一种样子） |
| [Logseq](https://discuss.logseq.com/t/outline-overview-for-sidebar/740/19) | 长页面靠折叠层级（快捷键）、点圆点放大一块、顶上的路径回上级；用户在要一个大纲侧栏 | 读到 | 路径栏、侧栏大纲 |
| [OneNote](https://support.microsoft.com/en-au/office/change-the-tab-view-7a465d00-b429-46fb-aea4-ec3546749246) | 分区标签横在顶上，页面列表在旁边，可以放左边或右边 | 读到 | “主分支标签”就是 OneNote 的分区标签 |
| [Obsidian Canvas](https://forum.obsidian.md/t/canvas-overview-navigator/60314) | 本身没有小地图和大纲；用户要一个小地图（参考 Freeplane），现在靠社区插件（[Canvas Minimap](https://community.obsidian.md/plugins/canvas-minimap)） | 读到 | 小地图是常见需求，但 Obsidian 没自带 |

一句话：**大家都不靠“把图摆得更开”，而是靠三样东西：只看一部分（聚焦、折叠到第几层）、一份同步的大纲、一个快速跳转。** 真的改排法的只有 XMind（一个分支换结构）和 Workflowy（Board）。

## 3. 六个做法

### A. 大纲侧栏

![A. 地图旁边一条竖着的大纲，点一行地图就跳过去](outline-view/a-outline-panel.png)

在 Obsidian 的右边栏放一个“大纲”，像 Obsidian 自己给 Markdown 文件的 Outline。它跟着当前的 Forma 标签页。

- 每行一个 Node，▸ 折叠，彩色圆点是主分支，顶上可以打字筛选。
- 点一行：地图跳过去并选中（和搜索、链接一样，Alt+← 回来）。在地图里选一个 Node，大纲里那行也亮起来。
- 第一版只看和跳；第二版能在大纲里打字、Enter 新建、Tab 缩进、拖动换位置（和手机 P8 同一套列表代码）。
- 手机：Obsidian 的边栏在手机上是抽屉，同一个大纲从边上拉出来；P8 的整页大纲用同一份列表。
- 不用左右空间，但它本身就是“主分支标签”的竖着版本：最上层就是主分支的列表。

### B. 主分支标签 + 只看一个分支 + 折叠到第几层

![B. 顶上一排主分支，点一个只看它；右键折叠到第 1 层](outline-view/b-focus-tabs.png)

- Forma space 顶上一排主分支（像 OneNote 的分区标签），加一个“全部”。点 Work：只画 Work，其他分支藏起来；旁边是路径 Life › Work，点 Life 回到全部。这就是 XMind 的 Show Branch Only，快捷键也用 Ctrl+;。
- 右键一个 Node：只看这个分支、折叠到第 1 层 / 第 2 层 / 第 3 层、全部展开。折叠到第 1 层后，Work 只剩 10 行，每行后面是藏起来的个数（现有的折叠圆点）。
- “只看”不改文件，只是这个标签页的看法；折叠照旧存在文件里（和现在一样）。
- 手机：同一排标签，44 px 高，可以左右划；路径在下面。这就是 P7 的 Focus。
- 还是不用左右空间，但一个分支变矮了，找东西靠“先选分支，再展开一层”。

### C. 一个分支分成几栏

![C. Work 的 10 个子 Node 分成 3 栏，从上到下再到下一栏](outline-view/c-columns.png)

- 只对你选的分支：右键 Work › 分栏：自动 / 2 栏 / 3 栏 / 不分栏。它的子 Node 像报纸一样，先排满第一栏，再排第二栏。顺序不变，所以“往下找”变成“往下、再往右找”，不会东一块西一块。
- 这是唯一真的把很高的分支变宽、用上左右空间的做法，位置也固定（位置记忆还在）。
- 代价：这是排法引擎的新功能。要重新算连线、拖放的落点（现在的拖放假定孩子竖着排）、折叠圆点的位置、左边分支的镜像、视图不要乱跳（[viewport-drift.md](viewport-drift.md)）。“这个分支分几栏”要存在文件里（加一个字段，XMind 打开时不认识，照常显示一条竖线）。所以要合并卡。
- 手机：竖屏太窄，手机上不分栏，照常一条竖线（或者用 B 和 P8）。

### D. 小地图

![D. 右下角一张缩小的全图，橙色框是现在看到的地方](outline-view/d-minimap.png)

- 右下角一张缩小的全图，橙色框是现在看到的地方。拖框或点一下，地图就移过去。
- 好处：一直看得到自己在整张图的哪里，位置记忆最好。
- 坏处：地图还是那么高，只是滚得快一点；大图缩小后字看不见，只能认颜色和形状。Forma 已经有搜索、Recentre、打开时停在上次的位置，这块的价值比一般白板小。
- 手机：屏幕太小，不放。

### E. 在新标签页打开一个分支（并排看）

![E. 两个标签页左右并排，一个看 Work，一个看 Study](outline-view/e-two-tabs.png)

- 右键一个主分支 › 在新标签页打开：新标签页只看这个分支（就是 B 的“只看”），名字自动是“文件 · 分支”（12-16 已定）。
- Obsidian 自己就能把两个标签页左右并排。两个很高的分支就能并排看、互相拖东西（同一个文件，改动马上两边都有）。
- 它建在 B 和已经定的标签页名字上，几乎是送的。
- 手机：Obsidian 手机版一次只显示一个标签页，没有并排。

### F. 整页大纲（地图 ↔ 大纲切换）

![手机：整页大纲（P8）和主分支标签](outline-view/phone.png)

- 像 XMind 的 Outliner、MindNode：一个按钮把整个 Forma space 换成大纲，再按回来，停在同一个 Node。
- 手机上这就是已经定的 P8。桌面上有了 A（侧栏），整页切换就不那么需要。

## 4. 对比

| | A 大纲侧栏 | B 标签 + 只看 + 折叠到第几层 | C 分栏 | D 小地图 | E 新标签页并排 | F 整页大纲 |
|---|---|---|---|---|---|---|
| 一个分支还那么高吗 | 地图上还高，但大纲里折得很短 | 变矮（只剩你展开的那层） | 变宽变矮 | 还高 | 还高，但两个并排 | 不看地图 |
| 用上左右空间 | 用一条侧栏 | 不用 | **用** | 不用 | **用**（两个标签页） | 不用 |
| 位置记忆 | 保留（地图不动） | 保留 | 保留，但排法变了要重新熟悉一次 | **最好** | 保留 | 没有（是列表） |
| 找东西 | **最快**（筛选 + 点一下） | 快（先选分支） | 一般（多一个方向） | 一般（靠形状） | 一般 | 快 |
| 改文件格式 | 不改 | 不改（折叠本来就存） | **改**（每个分支几栏） | 不改 | 不改 | 不改 |
| 手机 | 抽屉里的同一份大纲 = P8 | 标签 + 路径 = P7 | 手机不分栏 | 不做 | 没有并排 | = P8 |
| 工作量 | 看和跳：1 个 PR；能改：1 个 PR | 1 个 PR | 2 个 PR（设计 + 做） | 1 个 PR | 跟着 B 和标签页名字，很小 | 手机已排在 P8 |
| 风险 | 低 | 低 | **高**（排法、拖放、视图跳动） | 低 | 低 | 中（新视图，共用撤销和选中） |

## 5. 我的建议

按“先便宜、马上有用”的顺序做，用了再决定要不要 C：

1. **B：只看一个分支 + 主分支标签 + 折叠到第几层 + 全部展开**（桌面和手机一起，等于把 P7 的 Focus 提前）。马上解决“只能上下滚”：先折叠到第 1 层，展开你要的那一个。
2. **A：大纲侧栏，先看和跳**。这就是你说的“大纲 + branch tab”：最上层是主分支，点一行跳过去。
3. **E：在新标签页打开一个分支**，跟着标签页名字那个 PR 一起做，很小。
4. **A2：在大纲里改**（打字、缩进、拖动），和手机 P8 共用。
5. **C：分栏**，等你用了 1 到 4 还觉得地图太高再做。它是唯一真的用上左右空间的办法，但最贵，而且要改文件格式。
6. **D：小地图**，先不做。

理由：别的 App 都靠“只看一部分 + 同步大纲 + 跳转”，没有一家靠把图摊开；Forma 已经有跳转（搜索、链接、Alt+←），缺的正是前两样。C 和你担心的“东一块西一块”不一样（它按顺序排），但它改的是排法引擎，先用便宜的办法看看够不够。

## 6. 要你选的（一次问一个）

1. **先做哪个？** ✅ 2026-12-16 你选了：B，然后 A，再 D 小地图；C 分栏以后再考虑。
2. **大纲里折叠，要不要也折叠地图？**（选了 A 才问）建议：不要，大纲有自己的折叠，只在这台设备记住，地图不动（MindManager 的用户就是因为这个要一个开关）。另一个：两边同步（在大纲里折叠 = 改文件里的折叠）。
3. **“只看一个分支”关掉文件再打开时还在吗？**（选了 B 才问）建议：在，记在这个标签页里（和标签页名字一样），不写进文件，两台设备各看各的。另一个：每次打开都看全部。
4. **分栏是自动还是手动？**（选了 C 才问）建议：手动，右键一个分支选几栏；自动会在你加一个 Node 时把整块挪走，破坏位置记忆。

## 7. Blindspot pass（可能出错的地方）

- **折叠存在文件里**：“折叠到第 2 层”会一次改很多 Node 的折叠，每个都写进文件、走 Syncthing。做成一步撤销；不会丢东西，但另一台设备会看到同样的折叠。所以第 6 节第 2 条建议大纲的折叠不写文件。
- **只看一个分支时**：搜索、链接、反向链接跳到一个藏起来的 Node，要先退出“只看”（或换到它的分支），不能跳到空白。连到别的分支的链接线要么不画，要么画到路径栏。Recentre 在“只看”里是回到这个分支，不是中心 Node。打开时停在上次的位置（`viewmemory`）要分开记“全部”和“只看”的位置。
- **浮动的 Node、笔记框、看板、Sprint 框、自由图片**：它们不在中心 Node 的树里。“只看 Work”时：挂在 Work 下面的看板照常显示；浮动的东西藏起来。大纲里它们放在最上面一组“Floating”（见第 9 节，2026-12-18 改：原来放最后）。
- **很大的图**：大纲一次列 2000 行会卡，要只画看得见的行（虚拟列表），默认只展开到第 2 层。
- **标签页**：两个标签页看同一个文件的不同分支时，选中、撤销都是同一份文档（`store/`），已经支持；大纲跟着“当前”标签页。
- **名字**：Obsidian 自己有一个“Outline”（大纲）面板，给 Markdown 用。Forma 的叫“Forma 大纲”（英文 Forma outline），免得两个一样的名字。
- **分栏（C）**：拖放、连线、左边镜像、视图跳动、旧文件和 XMind 打开时的样子，都要先写测试再动；排法改了以后，一个分支的“形状”会变，你的位置记忆要重新熟悉一次。
- **手机**：所有新按钮 44 px，长按 300 ms / 8 px 的规则不变；顶上一排标签会占掉一行高度，可以向上划时藏起来。

## 8. PR 计划（选了以后，每步仍然先发计划、等 go）

| # | 内容 | 模型 · effort | 合并 |
|---|---|---|---|
| O1 | B：只看一个分支（右键、Ctrl+;、路径栏）、顶上主分支标签（桌面 + 手机）、折叠到第 1/2/3 层、全部展开 | Sonnet 5.5 high | 自己合并，跟着批量发版 |
| O2 | A：Forma 大纲侧栏，看和跳（筛选、跟着选中、Alt+← 回来），只画看得见的行 | Sonnet 5.5 high | 自己合并 |
| O3 | E：在新标签页打开一个分支（跟标签页名字的 PR 一起或紧接着） | Sonnet 5.5 medium | 自己合并 |
| O4 | A2：在大纲里改（打字、Enter、Tab、拖动），手机 P8 用同一套 | Opus 5.5 high | 自己合并 |
| O5 | C：分栏（先写设计细节，再做；改文件格式）。**以后再考虑** | Opus 5.5 high | **合并卡** |
| O6 | D：小地图（桌面，右下角，拖框或点一下就移过去；手机不放）。你 12-16 选了要做 | Sonnet 5.5 high | 自己合并 |

每个 PR 先写会失败的测试；手势和拖动要 smoke（真的鼠标和触摸）。

## 9. 大纲里的 Floating 组（F3，2026-12-18，已做）

主人说：浮动的东西是常态，所以大纲里的 Floating 组放在**最上面**，并且能折叠。

- **位置和折叠**：Floating 组在大纲最前面，中心 Node 的树在它后面。组名那一行有折叠箭头；折叠状态和别的折叠一样，只记在这台设备（不写进文件）。组里选中的东西（地图上点了一个浮动笔记）会自动把组打开。筛选时不看折叠，匹配的浮动东西照样显示在组下面。
- **点组名**：和顶上的 Floating 标签一样，只看所有浮动的东西（`FLOATING_ID`，`src/floating.ts`）；点折叠箭头只折叠，不跳。键盘：组是列表里的一行，Enter = 点组名，← 折叠，→ 展开。
- **顺序**：按它们在地图上的位置，先从上到下（y），同样高的从左到右（x）；没有位置的旧文件的东西排在最后，保持文件里的先后。
- **图标**：Node = 圆点；笔记框 = 圆角方块；看板 `▦`；Sprint 框 `◷`；图片或文件 `▣` + 文件名（不带文件夹）。图标的颜色用这个东西自己存的颜色（`formaColour`，在它下面的 Node 同色）；没存就是灰色。主分支下的 Node 的颜色规则不变。
- **手机**：用手指（`pointer: coarse`）时每一行 44 px 高，折叠箭头 36 px 宽、整行高；点组名、点箭头都能用。
- **不改**：文件格式、保存、地图上的折叠都不变。

## 来源

- XMind：[Branch](https://xmind.com/user-guide/branch-new)、[Show Branch Only](https://xmind.com/academy/show-single-branch-only)、[Outliner](https://xmind.com/user-guide/outliner-new)、[组合不同结构](https://xmind.com/blog/how-to-combine-different-structures-in-xmind-and-why)、[Structure](https://xmind.com/structure)
- MindNode：[Focus Mode](https://www.mindnode.com/support/guides/focus-mode)、[Outlining](https://www.mindnode.com/support/guides/outlining)、[Folding](https://www.mindnode.com/support/guides/folding)、[大纲和地图并排](https://mindnode.com/post/outlining-and-mind-mapping-side-by-side)
- [MindManager 论坛：地图和大纲并排](https://community.mindmanager.com/topic/809-map-and-outline-side-by-side)
- [Ayoa：Auto Focus 和折叠](https://help.ayoa.com/portal/en/kb/articles/auto-focus-and-collapsing-branches-useful-for-presenting-revising-or-simply-for-tidying-up-a-mind-map)
- [MindMup：折叠全部](https://www.mindmup.com/help/features/fold-all-nodes/)
- [Miro 想法：一次折叠或展开](https://community.miro.com/ideas/mind-map-collapse-or-expand-entire-node-12233)
- [Workflowy：Boards](https://community.workflowy.com/t/boards/1670)
- [Logseq 论坛：侧栏大纲](https://discuss.logseq.com/t/outline-overview-for-sidebar/740/19)
- [OneNote：标签的位置](https://support.microsoft.com/en-au/office/change-the-tab-view-7a465d00-b429-46fb-aea4-ec3546749246)
- [Obsidian 论坛：Canvas 小地图](https://forum.obsidian.md/t/canvas-overview-navigator/60314)、[Canvas Minimap 插件](https://community.obsidian.md/plugins/canvas-minimap)
- Forma 代码：`obsidian-plugin/src/layout.ts`（左右平衡、竖着叠）、`fold.ts`（折叠）、`space/viewmemory.ts`、`space/centre.ts`
