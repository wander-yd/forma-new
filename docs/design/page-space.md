# 页面式 Forma space（不一定有中心 Node）

**状态：设计中（2026-12-18）。** 已选：新建 Forma space 默认是页面，另有"新建思维导图"命令；页面标题和文件名双向一样（都是 2026-12-18）。旧文件照旧打开，另加"变成页面"命令，整张导图原样留在页面上（§4 选择 3，§5b）。PG1 已合并（#249：页面标题、日期、新建思维导图、回到顶部；旧文件不变）。PG2 已合并（#260：标题和文件名双向一样，§5）。PG3a 已合并（#265：分支标签、路径条、大纲、小地图、标签页名认识页面）。PG3b 已做（快速记录 Inbox、Sprint 领域、子任务拖出、搜索路径、移到…；PR 自己合并）。PG4a 改了（2026-12-19，你的决定）：不做特别的"导图中心"，改成任何浮动 Node 都能两边长（§5c）；PG4a 已合并（#268）。PG4b 已做（"变成页面" / "换回导图"，§5b 用 §5c 的两边平衡 Node 做；PR 等合并卡）。

> 仓库里的这份是正本。相关：[file-name-follows-root.md](file-name-follows-root.md)（文件名跟中心 Node，FN1-FN17），[outline-view.md](outline-view.md)（分支标签 O1、大纲 O2、小地图 O6），浮动 Node 的 F1-F4（PR 242 起），[decisions.md](../decisions.md)。

## 1. 你要的

"像 OneNote 那样 space 从左上角开始（并且作为标题和文件名），因为不是每一个 Forma space 都要从中心 Node 开始。"

OneNote 一页：左上角是页面标题，标题下一条线和一行小字（日期、时间），其余是自由摆放的内容框。没有中心。页面列表里显示的名字就是这个标题。

## 2. 样子

![桌面：左上角标题 = 文件名，下面是日期，其余自由摆放](page-space/page-desktop.png)

![手机直屏：打开时停在左上角，从上往下读](page-space/page-phone.png)

- **标题**：左上角，大字，下面一条线。点（手机：点一下）就能改，Enter 或点别处结束。标题就是文件名，两边永远一样（§4 选择 2，§5 怎样做到）。新页面标题是空的，灰字显示文件名（`Untitled 3`）。
- **日期**：标题下一行小字，页面建立的日期和时间（OneNote 一样）。只显示，不能改。
- **其余**：笔记框、Node（可以按 Tab 长分支，像一张小导图）、看板、Sprint 框、图片、文件，全部自由摆放，跟现在的浮动 Node 和笔记框一样。没有中心 Node，没有从中心拉出来的线。
- **打开**：第一次打开停在左上角，100%（手机也是），不是"整张缩小放进屏幕"。记住的位置（ViewMemory）照旧优先。
- **回到中心 → 回到顶部**：右上角按钮、空白右键菜单、命令，都变成"回到顶部"（左上角，100%）。Shift+1 "整张放进屏幕" 照旧。
- **标签页名**：只显示文件名（= 标题）。现在的 "文件 · 看到的主分支" 在页面里没有主分支，就不加后半。
- **新内容放哪**：双击 / 双击屏幕照旧在那里新建笔记框。顶栏 "新建笔记"、手机 "+"、粘贴（没有选中东西时）放在已有内容下面、靠左（标题下方第一块空地）。

## 2b. 参考（REA，2026-12-18）

- OneNote：每页左上角是标题，下面是建立的日期和时间（可以改，也可以删掉不显示）；没有标题的页面在页面列表里叫 "Untitled page"。来源：[Change or remove the page creation date or time in OneNote](https://support.microsoft.com/en-us/oneNote/change-or-remove-the-page-creation-date-or-time-in-onenote)、[Incorrect date and time on default Untitled page](https://techcommunity.microsoft.com/t5/OneNote/Incorrect-Date-and-Time-issue-on-default-Untitled-page/m-p/201314)。
- Obsidian：笔记顶上的 inline title 就是文件名，改一个就是改另一个（文件名不允许的字不能打）。另一个方向（标题写在文件里、文件名跟着）要靠社区插件，例如 [Title sync](https://community.obsidian.md/plugins/title-sync)、[Update title on rename](https://community.obsidian.md/plugins/update-title-on-rename)。Forma 的页面是两样都要：标题存在文件里（XMind 要），又和文件名永远一样。
- 文件名跟标题时 Syncthing 的问题、改名时机：见 [file-name-follows-root.md](file-name-follows-root.md) §3，这里照用。

## 3. 所有假设有中心 Node 的地方（读 `main` 0.4.80，2026-12-18）

数据里每个 `.forma` 文件都有 `sheets[0].rootTopic`（XMind 格式要求），浮动 Node、笔记框、看板、Sprint 框、图片都挂在它的 `detached` 下，位置以它的中心为原点。代码里约 60 个文件读 `rootTopic`，绝大部分只是把它当"整棵树的顶"，**这些不用改**（见 §5 的做法：页面仍然有这个 root，只是不把它画成 Node）。真正把它当成"看得见的中心 Node"的地方：

| # | 地方 | 今天做什么 | 页面里要怎样 |
|---|---|---|---|
| 1 | 新建：`main.ts` `newMindMap`、`xmind.ts` `newXmind`、网页版新建 | 建 `Untitled.forma`，root 叫 `Central Node` | 默认建页面；另加命令"新建思维导图" |
| 2 | 排版：`layout.ts` `layoutTree` | root 画在原点正中，主分支左右分；原点左边的浮动 Node 向左长 | root 画成左上角的标题（左上角在原点）；浮动 Node 都向右长（拖放记下的 `growSide` 照旧优先） |
| 3 | 画图：`space/render.ts`、`space/font.ts`、`space/editing.ts`（深蓝底白字、22px） | root 是深色圆角框 | 画成标题 + 线 + 日期，没有框；改标题用同一个编辑框，换样式 |
| 4 | 回到中心：`space/centre.ts` `centreRect` | 中心 Node 和第一层分支 | 回到顶部：标题左上角，100% |
| 5 | 第一次打开：`Viewport.open` | 整张放进屏幕 | 停在左上角，100% |
| 6 | 标签页名：`space/tabname.ts` | 文件 · 中间的主分支 | 只有文件名 |
| 7 | 文件名：`store/rootname.ts`、`store/filename.ts`（`DEFAULT_ROOT = 'Central Node'`）、`FileSaver.nameAfterRoot`、设置和命令"Name file after central Node" | 中心 Node 标题改了，文件跟着改（规则 A：只跟 `Untitled…` 和同名文件） | 页面：标题改了文件**总是**跟着改（不管设置、不管原来叫什么）；本机在 Obsidian 改文件名，标题跟着变（§5）；空标题不改名。导图照旧用规则 A |
| 8 | 键盘：`edit.ts` `addSibling`/`addChild`、`mapscreen.ts` 方向键 | 什么都没选时方向键选中 root；root 上 Tab/Enter 加主分支；删掉浮动 Node 后选中 root | 方向键选左上角第一个东西；标题上 Tab/Enter 只结束编辑；删掉后什么都不选 |
| 9 | 拖放：`space/nodedrag.ts`、`drop.ts` | 拖到 root 上变主分支；root 不能拖 | 标题不是放下的目标，放在上面 = 浮动；标题不能拖 |
| 10 | 菜单：`mapview/menus.ts`（`isRoot`）、`viewmenu.ts`、顶栏 | root 没有剪切、删除、优先级、Sprint；有"变成看板" | 标题没有 Node 菜单；右键标题只有"重命名"和"复制链接" |
| 11 | 只看一个分支 + 标签：`space/focus.ts`、`mapview/branchtabs.ts`（O1）、F1-F4 浮动 Node | 标签是 "全部 + 每个主分支"；F 系列加"浮动" | 页面里标签是 "全部 + 每个有分支的顶层 Node"；没有单独的"浮动"标签（全都是浮动的）。和 F2 一起定，不重复做 |
| 12 | 大纲：`outline/rows.ts`、`outline/panel.ts`（O2） | root 一行，下面主分支，再一组 "Floating" | 顶上是页面标题，下面直接是顶层 Node 和笔记框（按位置从上到下），没有 "Floating" 组 |
| 13 | 小地图 `mapview/minimap.ts`、远看 `space/far.ts` | root 用自己的颜色/粗条 | 标题画成一条横线 |
| 14 | 快速记录：`capture.ts` `inboxOf` | 没选分支时建主分支 `Inbox` | 页面里 `Inbox` 建成顶层 Node，放在内容下面靠左 |
| 15 | Sprint 框"按领域分行"：`sprint/cards.ts` | 领域 = 主分支 | 领域 = 顶层 Node（不算笔记框、看板、Sprint 框、图片） |
| 16 | Sprint 子任务拖出：决定 2026-12-15 | 主分支卡片的子任务变成主分支 | 变成顶层 Node，放在它下面 |
| 17 | 看板：决定 2026-12-15 "中心 Node 的看板不动" | root 可以变成看板 | 页面标题不能变成看板 |
| 18 | 搜索 `search/entries.ts`、搜索副本 `search/copy.ts` | 路径里有中心 Node 标题 | 路径不含页面标题（它就是文件名）；搜索副本第一行照旧写文件名 |
| 19 | 笔记 → 导图：`note/convert.ts`、`note/source.ts`（`ROOT_TITLE`） | 没有标题的列表得到 "Central Node" | 不变：这是页面上的一棵小导图，不是页面本身 |
| 20 | 同步和改名：`store/mapstore.ts`（同一个 root id = 同一张图，FN11）、`store/merge.ts` | 认 root id | 不变：页面的 root id 一样用。页面标记是 root 上的一个字段，合并照现在的字段规则 |
| 21 | 链接 `[[文件#^id]]` | 指向 root = 中心 Node | 指向页面 = 回到顶部 |
| 22 | XMind 导出 / `.xmind` 文件 | — | 导出时页面标题是中心主题，其余是浮动主题，XMind 能打开。`.xmind` 文件永远是导图，不能变页面 |
| 23 | 手机：空白处点一下的小条、`⋮`、手机看板列表 | 有"回到中心" | "回到顶部"；其余不变 |

## 4. 要你选的（一次一张卡）

1. **新建的默认**（已选 2026-12-18）：默认页面，另有"新建思维导图"命令（中心 Node 的老样子）。文件夹右键菜单两个都有。
2. **标题和文件名**（已选 2026-12-18：A 双向）：改标题 = 改文件名；在 Obsidian 里改文件名，标题跟着变。两边永远一样，像 Obsidian 笔记的标题。（另两个是：单向，同现在导图的规则 A；分开管。）中心 Node 导图照旧用规则 A。
3. **旧文件**（已选 2026-12-18：B）：旧文件照旧打开、文件不被改；另加"变成页面"命令，整张导图（中心 Node 连左右分支）原样留在页面上，左上角加标题。（另两个是：不加；加，但中心 Node 变成标题、主分支各自散开。）

## 5. 怎样存（设计线程决定，不问你）

- **页面仍然有 root。** `sheets[0].rootTopic` 就是页面：它的 `title` 是页面标题，它的 `detached` 是页面上的所有东西。这样 XMind 格式不变，所有按 root 走的代码（查找、撤销、合并、链接、FN11 认同一张图）照旧。
- **页面标记**：root 上加 `formaPage: { created: "<ISO 时间>" }`。有这个字段 = 页面；`created` 是标题下的日期。旧文件没有这个字段 = 中心 Node 导图，打开、显示、保存完全照旧，一个字节都不改，直到你自己编辑它（编辑时也不会加这个字段）。
- **标题 = 文件名（双向）**：标题存在 root 的 `title` 里（XMind 导出、搜索副本、旧版本都读得到）。
  - 在页面上改标题：用 FN 那套（FN1、FN3-FN10、FN12、FN14-FN17）改文件名，但对页面**总是**跟（不看设置"File name follows"，也不看原来的名字是不是 `Untitled`）。清理后的文件名和标题不同（例如标题里有 `/`）时，标题保留你打的字，文件名用清理过的。
  - 在本机 Obsidian 里改文件名（文件列表、命令、别的插件；Obsidian 的 `rename` 事件）：把 root 的 `title` 写成新文件名（一次保存，一个撤销步骤），除非新文件名就是现在标题清理后的样子（上面那种情况，不改标题）。文件夹移动不改标题。
  - 同步带来的改名：Syncthing 没有"改名"，另一台设备看到的是旧文件没了、新文件来了，标题已经在新文件里，所以不写任何东西（FN2 一样），不会两台设备来回改。
  - `names`（最近 10 个文件名）和 FN11、FN16 照旧，旧名字回来照样合并。
- **原点**：页面里浮动东西的 `position` 仍然以原点为准，原点就是标题的左上角。新内容的 y 从标题下面开始。
- **root 上的 `attached`（主分支）**：Forma 在页面里不建主分支。万一有（旧版本 Forma 在另一台设备上对页面按了 Tab），就像今天的右边主分支那样，从标题右边长出来，不丢、不藏。
- **旧版本 Forma 打开页面**：会把页面画成一个叫标题名字的中心 Node，浮动东西照样在。数据不丢。两台设备都用 BRAT 更新，这段时间很短。

## 5b. 页面上的导图中心和"变成页面"（选择 3）

**页面上的导图中心。** 页面上一个顶层 Node 可以带标记 `formaCentre: 1`：它像今天的中心 Node 一样画（深色框、大字），主分支左右两边分（同 `layoutTree` 的规则：XMind 的左右个数、`formaColour` 颜色、左边从下往上），只是整体放在它的 `position` 上，不在原点。只有"变成页面"会做出这种 Node（没有新菜单项，不多加 UI 字）；它可以像别的 Node 一样拖动、删除、撤销。

**变成页面**（右键空白处、命令，只在中心 Node 导图里有；`.xmind` 没有）。一个撤销步骤，存一次：

1. 新建一个 Node（新 id），把旧 root 身上除了 `id`、`children.detached` 以外的东西都搬过去：标题、笔记、标签、优先级、看板设置、样式、主分支（`attached`）、左右个数（`formaRight` 之类）。它带 `formaCentre: 1`。
2. 旧 root 留着原来的 id，变成页面：加 `formaPage: { created: 现在 }`，标题 = 文件名（双向规则）。保留 root id 是为了同步：另一台设备上还没换的旧版本、Syncthing 的冲突副本、旧名字回来（FN11）都靠 root id 认出是同一张图。
3. 位置不动：算出旧图里所有东西（中心 Node、分支、浮动东西）合起来的左上角，整体平移，让它落在标题下面靠左；中心 Node 和每个浮动东西的 `position` 都加同一个平移量。看起来就是原来那张图，上面多了标题。
4. 指向旧中心 Node 的链接（`[[文件#^旧 root id]]`）以后打开页面顶部（中心 Node 换了 id）。很少有人链接中心 Node，算可以接受；写进发版说明。
5. Sprint 框"按领域分行"、分支标签、大纲、快速记录的 Inbox：页面里有导图中心时，它的主分支算领域 / 标签 / Inbox 的位置（只有一个导图中心时；有好几个时用顶层 Node，见 §3）。所以 Life 那种主图换过去，Sprint 的分行不变。

**换回导图**（只在页面里正好有一个导图中心时有）：反过来，导图中心的东西搬回 root，`formaPage` 去掉，其他浮动东西留在原处（整体平移回去）。有几个导图中心时不提供；撤销总是可以。

## 5c. 浮动 Node 两边长（PG4a，2026-12-19 你选的，代替 §5b 的"导图中心"）

你说："浮动 Node 也应该能两边长"，而且是两种方式：

- **手动（所有浮动 Node 都是，不用开关）**：子 Node 拖到浮动 Node 的另一边就留在那边，不会被重排。每一边按子 Node 的顺序从上往下。Enter 新加的兄弟跟它在同一边；Tab 新加的在本来那边。拖回本来那边就忘掉。
- **自动平衡（像 XMind）**：右键 → Branch → "Balance both sides"（打勾 / 取消；顶栏和手机的 Branch 也有）。打勾后左右自动分，像中心 Node 的主分支（右边从上往下，左边从下往上），拖动只改顺序。取消后每个子 Node 回到之前手动放的那一边。
- **怎样存**（线程决定）：子 Node 上 `formaAway: 1`，只在它在本来那边的另一边时才写（相对的：浮动 Node 拖过中心 Node、本来那边换了，整个连同左右一起翻）；浮动 Node 上 `formaBalanced: 1`。只有浮动 Node 的直接子 Node 有边，更深的跟着父 Node 长。旧文件没有这两个字段，画法和文件一个字节都不变。
- **本来那边**（home side）：照旧，拖放时记下的 `growSide` 先；导图里在中心 Node 左边的浮动 Node 向左长；页面上向右。
- **不变的**：中心 Node 的导图照旧自动平衡；看板、Sprint 框、图片、笔记框、折起的 Node 照旧。浮动 Node 的位置是它自己的中心，换模式时它不动。
- **PG4b** 变成用这个：旧中心 Node 变成页面上的一个浮动 Node，打开"自动平衡"，所以看起来还是原来那张图。Sprint 领域、分支标签、Inbox 跟着它的主分支（§5b 第 5 点）在 PG4b 里定。

## 6. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 一台设备是旧版本 | 页面被画成中心 Node 导图 | 数据不丢（§5）；发版说明提醒两台都更新 |
| 标题里有 `/ : ? # [ ]` 等 | 文件名不能用 | 用 FN6 的清理：文件名里换成空格，标题保留你打的字（选择 2 的 A 里，在 Obsidian 改名后标题会是清理过的文件名） |
| 空标题 | 文件名 | 不改名，保持 `Untitled N`（FN8 一样） |
| 页面在另一台设备上被改名 | 双向会不会来回改 | 只有本机 Obsidian 的改名事件才写标题；Syncthing 带来的改名是"旧文件没了、新文件来了"，标题已经在新文件里，不再写 |
| 内容放在标题左边或上面（负坐标） | 回到顶部看不到 | 允许（拖过去就是那样）；"回到顶部"对准标题；Shift+1 能看全部 |
| 手机直屏宽度 | 宽的表格、看板超出屏幕 | 和今天一样左右拖；打开停在左上角 |
| 换成页面后，另一台旧版本 Forma 打开 | 看到一个叫文件名的中心 Node，原来的中心 Node 变成浮动 Node（单边长） | 数据不丢；更新后就对了 |
| 换成页面时另一台设备同时在改这张图 | 两边合并 | root id 不变，照 FS12/FS13 合并；冲突时照旧留冲突副本，不丢 |
| 浮动 Node 计划 F1-F4 | 标签"浮动"在页面里没有意义 | §3 第 11 行；F2 做标签时按页面规则处理 |
| 很多东西都读"主分支"（颜色、Sprint 领域、标签） | 页面没有主分支 | 一律用"顶层 Node"代替（§3） |

## 7. 小 PR 计划

| 步骤 | 做什么 | 看得见 | 合并 | 模型 |
|---|---|---|---|---|
| PG0 | 这份设计（只有文档） | 否 | 自己合并 | — |
| PG1 | 页面标记和画法：`formaPage`、新建默认页面、"新建思维导图"命令（插件 + 网页版）、标题和日期画在左上角、浮动东西向右长、打开停在左上角、回到顶部、标签页名、标题上不能放/拖、键盘（§3 第 1-10 行）。先写失败的测试：`layout.test.ts`、`centre.test.ts`、`tabname.test.ts`、`edit.test.ts`；smoke "new page (desktop, phone)"、"old map opens unchanged" | 是 | **合并卡**（`.forma` 格式加字段） | Opus 5.5 high |
| PG2 | 改标题 = 改文件名，页面总是跟；页面在本机 Obsidian 改名后标题跟着变（§5）；设置和命令的字。测试在 `store/rename.test.ts`、`store/oldnames.test.ts` | 是 | **合并卡**（文件保存、同步） | Opus 5.5 high |
| PG3 | 其余地方用"顶层 Node"代替主分支：分支标签（和 F2 对齐）、大纲、小地图、快速记录 Inbox、Sprint 领域、Sprint 子任务拖出、搜索路径、菜单（§3 第 11-18、23 行） | 是 | 自己合并（不碰保存和格式） | Sonnet 5.5 high |
| PG4a | **改为 §5c：任何浮动 Node 两边长（手动 + 自动平衡），2026-12-19。** 原计划：页面上的导图中心：`formaCentre` 的排版和画法（两边分支、颜色、左右个数）、领域 / 标签 / Inbox 跟着它（§5b 第 5 点）。测试 `layout.test.ts`（和原点上的中心 Node 排得一模一样，只差平移） | 是 | **合并卡**（`.forma` 格式加字段） | Opus 5.5 high |
| PG4b | **已做（2026-12-19，`src/centre.ts`，用 §5c 的平衡 Node，标记 `formaCentre`）。** "变成页面" / "换回导图"命令（§5b）。测试：换过去再换回来，文件内容除了 `position` 平移外和原来一样；smoke "turn a map into a page (desktop, phone)" | 是 | **合并卡**（改文件内容） | Sonnet 5.5 high |

顺序：PG1 → PG2 → PG3 → PG4a → PG4b。PG3 要等 F2（浮动 Node 标签）合并后再做，避免两边改同一处。每一步都先看 `main` 上空着的版本号。

## Deviations

- 标题下的日期：OneNote 有，你的截图里也有，所以显示（只读；OneNote 能改，Forma 先不做）。如果不要，PG1 去掉一行就行。
- "变成页面"后页面保留旧 root 的 id，中心 Node 拿新 id（为了同步认得出是同一张图）；代价是指向中心 Node 的链接以后打开页面顶部。
- 导图中心只能由"变成页面"做出，不加"设为中心"之类的菜单项（少一个 UI 字）；你想要时再加。
- 页面不看设置"File name follows the central Node"：你选的是"永远一样"，关掉设置会让两边不一样。设置只管导图。
- 空标题的页面在标题处灰字显示文件名，不改名（同 FN8）。
- 标题上 Tab / Enter 只结束编辑，不新建东西（OneNote 的 Enter 会跳到正文；Forma 正文是自由摆放的，没有"下一行"）。
- PG2（建造时）：页面标题是 `Central Node` 也照样改文件名（页面的默认是空标题，不是 `Central Node`）。
- PG2：手动改的文件名超过 60 个字或带清理会改的字时，标题就是整个文件名，文件不再被改短（标题和文件名一字不差就算一样）。
- PG2：只改大小写的手动改名也改标题；只改大小写的标题仍不改文件名（FN10）。
- PG2：Obsidian 报的改名，如果新文件的 `names` 第一个已经是新名字（另一台设备改的名、写的标题），这里什么都不写。Syncthing 先挪文件、新内容后到、Obsidian 又把它报成改名时，这里的标题可能变成文件名（例如那边"Trip"被占用而叫"Trip 1"）；两边的标题再按平常的合并处理（后改的赢）。少见，记下不处理。
- PG2：没打开的页面被手动改名：后台打开它、写标题（存一次）、再放下；这一步撤销跟着它走（没有标签页能撤销它）。
- PG2：命令"Name file after central Node"在页面里不出现（页面总是一样）；设置的说明多一句"页面总是跟标题"。网页版不改名，照旧。
- PG2：测试放在新文件 `store/pagename.test.ts`（不是计划写的 `rename.test.ts`、`oldnames.test.ts`），smoke 在 `page-space.mjs`。
- PG4a（建造时，2026-12-19）：你改成"任何浮动 Node 都能两边长"（§5c），所以不做 §5b 的 `formaCentre`、深色中心框和"领域跟着导图中心"，后者留到 PG4b。
- PG4a：不读 XMind 自己放在浮动主题上的 `structureClass`（从 XMind 来的旧文件会突然换样子）；平衡用 Forma 自己的字段 `formaBalanced`。
- PG4a：手动时左边也是按顺序从上往下（中心 Node 的左边是从下往上，那是自动平衡的规则）；自动平衡时跟中心 Node 一样。
- PG4a：手动时每一边各自排，好像另一边的子 Node 不在（拖一个到左边，右边的不会跳）；折起按钮在本来那边。
- PG4a：粘贴的分支、用菜单"移到…"、看板或 Sprint 搬进来的 Node 不带边，落在本来那边（同 XMind"粘贴的分支跟着落下的地方"）。
- PG4a：Sprint 子任务拖出后放在它的卡片后面时，落在本来那边，不跟卡片的边。
- PG4b（建造时，2026-12-19）：中心 Node 是页面上的一个浮动 Node（平衡两边，带 `formaCentre: 1`），比原来深一层，所以字和间距略小，没有深色中心框（PG4a 就这样定）；两边的方向和顺序不变。
- PG4b：页面标题变成空的（文件名灰色显示，不改名）；换回导图时页面标题丢掉（它就是文件名），中心 Node 的标题回到 root。
- PG4b：换回需要页面里正好有一个带 `formaCentre` 的 Node；复制出第二个就没有"换回"（撤销一直可用）。领域、标签、Inbox 照样读它们的主分支。
- PG4b：没有位置的浮动 Node 换的时候先给它现在画的位置（它不动）；中心 Node 左边的浮动 Node 换的时候写 `growSide: left`（继续向左长），换回时若还在左边就去掉。
- PG4b：中心 Node 存的"右边几个"（XMind right-number）现在平衡浮动 Node 也读，所以左右分法和导图里一样。
