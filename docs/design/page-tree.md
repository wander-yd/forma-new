# 页面列表：子页一眼看到，顺序自己排（像 OneNote 右边那一栏）

**状态：做到 PT5（2026-12-20）。** PT5（剪切 / 复制 / 粘贴、Move or Copy…、拖到文件夹行搬文件）PR 开着，要合并卡；和这里写的不同的小地方在 decisions.md 的 PT5 条目里。 PT1（计算）、PT2（电脑上只看的列表）、PT3（右键菜单和快捷键写字段）、PT4（电脑上拖动）、PT6（手机：📑 滑出的列表、⋮ 菜单、长按拖动）已做。 范围按主人 12-19 说的定：Notebook Navigator 继续管文件夹，Forma 不做笔记本 / 分区横带，只加 OneNote 右边那一栏页面列表（子页缩进、可折叠、当前页加粗、手动排序）。主人 2026-12-19 选了：做子页时文件**不搬，只标记**（第 12 节）。PT7（Notebook Navigator 自己的菜单里的 Forma 项目：文件夹有 New Forma space / New mind map，.forma 文件有 Make Subpage / Promote Subpage / Move Up / Move Down）已做。

> 仓库里的这份是正本。相关：[page-space.md](page-space.md)（页面：左上标题 = 文件名）、[map-levels.md](map-levels.md)（门）、[path-bar.md](path-bar.md)（路径栏）、[outline-view.md](outline-view.md)（大纲面板）、[../research/architecture-routes.md](../research/architecture-routes.md) 第 6 节（导航栏、Notebook Navigator）、[file-sync.md](file-sync.md)（Syncthing 合并）。

## 1. 你要的

主人 2026-12-19（原话大意）：

- 喜欢 OneNote 的页面导航：一棵页面树，子页缩进在下面，能折叠，当前页加粗，名字太长用“…”。右键菜单有 Rename、Delete、Cut/Copy/Paste、Copy Link to Page、Move or Copy…、New Page、Make Subpage、Promote Subpage、Collapse Subpages、Move Up、Move Down、加宽 / 减窄这一栏；做子页 / 升级也要能**拖**。
- “Notebook Navigator 只管文件夹还是不错的”，OneNote 本来也只能一次开一个笔记本。**喜欢的是 OneNote 不用打开文件夹就能看出嵌套关系**（页 > 子页）。
- “OneNote 还可以**手动排序**，Notebook Navigator 不可以。”

所以 Forma 要加的只有一样：**每个 Forma space 右边一栏页面列表**，列出这个文件夹里的页面，嵌套一眼看到，顺序自己排。文件夹的管理（建、改名、找）照旧用 Notebook Navigator。

## 2. 样子

电脑：右边一栏，像 OneNote。顶上是文件夹名和 ↑（去上一层文件夹的列表）、“✎ Page”（新页面）。右键菜单照 OneNote 的项目：

![电脑：右边的页面列表和右键菜单](page-tree/desktop.png)

拖动：上下拖 = 换位置；往右 = 深一层（变子页），往左 = 浅一层（升级）。蓝线左端在哪一层，放下就是哪一层：

![拖动：蓝线左端定层次](page-tree/drag.png)

手机竖屏：右上角 📑 打开从右边滑出的同一份列表（48 px 一行，每行右边 ⋮ 是同一份菜单）：

![手机：📑 打开页面列表](page-tree/phone.png)

规则：

1. **列表里有什么**：打开的这个文件所在文件夹里的每个 Forma 文件（页面和思维导图；`.xmind` 也列，但只能看、不能排、不能做子页，菜单里有 Convert to .forma）。**子文件夹**也列在里面（📁 一行，默认折起，点 › 展开就看到里面的页面和它们的子页，不用去 Notebook Navigator 打开）。不列：搜索副本文件夹、冲突副本（`… (conflict …).forma`、`.sync-conflict-`）、Markdown 笔记（它们留在 Notebook Navigator）。
2. **顺序**：你排的顺序（第 5 节怎样存）。从没排过的文件（别处新建、Syncthing 刚送来）排在最后，按建立时间。子文件夹排在页面后面，按名字（文件夹不是 Forma 文件，没有地方放它的顺序；见偏离 a）。
3. **当前页**加粗、灰底；打开别的页面，列表跟着换，并展开到它那一行、滚到看得见。
4. **折叠**：有子页的行左边有 › / ⌄。折叠只记在这台设备上（像笔记框大小，`kept sizes` 那一套），不写进文件，所以不会因为折一下就让 Syncthing 传文件。
5. **太长的名字**一行，末尾“…”；电脑上停一下显示全名，手机上全名在 ⋮ 菜单顶上。
6. **点一行** = 在这个标签页打开；Ctrl/Cmd+点 = 新标签页（Obsidian 的习惯）。
7. **这一栏**：电脑上拖左边的边改宽窄（记在设备上），顶栏一个 📑 按钮开关；窗口窄于 700 px 时默认关着，打开时盖在页面上面。手机竖屏只用 📑 滑出。
8. **标题就是名字**：页面的名字 = 标题 = 文件名（PG2 已经做成两边一样）；思维导图显示文件名。

## 3. 别的 App 怎么做（REA，2026-12-19）

| App | 查到的 | 来源 |
|---|---|---|
| OneNote（Windows） | 把页的标签往右拖到标题缩进 = 子页；子页最多两层；主页折叠后连子页一起拖；页的位置就是你拖到的位置（一条横线指示放哪）；右键 Delete 删一页 | [Create a subpage in OneNote](https://support.microsoft.com/article/2dd0fbd9-5e2f-4162-b53b-66d0c41b0873)、[Organize your notes](https://support.microsoft.com/en-us/onenote/organize-your-notes)。删除主页时子页怎样，官方页没写 |
| OneNote（看行为） | 子页只是“缩进一级”：页列表是一条平的清单，每页带一个层次。升级、降级不改变它在清单里的位置，只改缩进；下面同一层的页跟着归到它下面 | 主人截图 + 上面的帮助页（拖的方向帮助页前后说法不一致） |
| Notion | 侧栏把一页拖进另一页 = 嵌套；拖出来 = 取消；侧栏每页有折叠；把带子页的页拖进 Trash 会把子页一起移进 Trash | [Navigate with the sidebar](https://www.notion.com/help/navigate-with-the-sidebar)、[Create a subpage](https://www.notion.com/help/create-a-subpage) |
| Notebook Navigator 3.6.2（读源码，提交 4741e03） | 默认显示 Obsidian 认识的所有文件类型（Forma 注册了 `.forma`，所以看得到）；**文件夹笔记只认 `.md`、`.canvas`、`.base`**（`src/types/folderNote.ts`）；**手动排序把位置写进 Markdown 的 frontmatter，非 `.md` 文件一律跳过**（`src/utils/manualSort.ts`），所以 `.forma` 排不了；它自己的右键菜单不触发 Obsidian 的 `file-menu`，别的插件要用它的 Menus API（`registerFileMenu`、`registerFolderMenu`）加项目；Metadata API 能读写文件夹颜色 | [GitHub 源码](https://github.com/johansan/notebook-navigator)、`docs/api-reference.md` |
| Obsidian 文件夹笔记的做法 | “文件夹里放一个同名笔记”当这个文件夹的页（Notebook Navigator 的 Convert to folder note 就是建同名文件夹、把文件搬进去） | 同上 |

结论：OneNote 的子页是**页上的一个层次**，不是容器；顺序是页自己的位置。Notion 是真的容器。Notebook Navigator 两样都只给 Markdown 做，`.forma` 拿不到，所以 Forma 要自己做这一栏。

## 4. 今天已经有的，不重复

| 已有的 | 管什么 | 和页面列表的关系 |
|---|---|---|
| Notebook Navigator / 文件管理器 | 整个库的文件夹和文件 | 照旧管文件夹。列表不做文件夹的建、改名、删（偏离 b） |
| 大纲面板（O2，右侧栏） | **一个文件里面**的 Node | 不同层：列表是“哪一页”，大纲是“这一页里面” |
| 路径栏（PB1/PB2） | 一个文件里面的层次 + 从门进来的上面的文件 | 不变。子页关系**不进路径栏**（路径栏是“怎么走进来的”，子页是归档） |
| 分支标签（O1） | 一页里面的顶层 Node | 不变，列表是旁边一栏，不是第二排标签，和 12-18“一条路径栏”的决定不冲突 |
| 门（LV2/LV3） | 一页里的 Node 打开另一个文件，内容只在那个文件里 | 不同东西：门是**内容里的链接**（一个文件可以有好几扇门），子页是**归档**（一页只有一个上级）。列表不显示门。以后“搬到自己的文件”（LV3）可以顺便把新文件放成当前页的子页，主人说之前不做 |
| 标签页名、搜索 | — | 不变 |

## 5. 子页和顺序存在哪里（设计线程决定，不问主人）

想过四种：

| 做法 | 好处 | 问题 |
|---|---|---|
| **A. 每个页面文件里一个字段**（选这个） | 一页的上级和位置跟着这页走：改名、在 Notebook Navigator 里搬、Syncthing 送来，都不丢；改一次通常只写**一个**文件；合并用现成的字段规则 | 要读文件才知道层次（用已有的文件索引缓存，见下）；Notebook Navigator 看不到嵌套 |
| B. 文件夹（子页放进上级同名的文件夹） | Notebook Navigator 也看得到嵌套 | 每次缩进、升级、改上级名字都要搬文件和文件夹，Syncthing 在另一台机器上是“删了又建”；顺序还是要另存。主人 12-19 没选它（第 12 节） |
| C. 每个文件夹一个顺序文件 | 一次读完 | 两台设备同时排序就冲突，要为这个新文件再做一套合并；文件改名后要跟着改它 |
| D. 用门 | 不加字段 | 一个文件可以有好几扇门，会在列表里出现两次；门是内容，不是归档 |

**做法 A 的样子**：在 `sheets[0].rootTopic` 上加 `formaTree: { parent?: string, rank: string }`（页面的 root 就是页面本身，思维导图的 root 是中心 Node，两种都能放）。

- `parent`：上级页面的 **root id**（不是路径），和门找文件的办法一样，改名、搬家都认得。没有 = 顶层。
- `rank`：排序用的短字符串，按字母比大小。插到两页之间就取两者“中间”的字符串（分数索引的办法），所以**移动一页只改这一页**。两台设备碰巧给了一样的 rank：按建立时间、再按 id 排，不写文件。
- 上级必须在**同一个文件夹**里：在列表里找不到上级（被删了、被搬到别的文件夹、还没同步到），这页就显示在顶层，字段不改（等上级回来又自动是子页）。
- 两台设备做出一个圈（A 是 B 的子页，B 也是 A 的子页）：显示时断开 id 小的那一边，不写文件。
- 两个文件同一个 root id（在系统里复制了文件）：FN2 已经让复制的那份开始自己的名字记录；列表里两份都显示，上级按“名字记录对得上的那一份”认。
- **从哪里读**：`FormaIndex`（`src/note/linkindex.ts`）已经为链接、门、搜索按“修改时间 + 大小”缓存每个 Forma 文件读出来的东西（root id 也在 `peek` 里）。再多存 `formaTree`、建立时间、是页面还是导图，几乎不多花。第一次打开一个有很多页的文件夹时，先按上次记住的样子（设备上）画出来，读完再更新。
- **写到哪里**：改的那页开着就用它的 `MapStore`；关着就像 PG2 改标题那样“打开、改、存、放掉”。**不进那一页的撤销**：列表的每个动作都有反方向的动作（上移 / 下移、做子页 / 升级、拖回去），Ctrl+Z 在页面里只撤页面里的东西（和 LV3 的规则一样：撤销只属于一个文件）。
- **同步**：每个字段跟着它那一页走，Syncthing 送一个文件就是送一页的位置；两边都改了同一页的位置 → 用合并（N5b）的字段规则，后写的赢。
- `.forma` 格式多一个字段，`forma.json` 版本不变（只加不改，和 `formaTask`、`formaPage` 一样）；XMind 打开时不认识它，不影响。

## 6. 菜单（照主人给的 OneNote 菜单）

| OneNote | Forma 做什么 |
|---|---|
| Rename | 在列表里直接改名字 = 改页面标题 = 改文件名（PG2 的规则）；思维导图改的是文件名 |
| Delete | 用 Obsidian 自己的删除（按它的设置问不问、进不进回收站）。**只删这一页**；它的子页升一层，接在它原来的位置（偏离 c） |
| Cut / Copy / Paste | 剪下 + 贴上 = 搬到贴的地方（贴在选中那页下面，同一层）；复制 + 贴上 = 复制一份文件，**换一个新的 root id**（不然上级、门会认错） |
| Copy Link to Page | 用现在的 Copy link 写法（`[[文件#^id|标题]]`），指向页面 = 打开回到顶部 |
| Move or Copy… | 选一个文件夹（Obsidian 的文件夹选择框）+ Move / Copy。搬的时候**子页一起搬**，层次不变 |
| New Page | 在选中那页下面建新页面（同一层）。顶上“✎ Page”在列表最后建 |
| Make Subpage | 变成它上面那页（同一层的）的子页；上面没有同层的页就灰掉 |
| Promote Subpage | 上升一层，**在清单里的位置不变**（OneNote 的做法）：它下面原来同一个上级的页跟着归到它下面 |
| Collapse Subpages | 折起 / 展开（记在设备上）；另有“全部折起” |
| Move Up / Move Down | 和同一层的上一页 / 下一页换位置，子页跟着走 |
| Increase / Decrease pane width | 不做成菜单项：拖这一栏的边就能改（Obsidian 的侧栏也是这样），宽度记在设备上（偏离 d） |

键盘（电脑，列表有焦点时）：↑ ↓ 选行，Enter 打开，F2 改名，Alt+Shift+↑ / ↓ 上移 / 下移，Alt+Shift+→ / ← 做子页 / 升级，Delete 删除。这些快捷键是 Forma 自己定的，没有照抄 OneNote（没查到 OneNote 一手资料）。

## 7. 拖动（电脑，鼠标）

- 按住一行拖：上下决定放在哪两行之间，**左右决定层次**：蓝线的左端从“下面那一行的层次”到“上面那一行的层次 + 1”之间，跟着鼠标的横向位置一级一级跳（一级 18 px）。和 Notion、OneNote 一样的手感，见 `drag.png`。
- 拖的是有子页的页：子页一起走（Notion 的做法；OneNote 只在折起时一起走，这里简单起见总是一起走，偏离 e）。
- 放在一个 📁 子文件夹行上（它亮起来）= 把文件搬进那个文件夹（Obsidian 的改名搬家，链接跟着改），放在最后。
- 拖到列表外面：取消。Esc 取消。
- 拖动只改被拖的那一页（和它子页不变），所以一次拖动通常只写一个文件；Promote 那种“下面的页跟着归过来”才会多写几个。

## 8. 手机（竖屏）

> PT6 已按下面做；和这里写的不同的小地方在 decisions.md 的 PT6 条目里（没有滑出动画；宽 320 px 或屏宽的 86%；⋮ 菜单顶上有全名；长按 = 拿起，菜单只从 ⋮ 开）。

- 右上 📑 从右边滑出列表（宽 320 px，页面在左边变暗），点空白或往右划关掉。
- 每行 48 px，左边 44 px 的 › / ⌄ 折叠，右边 44 px 的 ⋮ 菜单（同第 6 节，加“上移 / 下移 / 做子页 / 升级”）。
- 长按一行 300 ms（手指动不到 8 px）= 拿起来，上下拖换位置，左右拖换层次（一级 24 px）；松手放下。和地图上长按拿起 Node 的规则一样。
- 手机是“看 + 记”：所以最常用的是点开页面、在 ⋮ 里新建页面和子页；大的整理留给电脑（规则 13）。

## 9. 改名、删除、搬动、别的设备

| 发生的事 | 列表怎样 | 写不写文件 |
|---|---|---|
| 在列表里改名 | PG2：标题和文件名一起改 | 写这一页 |
| 在 Notebook Navigator / 文件管理器里改名 | 名字跟着变（PG2 也会把标题改过来），位置不变（认的是 id） | 不为列表写 |
| 在 Notebook Navigator 里删一页 | 它的子页显示在顶层（找不到上级） | 不写 |
| 在列表里删一页 | 子页升一层，接在它原来的位置 | 写子页（它们的 `parent` 改成被删那页的上级） |
| 在 Notebook Navigator 里把一页搬到别的文件夹 | 它从这个列表消失；它的子页显示在顶层；它到了新文件夹是顶层 | 不写。搬回来又是原样 |
| 在列表里 Move… 到别的文件夹 | 连子页一起搬，层次不变 | 搬文件，不改字段 |
| Syncthing 送来一页的新位置 | 文件一改，索引重读，列表重画 | — |
| 两台设备同时改同一页的位置 | 合并：后写的赢 | 合并时照常 |
| 文件夹改名（在 Notebook Navigator） | 列表跟着新路径 | 不写 |

## 10. 和已有决定的关系

- **2026-12-16 导航栏决定**（“先用 Notebook Navigator，Forma 不自己做导航栏”）：主人 12-19 说 Notebook Navigator 管文件夹仍然可以，但缺两样：不开文件夹就看到嵌套、手动排序。所以这个决定**只改一半**：文件夹照旧交给 Notebook Navigator，Forma 只加页面列表。decisions.md 加一行。
- **2026-12-18 一条路径栏**：不受影响，列表是旁边一栏，不加标签行。之前问过的“顶上一条分区标签横带”已撤回（主人：不需要替代 Notebook Navigator）。以后想要还可以再做（第 13 节 PT8）。
- **页面式 space（PG1-PG4b）**：列表的名字就是页面标题。思维导图也列，名字是文件名。
- **门 / 一张总图（2026-12-09、12-18）**：不变。子页不是门，Sprint、看板、快速记录不因为子页关系去读别的文件。

## 11. 盲点检查（可能出错的地方）

1. **第一次读很多文件**：一个文件夹 100 页，第一次要把 100 个文件解压一遍（手机上可能要一两秒）。办法：先画上次记住的样子，读的时候让出画面（索引已经这样做），读完再换。PT2 要量一次手机时间。
2. **写关着的文件**：每次排序会写那个 `.forma` 文件，修改时间变了，Notebook Navigator 按“修改时间”排序时它会跳到前面。可以接受；写在 PT3 的说明里。
3. **Promote 会写好几个文件**（下面的页跟着归过来）：其中一个写不了（只读、正在同步）时，全部不写，提示一句（LV4c 的“全有或全无”）。
4. **`.xmind` 文件**不能放字段（Forma 不往 `.xmind` 里加自己的东西），所以只能看、不能排。
5. **同名页面**在两个文件夹里：上级认 id，不认名字，没问题；但 Copy link 用文件名时，Obsidian 按最短路径找，同名会找错 → 链接里带 id（现在的写法已经带）。
6. **复制文件**一定要换 root id，否则两页同 id，上级和门都会乱。PT5 的测试第一条。
7. **手机上 Obsidian 的“文件改了”事件**有时不来（file-sync.md 已知）：列表在打开、回到前台时再看一次（和 Daywheel 一样）。
8. **列表和大纲都在右边**：大纲在 Obsidian 的右侧栏，列表在 Forma space 里面靠右。两个都开着时并排，不重叠；手机上大纲本来就不开。
9. **很多子文件夹**（例如 “2 Areas” 有十几个）：默认折起，只展开到当前页那一条。
10. **网页版**（web-shell）：列表的计算放在只计算的文件里（`src/pagetree.ts`），画的部分不碰 Obsidian，网页版以后也能用。

## 12. 要主人选的（一次一张卡）

1. **做子页时文件要不要搬进文件夹？** **主人 2026-12-19 选了 A（不搬，只标记）。**
   - A（推荐）**不搬，只标记**：文件留在原来的文件夹，嵌套和顺序只在 Forma 的列表里看得到；Notebook Navigator 里是平的。缩进、升级、拖动通常只改一个文件，Syncthing 不搬东西。
   - B **搬进以上级命名的文件夹**：Notebook Navigator 也看得到嵌套（以文件夹的样子）；每次缩进、升级、改上级的名字都要搬文件和文件夹；顺序照样存在字段里。选 B 时：PT3、PT4 改成 Opus 5.5 high、都要合并卡，列表多一条规则“文件夹旁边或里面有同名页面 = 一行”。

## 13. 小 PR 计划（每步要它自己的 go）

| 步骤 | 做什么 | 模型 | 合并 |
|---|---|---|---|
| PT1 | 只计算：`src/pagetree.ts`（从文件清单 + `formaTree` + 子文件夹算出列表；rank 取中间值；每个动作算出要写哪些文件的什么字段；找不到上级、圈、同 id 的规则）；`FormaIndex` 多存 `formaTree`、建立时间、种类。单元测试 | Sonnet 5.5 high | 看不到变化，CI 绿、审查干净就自己合并 |
| PT2 | 电脑：右边一栏（只看）：当前页加粗、折叠（记在设备上）、太长“…”、↑ 上一层文件夹、子文件夹行、点开 / Ctrl+点新标签、✎ Page 新建、宽度、📑 开关。smoke：点开、折叠、当前页跟着换。量一次 100 页的打开时间 | Sonnet 5.5 high | 不写新字段，自己合并（12-15 规则） |
| PT3 | 写字段：菜单的 Make Subpage、Promote、Move Up/Down、New Page（在选中的下面）、Rename、Delete（子页升一层）、Copy Link；键盘。关着的文件“打开、改、存、放掉”，不进撤销；多文件全有或全无 | Opus 5.5 high | `.forma` 加字段 → **合并卡** |
| PT4 | 电脑拖动：换位置、左右定层次、放到子文件夹行 = 搬文件；smoke 用真的鼠标 | Sonnet 5.5 high | 会搬文件 → **合并卡** |
| PT5 | Cut / Copy / Paste、Move or Copy…（换文件夹，子页一起；复制换新 root id） | Opus 5.5 high | 搬和复制文件 → **合并卡** |
| PT6 | 手机：📑 滑出、48 px 行、⋮ 菜单、长按 300 ms 拖；smoke 用 CDP 触摸 | Sonnet 5.5 high | 用 PT3/PT4 的写法，自己合并 |
| PT7 | 小件：Forma 的“New Forma space / New mind map”和页面菜单也出现在 Notebook Navigator 的右键菜单里（用它的 Menus API；今天它的菜单里看不到 Forma 的项目） | Sonnet 5.5 medium | 自己合并 |
| PT8 | 只在主人以后要时：顶上的分区横带（子文件夹当彩色标签，颜色和 Notebook Navigator 的文件夹颜色共用） | — | 先设计 |

建议顺序：PT1 → PT2 → PT3 → PT4 → PT6 → PT5 → PT7。PT1 和 PT2 做完主人就能在电脑上看到列表（顺序先按建立时间），PT3 之后能排。

## 来源

- OneNote：[Create a subpage in OneNote](https://support.microsoft.com/article/2dd0fbd9-5e2f-4162-b53b-66d0c41b0873)、[Organize your notes](https://support.microsoft.com/en-us/onenote/organize-your-notes)
- Notion：[Navigate with the sidebar](https://www.notion.com/help/navigate-with-the-sidebar)、[Create a subpage](https://www.notion.com/help/create-a-subpage)
- Notebook Navigator：[GitHub](https://github.com/johansan/notebook-navigator)（3.6.2，读源码 `src/types/folderNote.ts`、`src/utils/manualSort.ts`、`src/utils/fileTypeUtils.ts`、`docs/api-reference.md`；只用自己的话记结论，没有拷代码）、[插件页](https://community.obsidian.md/plugins/notebook-navigator)
- 没查到：OneNote 删除主页时子页怎样、OneNote 的页面快捷键（官方页没写）。

## Deviations

小地方，按保守的做法定了，主人不同意可以改：

- a. 子文件夹排在页面后面，按名字，不能和页面混着排：文件夹不是 Forma 文件，没有地方放它的位置（放进设置会多一个要同步的东西）。
- b. 列表不建、不改名、不删文件夹：主人说文件夹交给 Notebook Navigator。
- c. 删除一页不连子页一起删（Notion 会一起删）：不小心删掉一串页更难找回。
- d. “加宽 / 减窄这一栏”不做成菜单项，拖边就行。
- e. 拖有子页的页，子页总是一起走（OneNote 只在折起时）。
- f. （PT4）拖动先不做“放在子文件夹行上 = 搬文件”：那是搬文件，放到 PT5（Move or Copy）。PT5 已做：拖到 📁 行上（它亮起来）= 搬进那个文件夹，放在最后。也没有另外的“放到一行上 = 子页”：向右一步就是子页，上下拖不会不小心做出子页。
