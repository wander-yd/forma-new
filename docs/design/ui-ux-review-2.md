# 界面和操作第二次检查（UI/UX review 2）

**状态：检查完成 2026-12-25，只有文档，没有改代码。** 除了下面写明“已做”的，每一条都还没有做。**T1（清单第 1、2 条）已做**（2026-12-25，选择 1 选了 A）。**P1（清单第 6 条）已做**（2026-12-25，选择 5 选了 A）。**T2 第一步（清单第 3 条，看板和 Sprint）已做**（2026-12-25，选择 2 选了 A）；甘特图和 Daywheel 是下一个 PR。**M2（清单第 4 条）已做**（2026-12-25，选择 3 选了 A）。第 2 节是排好先后的清单，第 4 节是 5 个要 owner 选的用法，第 6 节是建议的小 PR；每一步仍然要有自己的计划和 go。

上一次检查是 [ui-ux-review.md](ui-ux-review.md)（2026-12-16）。这一次看的是它之后新做的东西（Gantt、Daywheel 框、Boundary 和 Summary、Add view、图片按钮和 Crop、页面式 space、把笔记变成 `.md`），并核对上次的问题修好了没有。

检查的代码：`main` 在 `e532e49`（0.5.48）。之后合并的三件事（按 `?` 看所有键 #475、Add cards 按优先级分组 #471、手机裁剪 #469）没有重新截图，这里也不再提它们。

## 0. 一页看完

上次最大的三个问题（顶栏整条灰、Node 菜单太长、没有地方查快捷键）都修好了。这次最影响日常手感的是：**新加的框（Kanban 视图、Gantt、Daywheel、Sprint）各做各的，没有跟上已经定好的规矩。**

1. **选中一个框，顶栏又变回整条灰。** 上次为 Node 修好的问题，在框上原样回来了。
2. **四种框有四种头部。** 按钮的位置、样子、“按下去”的颜色都不一样。
3. **手机落在后面。** Node 的 ⋮ 菜单是 23 行不分组的长列表；第一次打开一张图，字小到看不清；空白处没有 **New note**。
4. **空白处的右键菜单还是缺最常用的几项**，而且 **Add note…** 和顶栏的 **New note** 名字太像，意思却不同。
5. **新框会放到屏幕外面。** 在屏幕下方点 **Daywheel here**，框大半在屏幕外。

建议先做前 5 条（第 2 节的 1 到 5）。它们都是小改动，不动文件格式。

![上：选中 Node，顶栏是这个 Node 的按钮。下：选中 Daywheel 框，顶栏是灰的格式按钮。](ui-ux-review-2/top-bar-node-vs-box.png)

## 1. 怎么查的

- 和上次一样，用冒烟测试的页面（真的地图代码，假的 Obsidian），换上真的图标和接近 Obsidian 的浅色、深色外观。电脑 1280×800，手机竖屏 411×917（触摸）。日期固定在 2027-08-12。
- 一张有 Work、Academic、Personal 三个分支、约 30 个 Node 的图，带状态、优先级、标签和时间。
- 电脑约 45 张截图，手机约 15 张；按钮大小在 100% 缩放下量。
- 右键菜单在这个页面里只有内容、没有画面，截图里的菜单是我按内容画的：**内容是真的，样子是近似的。**
- **不是真的 Obsidian，也不是真的手机。** 没把握的地方写在第 7 节。

## 2. 清单（按日常感受排，先做前面的）

“费力”一栏：小 = 一个小 PR，Sonnet medium；中 = 一个 PR，Sonnet high。

| # | 问题 | 看到的 | 建议 | 费力 | 要你选吗 |
|---|---|---|---|---|---|
| 1 | **选中框，顶栏整条灰** | 选中 Kanban 视图框、Daywheel 框或自由的 Boundary，顶栏显示全部格式按钮，全是灰的（`mapview/menus.ts` 的 `contextItems`：选中的是框就什么都不给）。选中 Gantt 只有 **Status**、**Priority**、**More**。 | 选中框时显示这个框自己的按钮（见选择 1）。 | 中 | 选择 1 |
| 2 | **More 里面还有 More** | 顶栏的 **More** 打开的是整个右键菜单：里面又有 **Branch** 和 **More**，**More** 里再是 Edit、Cut、Copy、Status、Priority、Tags，都是顶栏上已经有的。 | 顶栏的 **More** 只放顶栏上没有的那些项，一层。和第 1 条一起做。 | 小 | 否 |
| 3 | **四种框，四种头部** | 见下图。Kanban：名字 + 平的 **Display ▾** + **⋯**。Sprint：一排有边框的按钮，**Collapse all** 掉到第二行。Gantt：**Weeks / Months / Quarters**，按下是紫色边。Daywheel：一条路径、一个不写字的绿点（**Colour**，给小时上色用，鼠标停上去才知道）、一个深色的 **⋯**；按下是灰底。框的种类有的写（“· Kanban view”“Gantt”），有的不写。 | 一个共用的头部：左边名字和种类，中间是这个框自己的开关，右边固定是 **Display ▾** 和 **⋯**；按钮一种样子，按下一种颜色。 | 中（两个 PR） | 选择 2 |
| 4 | **手机的 Node ⋮ 菜单太长** | 23 行，不分组，比屏幕还高。**Duplicate**、**Move to…**、**Boundary**、**Summary** 排在 **Status**、**Priority** 前面。电脑的菜单在 12-17 已经分组，手机没有跟上。**Turn into Gantt** 没有图标。 | 用电脑菜单的同一套分组：常用的在上面，少用的收进 **More**。 | 小 | 选择 3 |
| 5 | **空白处的菜单缺常用项** | 电脑：**New Sprint here…**、**Daywheel here**、**Paste**、**Paste as separate notes**、**Add note…**、**Boundary here**、**Recentre**、**Turn into page**。没有新建笔记、搜索、看全图。**Add note…** 是“放进一个已有的 `.md`”，顶栏的 **New note** 是“新建笔记框”，很容易点错。手机：只有 **Paste**、**Add note…**、**Boundary here**；新建笔记只能靠双击空白处，没有任何提示。 | 电脑和手机都在最上面加 **New note**；**Add note…** 改成说清楚的名字（见选择 4）；电脑再加 **Search** 和 **Fit whole map**。 | 小 | 选择 4 |
| 6 | **手机第一次打开，字看不清** | 没有记住位置的文件会缩到放得下整张图。30 个 Node 的图在手机上是 34%，大部分 Node 只是灰条。 | 手机上第一次打开用 **Recentre** 的看法（中心 Node 和第一层分支，字看得清），不缩到整张图。 | 小 | 选择 5 |
| 7 | **新框放到屏幕外** | 在屏幕下方点 **Daywheel here**，框的左上角在点的地方，大半在屏幕下面，画面不跟过去。Sprint 框按 **Add cards** 会向左变宽，靠左放时会伸出屏幕左边。左边分支上新加的 Summary，它的 Node 有一次被左边切掉。（普通 Node 打字没有这个问题，画面会跟着走。） | 新做出来的框和变宽的框，画面跟过去让它整个看得见。按 bug 做：先写失败的测试。 | 小 | 否 |
| 8 | **Daywheel 框默认太小** | 日这一层：深色的圆盘、白色的任务卡、深色的小时表挤在约 580×350 里，两个列表都被切掉。周这一层用 **Columns**：8 列只看得到 4 列半，周五到周日要横向滚动。 | 默认大小按层来：周这一层放得下 8 列；日这一层高一些。 | 小 | 否 |
| 9 | **看不到现在缩放多少** | 有 **Shift+1**、**Shift+2**，但是任何地方都不显示百分比（范围是 50% 到 500%），也没有“回到 100%”。 | 小地图旁边一个小的百分比；点它回到 100%。 | 小 | 否 |
| 10 | **文字不统一** | 5 处小写的 “node”；Title Case 和句子式混用（**All Descendants**、**Select All**、**Make Subpage**、**Move Up**、**Next Day**…）；“Turn into Mind Map / mind map / Turn back into mind map” 三种写法；**Turn into › Turn into Kanban** 重复，**Add view › Kanban** 不重复；47 条提示以 “Forma:” 开头，其余不带；有的提示很难懂（“Forma: its words are in X.md now. Undo starts again here; Bring back into this map undoes it”）；普通 Node 上还有 **Back to note**。 | 一次扫完，并在 `wording.test.ts` 里加规则，以后不会再回来。上次的 W1，一直没做。 | 小 | 否 |
| 11 | **Node 上的小标记没有说明** | 优先级、状态圈、时间、门（↘N），鼠标停上去都没有文字。（页面图标有自己的预览窗口，不算。） | 每个标记加一行提示。上次的 B7。 | 小 | 否 |
| 12 | **手机上还小的几处** | Gantt 的 **Weeks / Months / Quarters / Today** 在 100% 时高 39，而且会跟着缩放变小；Daywheel 路径上的 “W2” 宽 32；When 窗口的 “2027” 宽 41。打字时键盘上方的格式条右边被切掉，看不出还能滑。Daywheel 框在日这一层比屏幕宽。 | 这几处补到 44；格式条右边加渐隐；和第 8 条一起看 Daywheel 的手机大小。 | 小 | 否 |
| 13 | **图片的按钮条挡住上一行字** | 选中笔记框里的图片，按钮条（**Crop**、**Full screen**、**Copy**、**Reset size**、**Take out**、**⋯**）盖住图片上面那一行；Crop 时的 **Done / Cancel / Whole picture** 也一样。 | 上面有字时放到图片下面，或者浮在图片里面的上边。 | 小 | 否 |
| 14 | **命令面板** | 还有两个 “Debug:” 命令和 “Save clipboard formats to a note”；没有 Add child、Add sibling、Fold、Undo 这些地图命令，所以不能在 Obsidian 里给它们设键（Forma 自己的 **Keys in Forma** 设置另算）。 | 调试命令收到设置里的一个开关后面；地图命令要不要进面板，等用过“所有键”窗口再说。 | 小 | 否 |
| 15 | **零碎** | 手机顶部是两行（一行圆按钮，一行 “⌂ ▾ … ☰”），约占 100 px。手机笔记页的标题还是文件名，不是笔记的第一行。没有第一次使用的提示。层级行在新笔记还没打字时写 “¶ Note”。 | 不急，可以和别的手机改动一起做。 | 小 | 否 |

![四种框的头部，都在 100% 缩放下：Kanban、Sprint、Gantt、Daywheel。](ui-ux-review-2/box-headers.png)

![顶栏的 More 打开整个右键菜单，最下面又是 Branch 和 More。](ui-ux-review-2/top-bar-more.png)

![空白处右键：有 Add note…（放进已有的 .md），没有新建笔记；新建笔记在顶栏叫 New note。](ui-ux-review-2/blank-menu.png)

![手机。左：第一次打开，34%。中：Node 的 ⋮ 菜单，23 行里的前 19 行。右：点空白处只有三项。](ui-ux-review-2/phone-open-menu-blank.png)

![在屏幕下方点 Daywheel here：框大半在屏幕外。](ui-ux-review-2/new-box-below-screen.png)

![Daywheel 框的默认大小。左：日这一层，列表被切掉。右：周这一层，只看得到 4 列半。](ui-ux-review-2/daywheel-day-week.png)

![手机。左：Daywheel 框比屏幕宽。中：Gantt。右：笔记页打字，下面的格式条右边被切掉。](ui-ux-review-2/phone-boxes-typing.png)

![图片的按钮条盖住了图片上面的那一行字。](ui-ux-review-2/picture-bar.png)

### 做得好的，不用动

手机的笔记页（半屏到全屏、打字条、按钮都够大）、手机上看板变成列表、When 窗口、**Display** 面板、表格工具出现在顶栏、**Move to…** 的列表、**Keys in Forma**、页面式 space、打字到屏幕边上时画面会跟着走。Crop 在电脑上好用。

## 3. 上次的问题现在怎样

| 上次的编号 | 问题 | 现在 |
|---|---|---|
| A1 | 选中笔记框按 Tab / Enter | 你选了不改。不再提。 |
| A2 | 电脑上打字时的圆按钮 | 修好了（PR 220）。 |
| B1 | 选中 Node 时顶栏整条灰 | 修好了（PR 204）。**但是选中框时又是灰的：本次第 1 条。** |
| B2 | Node 右键菜单 21 行 | 修好了（PR 213，12-23 又整理过）。手机的 ⋮ 菜单没有跟上：本次第 4 条。 |
| B3 | 没有地方查快捷键 | 修好了（#475，按 `?`）。手势还没有列进去。 |
| B4 | 没有看全图 | 一半：**Shift+1**、**Shift+2** 有了，最小缩放从 10% 改成 50%；百分比还没有：本次第 9 条。 |
| B5 | 空白处右键几乎是空的 | 多了几项，最常用的还是没有：本次第 5 条。 |
| B6 | 地图命令不在命令面板里，调试命令看得见 | 没变：本次第 14 条。 |
| B7 | 标记没有提示 | 没变：本次第 11 条。 |
| C1 | 看板头部两个没有名字的开关 | 修好了，收进 **Display**（PR 216、219）。 |
| C2 | 看板和 Sprint 框长得不一样 | 近了一些，仍然不一样，又多了两种框：本次第 3 条。 |
| C5 | 深色主题里按下的开关看不清 | 在测试页面里还是不清楚，要在真的 Obsidian 里看一眼（第 7 节）。 |
| D1 | 手机上小于 44 的按钮 | 修好了（#466）。剩下几处：本次第 12 条。 |
| D2 | 手机上 Node 要点两下 | 你选了不改。不再提。 |
| D4 | 手机格式条被切掉 | 没变：本次第 12 条。 |
| D5、D6 | 笔记页标题是文件名；没有第一次使用的提示 | 没变：本次第 15 条。 |
| E1 到 E7 | 文字 | 都没做：本次第 10 条。 |
| A3、B8、C4、D3、E8 | 同一个键不同意思、选中直接打字、卡片用方向键走、两套图标、提示里写死 Ctrl | 这次没有重新查。 |

## 4. 要你选的（5 个）

每个都只在做到那一步时才问；这里先写出我的建议。

1. **选中一个框时，顶栏显示什么？**
   A（建议）这个框自己的按钮：**Display**、框自己的开关（Gantt 的 Weeks / Months / Quarters，Daywheel 的 Columns / Wheel）、**Fit**、**Delete**、**More**。好处：和 Node 一样，选中什么就看到什么的按钮。代价：这些按钮在框的头部和顶栏各有一份。
   B 只显示 **Fit**、**Delete**、**More** 三个。简单，但是顶栏帮不上多少忙。
2. **四种框用一个头部吗？**
   A（建议）用：名字和种类在左，框自己的开关在中间，**Display ▾** 和 **⋯** 固定在右。Sprint 的 **End Sprint**、**Add cards** 保留在头部，其余进 **⋯**。Daywheel 的绿点（**Colour**）写上名字。
   B 只统一按钮的样子和按下的颜色，位置不动。改动最小，看起来仍然是四种。
3. **手机的 ⋮ 菜单怎么分？**
   A（建议）和电脑一样：上面是 Status、Priority、When、Tags，然后 Fold 那一组，**Turn into**、**Add view**，其余进 **More**。
   B 只调顺序，不加 **More**。一眼能看到全部，但是仍然要滚动。
4. **Add note… 叫什么？**
   A（建议）**Add Markdown file…**。和 **Turn into Markdown file** 用同一个词，不会和 **New note** 混。
   B **Add existing note…**。短，但是 “note” 仍然有两个意思。
5. **手机第一次打开一张图，看哪里？**
   A（建议）中心 Node 和第一层分支，字看得清（就是 **Recentre**）。
   B 像现在这样整张图，但是不缩到 60% 以下。大图会有一部分在屏幕外。

Daywheel 框在浅色的 space 里是深色的。这是你原来定的样子，我没有把它列成问题；如果你觉得突兀，可以另外提。

## 5. 和成熟应用对照

只写查过出处的。

| 事情 | 别人怎么做 | Forma 现在 | 清单里 |
|---|---|---|---|
| 选中东西时的工具栏 | OneNote：点进表格，功能区多出一个 Table 的标签页，里面是表格的命令；右键也有同样的命令（[Format a table](https://support.microsoft.com/en-us/oneNote/onenote-help-and-learning/format-a-table)）。 | Node 和表格有；框没有。 | 1 |
| 同一类东西的头部 | Notion：数据库的每一种视图（表格、看板、时间线、日历…）顶上是同一排控件；一个设置菜单里有 Layout、显示哪些属性、Filter、Sort、Group（[Views, filters, sorts & groups](https://notion.com/help/views-filters-and-sorts)）。 | 四种框四种头部。 | 3 |
| 缩放 | XMind：右下角有缩放控件，显示百分比（[Zoom in/out](https://xmind.com/user-guide/zoom-in-out-new)）。OneNote：View 里有 Zoom In、Zoom Out、可以填的百分比和 100%（[OneNote zoom](https://support.microsoft.com/office/use-a-screen-reader-to-zoom-in-or-out-of-notes-in-onenote-7d404923-8d29-4b1a-80d3-8465c667f0f4)）。 | 只有键，没有数字。 | 9 |
| 手机上新建 | Notion：底部的栏一直在，四个按钮里有一个就是新建页面；键盘上方的工具条是一行，可以横着滑（[Workspaces on mobile](https://www.notion.com/help/workspaces-on-mobile)）。 | 新建笔记靠双击空白处，没有按钮。 | 5 |
| 手机上的插入和样式 | XMind 手机版：右上角的 + 插入，刷子图标改样式（[官方博客](https://xmind.com/blog/xmind-for-mobile-coolest-updates-ever)，2018 年的文章，现在的版本可能已经不同）。 | 一个 23 行的 ⋮ 菜单。 | 4 |

没有查到的：XMind 现在的手机工具栏的官方说明；Notion 空白页的提示文字的官方说明。

## 6. 小 PR 计划

三条线，互相不碰同一批文件，可以并行。每一步开始前仍然要有计划和 go。都不动 `.forma` 格式、保存和同步；怎么合并按当时的规矩。

**顶栏和框**

| 步 | 做什么 | 清单 | 模型 |
|---|---|---|---|
| T1 | 选中框时顶栏显示框的按钮；顶栏的 **More** 只有一层 | 1、2 | Sonnet high |
| T2 | 共用的框头部：先 Kanban 和 Sprint，再 Gantt 和 Daywheel（两个 PR） | 3 | Sonnet high |
| T3 | 新框和变宽的框留在画面里（先写失败的测试） | 7 | Sonnet medium |
| T4 | Daywheel 框按层的默认大小，电脑和手机 | 8、12 的一部分 | Sonnet medium |
| T5 | 缩放百分比 | 9 | Sonnet medium |

**菜单和文字**

| 步 | 做什么 | 清单 | 模型 |
|---|---|---|---|
| M1 | 空白处菜单，电脑和手机 | 5 | Sonnet medium |
| M2 | 手机 ⋮ 菜单分组 | 4 | Sonnet medium |
| M3 | 文字统一，加测试规则 | 10 | Sonnet medium |
| M4 | 标记的提示 | 11 | Sonnet medium |
| M5 | 命令面板里的调试命令 | 14 | Sonnet medium |

**手机**

| 步 | 做什么 | 清单 | 模型 |
|---|---|---|---|
| P1 | 第一次打开看中心 | 6 | Sonnet medium |
| P2 | 剩下的小按钮、格式条渐隐、图片按钮条不挡字（一个 PR） | 12、13 | Sonnet medium |
| P3 | 零碎 | 15 | Sonnet medium |

建议的开头：T1、M1、M2、P1 并行，然后 T2。

## 7. 没有查的和没把握的

- 只在测试页面里看，没有在真的 Obsidian 和真的手机上看，只用了 Chromium。深色主题里按下的开关、菜单里的快捷键提示、中文输入法下的 Shift+数字，都要在真机上看一眼。
- 手机上的层级列表和页面列表两个弹出层没有截到（模拟触摸点不稳）；搜索框、悬停的笔记预览、`.md` 的 Properties 窗口、速记、**Keys in Forma** 以外的设置、网页版都没有看。
- 连线、PDF、画笔、分享、Pitch 还没有做，没有东西可看。
- 费力的估计是读代码后的判断，没有试做。
- Sprint 框向左变宽、Summary 的 Node 被切掉，各只见到一次，做 T3 时要先重现。
