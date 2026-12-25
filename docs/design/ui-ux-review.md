# 界面和操作全面检查（UI/UX review）

**状态：检查完成 2026-12-16，只有文档，没有改代码。** 下面每一条修改都还没有做；第 3 节的 7 个选择等 owner 决定，第 5 节是建议的小 PR 顺序，每一步仍然要有自己的计划和 go。

检查的代码：`main` 在 `1be80af`（#194 之后）。

## 0. 一页看完

Forma 的功能已经很多，每个功能单独看都做得细。现在最影响日常手感的不是缺功能，而是三件事：

1. **同一个动作在不同东西上结果不一样。** Tab、Enter、点第二下，在 Node、笔记框、卡片上各有各的规则，其中一条会让笔记框“不见了”。
2. **常用操作藏得深。** Node 的操作只在一个 21 行的右键菜单里；顶上的工具栏在没打字时整条是灰的；快捷键和悬停键没有任何地方能查。
3. **看板和 Sprint 框像两个 App。** 标题栏、列标题、卡片、开关的样子都不同。

最值得先做的 10 条（完整清单在第 2 节）：

| 排名 | 问题 | 一句话 | 工作量 |
|---|---|---|---|
| 1 | A1 | 选中笔记框按 Tab、Enter 或点 +，笔记框变成一个 Node，内容看不见了 | 小 |
| 2 | B1 | 选中 Node 时顶栏全灰，Node 的操作只在很长的右键菜单里 | 大 |
| 3 | B2 | Node 右键菜单 21 行，没有 Edit / Add child，没有快捷键提示 | 中 |
| 4 | B3 | 快捷键和悬停键（1 2 3 0 B W D T）没有地方能查 | 中 |
| 5 | B4 | 没有“看全图”，没有缩放百分比；能缩到 10%，整张图变成一个小点 | 中 |
| 6 | A2 | 在电脑上打字时，屏幕下方冒出手机用的圆按钮，而且从右下跳到左下 | 小 |
| 7 | C1 | 看板标题栏有两组没有名字的开关 | 中 |
| 8 | B5 | 空白处右键几乎是空的；小地图和分支标签关掉以后屏幕上没有入口能开回来 | 小到中 |
| 9 | D1 | 手机上 3 处按钮小于 44 px | 小 |
| 10 | E1 | 菜单和提示里的大小写、用词不统一（node / Node，mind map / Forma space） | 小 |

## 1. 怎么查的

- **读代码。** 完整或大部分读了菜单（`viewmenu.ts`、`mapview/menus.ts`、`note/actions.ts`）、手机和电脑的浮动按钮（`mapview/toolbar.ts`、`ui.ts`）、顶栏（`mapview/topbar.ts`、`note/pm/topbar.ts`）、分支标签（`branchtabs.ts`）、按键（`mapscreen.ts` 的 `onKey`、`note/pm/commands.ts` 的按键表）、点按规则（`space/gestures.ts` 的 `tap`、`drag.ts`、`newnote.ts`）、命令表（`commands.ts`），并把所有提示文字和输入框里的灰字导出来看了一遍。其余文件（看板、Sprint 框、笔记页、小地图、大纲、搜索）用“实际操作 + 查界面文字 + 读相关段落”的办法看，没有逐行读。
- **实际操作。** 用 smoke 的页面（真的地图代码，假的 Obsidian）做了一张像主图的样例：3 个分支、带状态、优先级、标签的任务、一个带表格的笔记框、一个看板、一个 Sprint 框。在电脑（1280×800）和手机竖屏（411×917，触摸）上各走了一遍，拍了 50 多张截图，量了每个按钮的大小，试了按键的边界情况。本文的截图都来自这里。
- **对照成熟应用。** 先看了 [research/README.md](../research/README.md) 里已有的调研，这次只补查了三份官方说明：Obsidian Canvas、XMind 的 topic 编辑、Miro 的快捷键（第 4 节，有链接）。

**没查到或没把握的**（第 6 节有完整清单）：smoke 页面没有 Obsidian 自己的样式，右键菜单只记录不画出来，所以“菜单长什么样”“对话框长什么样”“暗色主题下的对比度”是从代码推断的，没有在真的 Obsidian 里看；没有在真手机上试；Daywheel、快速记录、网页版只是扫了一眼。

## 2. 问题清单（按日常感受排序）

工作量：小 = 一个小 PR；中 = 一个功能 PR；大 = 要先定方案，再做一到两个 PR。“要选”= 改了以后用法会变，需要 owner 先选（第 3 节）。

### A. 会让人吓一跳或丢东西的（先修）

| 编号 | 问题 | 证据 | 建议 | 工作量 | 风险 | 要选 |
|---|---|---|---|---|---|---|
| A1 | **笔记框按 Tab / Enter / 点 + 就变成 Node。** 选中一个笔记框（没在打字）按 Tab 或 Enter，或者在笔记框里打字时点屏幕下方的 +，会给它加一个 “Child Node”。笔记框的定义是“没有孩子的浮动 Node”，所以它马上不再是笔记框：变成一个标题是第一行原文（带 `#` 号）的 Node，其余内容收进一个小图标里。看上去像笔记没了。撤销能恢复。 | 截图见下。`note/model.ts:42`（`isNoteBox` 要求没有孩子）；`mapscreen.ts:2078`、`2088`（`addChildTopic`、`addSiblingTopic` 不检查笔记框）；`mapview/toolbar.ts:204-205`（+ 和 ↳ 只对 Sprint 框变灰，对笔记框亮着）。实测：Tab 和 Enter 都生成 “Child Node”。 | 选中的是笔记框时：Tab 不做事，Enter 开始打字，下方的 + 和 ↳ 变灰。把 Node 拖到笔记框上长出孩子（0.3.42 的功能）不动。先写一个会失败的测试。 | 小 | 低。只是少了一条很少有人故意走的路。 | 选 1 |
| A2 | **电脑上打字时出现手机的圆按钮，位置还会跳。** 平时 + 和 ↳ 在右下角；一开始打字（标题、笔记框、卡片都一样），它们跳到左下角，右下角多一个 ✓。在笔记框里打字时这个 + 就是 A1 的入口。 | 截图见下。`mapview/toolbar.ts:222-223`（`typingBar` 只看是不是在打字，不看是不是手机）。 | 电脑上打字时不显示这三个按钮（Enter、Esc、点别处已经能结束）。手机不变。 | 小 | 低 | 选 2 |
| A3 | **同一个键在不同地方意思不同，而且没有提示。** Enter：Node = 加同级，卡片 = 开始打字。Ctrl+/：地图上 = 折叠，笔记里 = 编号列表。`1`：鼠标悬停时 = 优先级 1；Ctrl+1 在笔记里 = 待办。 | `mapscreen.ts:2116`（Ctrl+/ 折叠）、`2137`（卡片的键）；`note/pm/commands.ts:559-560`。实测：选中卡片按 Enter、F2、空格都是打字；方向键在卡片上没有反应。 | 不改键（都有来历）。做两件事：B3 的快捷键表按“在哪里”分栏写清楚；菜单项后面显示它的键。 | 并入 B3 | 无 | 否 |

选中笔记框，按一下 Tab（再按 Enter 结束新 Node 的打字），前后对比：

| 之前 | 之后 |
|---|---|
| ![笔记框](ui-ux-review/note-before-tab.png) | ![变成了 Node](ui-ux-review/note-after-tab.png) |

电脑上在笔记框里打字：左下角 + ↳，右下角 ✓（平时 + ↳ 在右下角）：

![电脑上打字时的圆按钮](ui-ux-review/desktop-note-typing.png)

### B. 每天都会用到、现在绕路的

| 编号 | 问题 | 证据 | 建议 | 工作量 | 风险 | 要选 |
|---|---|---|---|---|---|---|
| B1 | **选中 Node 时顶栏整条是灰的。** 顶栏只管文字格式。大部分时间人是在选 Node、搬 Node，这时格式按钮都不能用，而 Node 的状态、优先级、标签、折叠、只看这个分支、变看板，只能右键。 | 截图见下。`mapview/topbar.ts`（没有编辑器时全部 `fn-off`）。 | 顶栏按“现在选中什么”换按钮：打字时是今天的格式按钮；选中 Node 或卡片时是 Node 的按钮；什么都没选时是新建和视图开关。示意图在第 3 节选 5。 | 大 | 中：顶栏的决定（2026-12-15，一直显示、不打字时变灰）要改一句。 | 选 5 |
| B2 | **Node 右键菜单太长，最常用的反而没有。** 一个普通 Node 的菜单 21 行、5 个子菜单；没有 Edit、Add child、Add sibling（卡片的菜单有 Edit 和 Add subtask）；没有一项显示快捷键。 | 实测菜单（第 3 节选 6 的左图）。`mapview/menus.ts:51-112`。 | 重排：最上面 Edit / Add child / Add sibling；剪贴一组；标记一组；其余收进 Branch ▸、Turn into ▸、More ▸；每项后面带快捷键。 | 中 | 中：smoke 里钉死了菜单内容，要一起改；用惯的人要重新找一次。 | 选 6 |
| B3 | **快捷键没有地方查。** 悬停键 `1 2 3 0 B W D T`、Ctrl+;、`/`、空格、F2、Alt+←、Ctrl+K、Ctrl+.、Ctrl+Alt+1-3、Ctrl+Alt+H、双击空白建笔记、右键拖动平移、Ctrl+滚轮缩放、把 Node 停在看板卡片上变成它的子任务：都只写在设计文档里。 | 全部源码里没有帮助或快捷键面板（搜 shortcut / help 只有注释）。顶栏的 To-do 按钮提示里没写它的键 Ctrl+1（`note/pm/topbar.ts:65` 对 `note/pm/commands.ts:559`；旁边的 Bold、Bullets 都写了键）。 | 一个“快捷键和手势”面板：顶栏右边一个 `?` 按钮、命令面板一条命令、空白处右键一项。内容是一张数据表，按“地图 / 笔记里 / 卡片 / 手机手势”分栏。菜单项的快捷键也从这张表来。 | 中 | 低 | 否（新增，不改旧用法） |
| B4 | **没有“看全图”，不知道现在缩放多少。** Ctrl+0 是 100%，Ctrl+减号可以一直缩到 10%，整张图变成一个小点（下图）；Recentre 只到中心 Node 和第一层分支。没有“放到刚好看全”“放到选中的”，也没有百分比。 | `mapscreen.ts:2121-2123`；`zoom.ts:5`（最小 0.1）。 | 加 Shift+1 = 看全图、Shift+2 = 看选中的（和 Obsidian Canvas 一样）；顶栏右边一个百分比小按钮，点开是 Fit all / Fit selection / 100%；也进空白处右键菜单和命令。 | 中 | 低 | 选 7 |
| B5 | **空白处右键几乎是空的。** 只有 Paste、Paste as separate notes、Recentre。新建笔记只能靠双击空白（没人告诉你）；顶栏、分支标签、小地图的显示开关只在命令面板里，小地图和分支标签关掉以后屏幕上没有任何入口能开回来。手机点空白只有 Paste。 | `mapview/menus.ts:138-152`；`mapview/toolbar.ts:117`（手机空白菜单只有 Paste 和 Sprint）；`commands.ts:121-123`（三个 Show / hide 命令）。 | 空白处右键加：New note、New Node、Search、Fit all、View ▸（Format toolbar、Branch tabs、Minimap、Outline 打勾开关）、Keyboard shortcuts。手机空白小菜单加 New note。 | 小到中 | 低 | 否 |
| B6 | **命令面板里没有地图的基本动作。** 有 21 条命令，但没有 Add child、Add sibling、Fold、Show this branch only、Fold to level、Turn into Kanban、Undo、Zoom、Fit、Multi-select、Copy link。所以不能在 Obsidian 里给它们改快捷键，手机上也不能把它们放进 Obsidian 的工具条。另外有 3 条调试命令（Debug: copy note size report、Debug: copy speed report、Save clipboard formats to a note）和日常命令混在一起。 | `commands.ts:65-127` | 加大约 15 条地图命令（都已经有内部动作，只是登记）；3 条调试命令名字统一以 “Debug:” 开头并排在最后。 | 小到中 | 低 | 否 |
| B7 | **Node 上的小标记没有说明。** 一个 Node 上可能有 6 种小标记：状态圈、优先级数字、Ref、Sprint 图钉、🔗 数字、笔记图标。鼠标停在上面什么都不显示。空心橙圈表示“下面有任务在做”要自己猜。 | 画出来的图里没有一个 `<title>`（实测 0 个）。 | 每种标记加悬停说明，例如 “WIP: 1 of 3 done”“Priority 1 (press 0 to clear)”“In Sprint 1”。只给屏幕上画出来的 Node 加（配合已经做的只画可见部分）。 | 小 | 低（多一点元素，要量一下大图的速度） | 否 |
| B8 | **选中 Node 直接打字没有反应。** XMind 是“点一下再打字就替换标题”。Forma 要先按空格、F2 或双击。 | 实测：选中 Node 按字母键没有反应。XMind 说明见第 4 节。 | 这和悬停键（按 1 2 3 B W D T 改优先级和状态）冲突，悬停键是 2026-12-15 定的。建议现在不改，写进快捷键表。 | 无 | 无 | 否（只是记下来） |

选中一个 Node：顶栏的格式按钮全灰，右下角是小地图和 + ↳：

![选中 Node](ui-ux-review/desktop-node-selected.png)

缩到最小（10%）时整张图：

![缩到 10%](ui-ux-review/desktop-zoomed-out.png)

### C. 看板和 Sprint 框

| 编号 | 问题 | 证据 | 建议 | 工作量 | 风险 | 要选 |
|---|---|---|---|---|---|---|
| C1 | **看板标题栏有两组没有名字的开关。** `Auto / All / None` 和 `Left column / Top bar` 直接排在标题旁边，没有写它们管什么；鼠标停上去的提示写的是 “Swimlanes”，词汇表里这个词是 Lane。旁边的 Display 面板里每一行反而都有名字。 | 截图见下。`board/inplace.ts:59`、`63`。 | 两组开关搬进 Display 面板，成为 “Lanes” 和 “Lane style” 两行。标题栏只留：名字、进度、Display、⋯。文件里存的东西不变。 | 中 | 低 | 选 4 |
| C2 | **看板和 Sprint 框是两套长相。** 标题栏排法不同（Sprint 的 Display 掉到第二行）；列标题不同（看板是一条横线上的字，Sprint 是灰色圆角列）；Done 的卡片 Sprint 划线、看板不划；右下角拖动角的样子不同；“选中的开关”有三种画法。 | 截图见下。`styles.css:427`、`634-635`、`816`（三种 `aria-pressed` 样式）。 | 一个共用的标题栏、一个共用的列标题、同一种卡片下方小字、同一种开关。卡片本身已经共用（`cards/`），这次是外框。 | 中到大 | 中：两个 1,300 行的文件都要动（`mapview/localboards.ts`、`sprintboxes.ts`），一次只能一个线程做。 | 选 4 |
| C3 | **“Mind Map” 按钮的名字。** 看板右上角的按钮写 “Mind Map”，意思是“变回思维导图”；右键菜单里同一个动作叫 “Turn into Mind Map”；笔记框菜单里叫 “Turn into mind map”。 | 实测菜单；`mapview/menus.ts:98`；`note/actions.ts:34`。 | 都叫 “Turn into mind map”；按钮收进 ⋯。 | 并入 C1 和 E1 | 低 | 否 |
| C4 | **卡片不能用键盘走。** 选中卡片后方向键没有反应；Node 可以用方向键走。 | 实测。`mapview/localboards.ts:314`（`keyOn`）。 | 方向键在同一列上下走、左右换列。不急，排在后面。 | 中 | 低 | 否 |
| C5 | **暗色主题下“选中的开关”可能看不清。** 选中的那一格用的是“主背景色 + 淡阴影”，底槽是“次背景色”。Obsidian 默认暗色主题里这两个颜色很接近。 | `styles.css:427`。smoke 页面的暗色截图里几乎分不出哪个被选中。**这是推断**：smoke 页面的颜色不是 Obsidian 的，要在真的 Obsidian 暗色主题里看一眼再决定修不修。 | 选中的那一格用强调色的淡底或加一条边。和 C2 的“同一种开关”一起做。 | 小 | 低 | 否 |

看板标题栏和打开的 Display 面板：

![看板标题栏](ui-ux-review/board-header.png)

Sprint 框：

![Sprint 框](ui-ux-review/sprint-header.png)

### D. 手机（竖屏、触摸）

手机上的笔记页、看板列表、Sprint 列表整体是顺的：先看后改、勾选框够大、半屏和全屏的切换都清楚。问题集中在小地方。

| 编号 | 问题 | 证据 | 建议 | 工作量 | 风险 | 要选 |
|---|---|---|---|---|---|---|
| D1 | **3 处触摸区小于 44 px。** 撤销和重做 36×36；选中菜单和多选条里的 ⋮ 是 37×44；分支标签里短名字的标签宽 33 到 38（高 44）。其余量到的按钮都够。 | 量出来的数字（411×917，Chromium 手机模式）。`mapview/toolbar.ts:54`（36 px）、`93`（左右各 9 px 的留白）；`note/css.ts:170`（`.fn-ftab` 没有最小宽度）。 | 撤销重做改 44；文字按钮和标签加最小宽度 44。smoke 里加一条“屏幕上所有按钮都不小于 44”的检查，以后新按钮也管住。 | 小 | 低 | 否 |
| D2 | **“再点一下”有两种规则。** 笔记框和图片：选中以后再点一下（多久以后都行）就打开。Node：要快速点两下（350 毫秒内）才打字，慢慢点第二下没有反应。 | `space/gestures.ts` 的 `tap`（笔记和图片用 `wasOnly`，Node 用 `DOUBLE_TAP_MS`）；`newnote.ts:9`。实测：两次点按隔 0.6 秒，Node 不进入打字。 | Node 也改成“选中以后再点一下 = 打字”（黑色菜单里的 Edit 保留）；或者不改，只写进快捷键表。XMind 手机版怎么做这次没有查。 | 小 | 中：想点一下看菜单、再点别处的人可能误进打字。 | 选 3 |
| D3 | **两套图标。** 电脑顶栏用 Obsidian 的线条图标；手机键盘上方的格式条和电脑上“选中文字旁的小浮条”用文字符号（`B I U 🖍 • 1. A✕ ⇤`）。同一个功能两种长相。 | `note/select-bar.ts:60`、`note/format-bar.ts:41`（`textContent`）；顶栏用 `platform.icon`。 | 三条栏都用同一张按钮表（`note/pm/topbar.ts` 的 `TOP_BUTTONS`）和同一套图标。 | 小到中 | 低 | 否 |
| D4 | **手机格式条能横向滑动，但看不出来。** 最右边的按钮被屏幕边切掉一半，没有渐隐或箭头。 | 手机笔记页打字时的截图：`⇤` 贴在右边缘。 | 右边缘加一条渐隐。 | 小 | 低 | 否 |
| D5 | **半屏笔记页左上角的灰字。** 那是文件名（样例里是 “Map”）。它不能点，但灰色的一个词放在左上角，看上去像一个标签或按钮。 | `mapview/notepage.ts:201`、`332`（`fn-page-label`，内容是文件名）。 | 不显示文件名，或者改成显示这条笔记所在的分支。优先级低。 | 小 | 低 | 否 |
| D6 | **第一次用没有任何提示。** 新的 space 只有一个 Central Node。双击空白建笔记、长按拖动框选、点 ⋮ 进多选，都要自己发现。 | 源码里没有任何第一次使用的提示文字。 | 一个 space 里只有中心 Node 时，在它下面显示两行淡字提示（电脑和手机各一套），有了第二个 Node 或笔记就不再显示。 | 小 | 低 | 否 |

手机上选中一个 Node（上方是撤销、搜索和分支标签，黑色菜单在 Node 上面）：

![手机选中 Node](ui-ux-review/phone-node-selected.png)

### E. 文字和提示（便宜，一次扫完）

| 编号 | 问题 | 证据 | 建议 |
|---|---|---|---|
| E1 | **Node 写成了 node。** | “Turn each paragraph into a node”“Turn into one node”（`note/actions.ts:40`、`45`）；“Select a node or note to move / tag”（`mapscreen.ts:1092`、`1117`）。 | 都写 Node。`wording.test.ts` 现在只拦 topic，加一条拦小写的 node。 |
| E2 | **大小写两种写法混用。** | 菜单里 “All Floating Nodes”“All Descendants”“Select All”“Turn into Mind Map”“Set as Default Paste”“Paste Options:” 是每个词大写；“Show this branch only”“Fold to level”“Copy as outline”“Take out of note box” 是只有第一个词大写。 | 定一种：只有第一个词大写，专有的词（Node、Kanban、Sprint、Forma）保持大写。 |
| E3 | **“Back to note” 出现在从来不是笔记的 Node 上。** | 普通 Node 的右键菜单里有 “Back to note”。词汇表里它的意思是“把由笔记变来的 Node 变回那条笔记”。 | 不是由笔记变来的 Node 显示 “Turn into note”。 |
| E4 | **带笔记的 Node 上出现 “Turn into mind map”。** | 一个带多行笔记的叶子 Node，菜单里有 “Turn into mind map” 和 “Turn each paragraph into a node”。它本来就在思维导图里，意思其实是“把它的笔记拆成子 Node”。 | 在 Node 上改叫 “Split its note into child Nodes”（或收进 Turn into ▸ 并加一句说明）。 |
| E5 | **mind map / map / Forma space 混用。** | “Forma: make a mind map first; quick capture puts things there.”（`obsidian/capture.ts:92`）；命令叫 “New Forma space”。 | 指文件的地方都说 Forma space；Master map 是词汇表里的词，保留。 |
| E6 | **提示有的带 “Forma:” 有的不带，有的看不懂。** | 带：“Forma: copied.”；不带：“Link copied”“Default paste set”。看不懂：“Forma: cannot find that”（`mapscreen.ts:1076`）、“Nothing to paste that way”（`mapview/clipboard.ts:294`）。 | 都不带前缀（提示就出现在 Forma 里，不用再说是谁）；出错的提示说清楚是什么、怎么办。 |
| E7 | **命令的名字。** | “Paste as separate notes (split at 2+ blank lines)”；调试命令见 B6。 | 命令名不带括号说明；说明放进快捷键表。 |
| E8 | **按钮提示写死了 Ctrl。** | “Undo (Ctrl+Z)” 等（`mapview/toolbar.ts:51`）。 | 现在的设备是 Windows 和 Android，不急；做快捷键表时让同一张表按系统显示 Ctrl 或 ⌘。 |

### F. 记下来、暂时不建议动的

- **Esc 在 Node 标题里是丢掉刚打的字，在笔记框、看板卡片和带表格的 Node 里是保留。** 实测：标题里打 “ZZZ” 按 Esc，字没了；笔记框里打 “QQQ” 按 Esc，字还在。代码在 `space/editing.ts:761`（电脑的标题：`escape: () => finish(!title)`）、`685`（手机的标题文本框）、`space/cardeditor.ts:55`（卡片保留）。这是今天刚定的：选“Node 标题用笔记框的编辑器”时写明“Esc 和现在一样”（[decisions.md](../decisions.md) 2026-12-16 的 A2 一条，[node-title-editing.md](node-title-editing.md) 的盲点第 8 条：“Node 保持放弃，不改你的习惯”）。所以这里不建议改，也不列进要选的；只在快捷键表里把两种意思写清楚。如果用下来觉得别扭，统一成“都保留、反悔用 Ctrl+Z”是一个小 PR，但要先改那条决定。
- **电脑上右下角的 + ↳ 按钮**：和 Tab / Enter 重复，但对新用户是唯一看得见的“怎么加 Node”。保留（B1 做了以后可以搬进顶栏）。
- **小地图盖住右下角的 Node**（200×130，在 + ↳ 上面）：成熟应用的小地图也是盖在图上的。等 B5 有了屏幕上的开关再看要不要缩小。
- **电脑上点笔记框中间就开始打字，要移动得抓顶上 12 px 的细条**：细条在鼠标移上去或选中时才出现。写进快捷键表即可。
- **平移**：滚轮上下、Shift+滚轮左右、右键或中键拖动、Ctrl+滚轮缩放（`drag.ts:114`，`space/gestures.ts:622` 的注释写明照 XMind）。Obsidian Canvas 还有“按住空格拖动”，但空格在 Forma 里是“开始打字”，不改。
- **Daywheel**：它有自己的一套长相（深色、虚线），和 Forma space 不是一个风格。这次没有细查，等规划类视图（周、月、年）开始做时一起定。

## 3. 需要你选的（7 个）

每个都有推荐。可以只回编号和字母。

**选 1（A1）选中笔记框时，Tab 和 Enter 做什么？**

| | 做法 | 说明 |
|---|---|---|
| A（推荐） | Tab 不做事；Enter 开始在笔记里打字；下方 + ↳ 变灰 | 笔记框不会再被误变成 Node |
| B | Tab 不做事；Enter 在旁边新建一个笔记框 | 像“加同级”，但容易连按出一排空笔记 |
| C | 不改 | 保留现在的行为 |

**选 2（A2）电脑上打字时下方的 + ↳ ✓ 圆按钮？**

| | 做法 |
|---|---|
| A（推荐） | 电脑上不显示（手机不变） |
| B | 保留，但固定在右下角不跳 |
| C | 不改 |

**选 3（D2）手机上，已经选中的 Node 再点一下？**

| | 做法 |
|---|---|
| A | 开始打字（和笔记框“再点一下就打开”一样） |
| B（推荐） | 不改：快速点两下或点 Edit 才打字，在快捷键表里写清楚 |

推荐 B，因为手机主要是看和记，误进打字（键盘弹出来挡住半个屏幕）比多点一下更烦。

**选 4（C1、C2）看板和 Sprint 框的标题栏**

![标题栏示意图](ui-ux-review/mock-box-header.png)

| | 做法 |
|---|---|
| A（推荐） | 如图：两种框同一种标题栏，Lanes 和 Lane style 进 Display 面板，不常用的进 ⋯ |
| B | 只做第一步：给看板那两组开关加上名字，其他不动 |
| C | 不改 |

**选 5（B1）选中 Node 时的工具栏**

![工具栏示意图](ui-ux-review/mock-context-bar.png)

| | 做法 |
|---|---|
| A（推荐） | 顶栏按选中的东西换按钮 |
| B | 顶栏不动，Node 旁边出小浮条 |
| C | 不做，只做 B2 的菜单重排 |

说明：已有的调研里，画布类应用（Obsidian Canvas、tldraw、Miro）多数用的是 B 那样的浮条。推荐 A 的理由是 Forma 已经有一条一直显示的顶栏，现在大部分时间空着；用它不会多一个挡住 Node 的东西，位置也不会跟着选中的东西跳。

**选 6（B2）Node 右键菜单重排**

![右键菜单示意图](ui-ux-review/mock-node-menu.png)

| | 做法 |
|---|---|
| A（推荐） | 如图重排，并显示快捷键 |
| B | 顺序不动，只在最上面加 Edit / Add child / Add sibling，并显示快捷键 |
| C | 不改 |

**选 7（B4）“看全图”的键**

| | 做法 |
|---|---|
| A（推荐） | Shift+1 看全图，Shift+2 看选中的（和 Obsidian Canvas 一样） |
| B | Alt+1 / Alt+2（和 Miro 一样） |

注意：Shift+1 在中文输入法下是 “！”，但只在没有打字、焦点在地图上时才起作用。

## 4. 和成熟应用对照

只列和上面的问题有关的。前三行是这次新查的官方说明（2026-12-16 读），其余来自 [research/README.md](../research/README.md) 里已有的文档。

| 方面 | 别人怎么做 | Forma 现在 | 对应问题 |
|---|---|---|---|
| 看全图、看选中的 | Obsidian Canvas：Shift+1、Shift+2，右上角有放大、缩小、Zoom to fit、Reset zoom 四个按钮（[官方说明](https://obsidian.md/help/plugins/canvas)）。Miro：Alt+1、Alt+2、Ctrl+0（[官方说明](https://help.miro.com/hc/articles/360017731033)）。 | 只有 Ctrl+0（100%）和 Recentre | B4 |
| 快捷键在哪里查 | Obsidian Canvas：右上角的控制区里有 Canvas help，列出快捷键。Miro：按 `?` 或 F1 打开快捷键表。 | 没有 | B3 |
| 新建东西 | Obsidian Canvas：双击空白，或者用底部一排图标建卡片。 | 双击空白，或 Tab / Enter | B5、D6 |
| 结束打字 | Obsidian Canvas：点外面或按 Esc 结束编辑。 | Esc 在笔记框和卡片里保留，在 Node 标题里丢掉（2026-12-16 定的） | 第 2 节 F |
| 选中以后直接打字 | XMind：点一下 topic 再打字，替换原来的字（[官方说明](https://xmind.com/user-guide/topic-editing-new)）。 | 要先按空格、F2 或双击 | B8 |
| 选中东西时的工具栏 | OneNote 上方的功能区一直在；Excalidraw 插件的工具条固定在顶部；Notion、Obsidian Canvas、tldraw、Miro 多数只有选中时出现的浮动条（[top-toolbar.md](top-toolbar.md) “盲点检查”一节的调研）。 | 顶栏一直在，但只有文字格式 | B1 |
| 看板的显示选项放哪里 | Notion：右上角一个设置菜单，里面有 Layout、Property visibility、Group、Sub-groups。Linear：一个 Display options（[kanban-ui-research.md](../research/kanban-ui-research.md)）。分组和显示什么在同一个地方。 | Display 面板管一半，Lanes 的两组开关在标题栏上 | C1 |

没有查的：XMind 按 Esc 时是保留还是丢掉（官方说明没写）；这些 App 的手机版这次没有补查（已有的见 [phone-experience.md](phone-experience.md)、[phone-notes.md](phone-notes.md)）。

## 5. 小 PR 计划

按三条线排，同一条线里的 PR 会碰同一批文件，要一个做完再做下一个；不同的线可以同时做。全部不碰保存、同步和文件格式。大部分会改变你看到的东西，怎么合并（要不要合并卡）按开工时 [CLAUDE.md](../../CLAUDE.md) 和 `merge-pr` 的规则，发版由发版线程做。带 “选 N” 的要等对应的选择。

模型和 effort 按 [model-and-effort.md](model-and-effort.md)：小修 Sonnet medium，新功能 Sonnet high。“主要文件”是按现在的代码估的，开工时以当时的代码为准。

**第一条线：按键和浮动按钮**（`mapscreen.ts`、`mapview/toolbar.ts`、`space/editing.ts`、`mapview/topbar.ts`）

| 步 | 内容 | 问题 | 等 | 模型 / effort | 主要文件 |
|---|---|---|---|---|---|
| U1 | 笔记框不再被 Tab / Enter / + 变成 Node（先写失败的测试） | A1 | 选 1 | Sonnet medium | `mapscreen.ts`、`mapview/toolbar.ts`、smoke |
| U2 | 电脑上打字时不显示圆按钮；手机按钮都不小于 44，加 smoke 检查；手机空白菜单加 New note | A2、D1、B5 的手机部分 | 选 2 | Sonnet medium | `mapview/toolbar.ts`、`note/css.ts`、smoke |
| U3 | 看全图、看选中的、缩放百分比 | B4 | 选 7 | Sonnet high | `space/viewport.ts`、`mapscreen.ts`、`mapview/topbar.ts` |
| U4 | 地图命令进命令面板，调试命令排到最后 | B6 | 无 | Sonnet medium | `commands.ts`、`view.ts` |
| U5（快捷键部分已做，2026-12-24：`?` 键、空白处右键、命令；手机手势和顶栏按钮没做） | 快捷键和手势面板（一张数据表，`?` 按钮、命令） | B3、A3、E8 | 无 | Sonnet high | 新文件 `ui/shortcuts.ts`、`mapview/topbar.ts` |
| U6 | 顶栏按选中的东西换按钮 | B1 | 选 5 | Sonnet high（开工前先按选 5 的图写半页设计，改 2026-12-15 的那条决定） | `mapview/topbar.ts`、`note/pm/topbar.ts` |

**第二条线：文字和菜单**（`mapview/menus.ts`、`viewmenu.ts`、`note/actions.ts`、提示文字）

| 步 | 内容 | 问题 | 等 | 模型 / effort | 主要文件 |
|---|---|---|---|---|---|
| W1 | 文字统一：Node 的大小写、菜单大小写、Back to note / Turn into note、提示的前缀和说法；`wording.test.ts` 加规则 | E1 到 E7、C3 | 无 | Sonnet medium | `mapview/menus.ts`、`note/actions.ts`、`mapscreen.ts`、`obsidian/capture.ts`、smoke 里的菜单文字 |
| W2 | 空白处右键：New note、New Node、Search、Fit all、View ▸、Keyboard shortcuts | B5 | U3、U5 之后（要用它们的动作） | Sonnet medium | `mapview/menus.ts`、`mapscreen.ts` |
| W3 | Node 右键菜单重排，菜单项带快捷键 | B2 | 选 6，U5 之后 | Sonnet high | `mapview/menus.ts`、`viewmenu.ts`、`smoke/map.mjs` |
| W4 | 小标记的悬停说明 | B7 | 无 | Sonnet medium | `space/render.ts`、`mapview/badge.ts` |
| W5 | 空的 space 里的两行提示 | D6 | 无 | Sonnet medium | `space/render.ts` 或 `mapview/` 新的小模块 |

**第三条线：看板、Sprint 框、格式条**（`board/inplace.ts`、`mapview/localboards.ts`、`mapview/sprintboxes.ts`、`styles.css`、`note/*-bar.ts`）

| 步 | 内容 | 问题 | 等 | 模型 / effort | 主要文件 |
|---|---|---|---|---|---|
| K1 | Lanes 和 Lane style 进 Display 面板，提示里的 Swimlanes 改成 Lanes | C1 | 选 4 | Sonnet high | `board/inplace.ts`、`cards/displaypanel.ts`、`styles.css`、`smoke/local-board.mjs` |
| K2 | 看板和 Sprint 框共用标题栏、列标题、开关样式（先在真的 Obsidian 暗色主题里看 C5） | C2、C5 | 选 4，K1 之后 | Sonnet high；如果要动两个大文件的结构，换 Opus high | `mapview/localboards.ts`、`mapview/sprintboxes.ts`、`styles.css` |
| K3 | 三条格式栏用同一张按钮表和同一套图标；手机格式条右边缘渐隐 | D3、D4 | 无 | Sonnet medium | `note/select-bar.ts`、`note/format-bar.ts`、`note/pm/topbar.ts` |
| K4 | 卡片用方向键走 | C4 | 以后 | Sonnet high | `mapview/localboards.ts`、`mapview/sprintboxes.ts` |

**会互相撞的地方：**

- `mapview/toolbar.ts`：U1、U2 都改，按顺序做。
- `mapview/topbar.ts`：U3、U5、U6 都改，按顺序做。K3 只碰 `note/pm/topbar.ts` 的按钮表，要排在 U6 前面或后面，不能同时。
- `mapview/menus.ts` 和 `smoke/map.mjs` 里的菜单内容：W1、W2、W3 按顺序做。
- `styles.css`：K1、K2 按顺序做；别的线只加自己的小段。

**建议的开头：** U1、W1、K3 可以同时开（三条线各一个；W1 和 K3 不用等选择，U1 只等选 1）。这三个做完，最吓人的一条和最散的文字就都收好了。

## 6. 没有查的和没把握的

- **没有在真的 Obsidian 里看。** 右键菜单、对话框、按钮的默认样子来自 Obsidian 自己的样式，smoke 页面里没有。所以这次没有评价菜单和对话框“好不好看”，只评价了里面有什么。C5（暗色主题）是从样式表推断的。
- **没有在真手机上试。** 触摸区大小是在 Chromium 的手机模式里量的；Android 上键盘弹起、返回键、Obsidian 自己的底栏会不会挡住东西，没有验证。WebKit（iPhone）没有跑。
- **没有细查的部分：** Daywheel、快速记录面板、设置页、网页版外壳、链接和反向链接的小窗、图片裁剪、表格的拖动改宽。这些只在截图里扫过，没有发现明显问题，但不能说没有问题。
- **看板和 Sprint 框的两个大文件**（各约 1,300 行）没有逐行读，C2 里“哪些地方不同”是对着截图和样式表列的，可能不全。
- **owner 自己最在意的痛点还没有给。** 这份排名是按“一天里碰到几次”和“碰到时有多吓人”排的。如果实际用下来最烦的是别的，排名应该跟着改。
