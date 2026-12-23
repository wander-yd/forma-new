# Forma 手机笔记体验

Dec 14, 2026 · @Andrew Low

**状态（2026-12-14）：已决定（3 个选择都答了：半屏起；看板一列清单；先做笔记 P1 到 P5），P1（笔记页，只看）已做，P2（笔记页里打字）已合并，P3（触控工具）已合并，P4（手机加附件）已合并，P5（快速记录用格式编辑器）已做，P6（手机看板清单）PR 已开，下一步 P7。** 取代 [phone-experience.md](phone-experience.md) 里笔记的部分和 [note-editor.md](note-editor.md) 的「手机」一节；那两份里已做完的部分（手势、Move to…、快速记录）不变。

> **以仓库里这份文件为准。**

一句话：手机上的笔记不再在小画布上看和改。**第一下选中（不变），第二下从下面拉出半屏的「笔记页」，上面仍看得到导图；字是正常大小，可以直接读，不弹键盘；上拉变全屏；点文字才开始打字，这时自动全屏，格式条在键盘上方。** 看板和 Sprint 框在手机上画成一列可以打勾的清单。快速记录加上格式和拍照。

![六个画面](phone-notes/overview.png)

## 现在手机上是什么样（12-14 的代码）

- 笔记框在画布上用 HTML 画（`note/html.ts`），格式、图片、表格、底色都看得到，但在 411 px 宽的屏幕上，缩到能看全一个框时字只有 9 到 10 px。
- 第二下点笔记进入编辑，但手机仍然用纯文字框（`space/editing.ts` 的 `start`，R7c 之前是 `view.ts` 的 `startEditing`；不是手机才用 ProseMirror）。所以手机编辑时看到的是 Markdown 原文：`**`、`| 表格 |`、`<!--bg:yellow-->`、`<!--w:120-->`、`[[#^编号|文字]]`、`![[图.png|300x150]]`。
- 编辑框盖在画布上那个小框里，键盘挡住大约 40%，长笔记很难改。
- 图片的改大小、拖动，表格的加行列、底色、列宽，链接框（Ctrl+K），都只有鼠标。
- 原位看板在手机上画成普通导图（决定 12-14：手机忽略 `formaKanban.open`）；Sprint 框的手机版是计划里的 M5。
- 快速记录（0.3.35）是一个纯文字框加 #分支，不能加图片。

## 1. 看笔记：笔记页

| 半屏（第二下打开时） | 上拉之后（全屏） |
| --- | --- |
| ![半屏笔记页](phone-notes/half.png) | ![全屏笔记页](phone-notes/read.png) |

12-14 你问「全屏会不会不好用」：会，全屏看不到导图，不知道这条笔记在哪里、旁边是什么，换一条也要先关掉。所以改成**半屏起**，和 Google 地图、Apple 地图的底部卡片一样：

- **怎么打开**：选中的笔记框再点一下，或点它菜单里的 **Open**（手机上笔记框的菜单把 Edit 换成 Open）。Node 的标题只有一行，仍然在原地改，和现在一样。
- **样子**：从下往上拉出，先占屏幕下面一半多一点；上面一半是导图，这条笔记选中、移到看得见的地方。点上面另一条笔记，页里就换成那一条。上拉到全屏（留着 Obsidian 的状态栏和底栏），下拉或 ✕ 关掉。页的顶部：把手、路径（文件名 › 所在分支，浮动笔记就是 Forma space）、Copy link、⋮、✕（全屏时左上角是 ←）。正文用和画布同一套 HTML，只是字是 16 px，图片按屏幕宽，表格太宽时左右滑。
- **不弹键盘**：打开时只是看。点链接就跳，点勾选框就打勾（一次撤销），点图片全屏看（双指放大，往下滑关掉），点视频或音频卡片就在页里播放，PDF 和文件卡片照旧在 Obsidian 里打开。
- **点文字才打字**：光标落在点的位置，键盘和格式条出来（见第 2 节）。这是 Apple Notes、Notion、Obsidian 手机版的做法，也正好避开 OneNote 手机版「一点就进编辑、键盘乱弹」的问题。
- **下拉只认把手和顶部**：页里往下滚文字不会把页关掉，只有拉把手或顶部那一行才会（NN/g 提到的误关问题）。✕ 一直看得到，手机返回键也能关。
- **上一条 / 下一条**（全屏时）：底部 `‹ Weekly review` 和 `Ideas ›`，按笔记框在 space 里的位置排（从上到下，同一高度从左到右）。连着读几条不用回导图找。
- **关掉**：✕、下拉、← 或手机的返回键。导图停在原来的位置，这条笔记仍然选中；如果在页里跳到了别处，导图移到最后看的那条笔记。
- 只有一行的笔记框也开笔记页：规则只有一条，「笔记框开页，Node 原地改」。

## 2. 改笔记：同一页里打字

点文字时页面自动变全屏（键盘约占 300 px，半屏剩下的地方不够打字）；按 ✓ 收起键盘后回到原来的大小。

![编辑](phone-notes/edit.png)

- 用的就是桌面那个 ProseMirror 编辑器（`src/note/editor.ts`），所以看不到任何符号：底色、列宽、链接编号、图片尺寸这些隐藏标记都和桌面一样不露出来，也不会被手机改坏。
- 键盘上方一行格式条，左右滑看更多：**B**、*I*、高亮、H（点一下轮换 标题 1 / 2 / 3 / 正文）、• 列表、1. 编号、☐ 待办、⇤ ⇥（退缩进 / 缩进）、🔗 链接、📎 附件、▦ 表格。按钮按光标所在处亮起。
- 顶部：↶ 撤销、✓ 完成（收起键盘，回到只看）。✓、← 或返回键离开编辑时存，和桌面关掉编辑器时存一样，整段编辑是一次撤销；切到别的 App 时也先存一次，免得手机把 Obsidian 关掉后丢字。
- 自动格式照桌面：行首打 `- `、`1. `、`[] ` 变列表和待办，Enter 续号，空行 Enter 结束列表。
- 页面保持光标在键盘上方可见；格式条贴着键盘（Obsidian 的 keyboardDidShow / keyboardDidHide，`mapview/toolbar.ts` 已经在用）。
- 接了实体键盘时（`hardwareKeyboard`），不弹软键盘，快捷键和桌面一样。
- **这一步取代 [note-editor.md](note-editor.md) 的手机一节**：那里写的是「键盘上方的全宽面板，面板上方是导图」。改成打字时整页的原因：键盘约 300 px 之后，面板上方只剩 500 px 左右，导图在那里小到看不清，又占掉打字的地方；整页能多放一倍的字。只看的时候才保留半屏和导图。12-10 的「两行以上的笔记第二下打开全宽面板」照这个意思保留，只是变成整页、先看后改。

## 3. 图片

![图片和表格的触控工具](phone-notes/tools.png)

- 只看时：图片按屏幕宽显示，点一下全屏看（双指放大，往下滑关掉）。
- 编辑时：点一下图片选中它，右下角一个圆点（触控区 44 px）拖动改大小，保持比例；尺寸照桌面写进那一行（`![[pic.png|300x150]]`），一次撤销。
- 长按图片 300 ms 提起来，拖到别的行，中间出现一条线指示落点，和桌面的拖动规则一样。
- 加图片：格式条上有三个按钮，**📷** 拍照（打开相机，一张）、**🖼** 相册（图片和视频，可多选）、**📎** 文件（手机的文件选择器，可多选），都插在光标处；用 Gboard 的剪贴板粘贴截图也插在光标处。这就是 [attachments.md](attachments.md) 的 A3。（做 P4 时把设计里的一个 📎 拆成三个，和第 6 节快速记录的 📷 🖼 📎 一致；用的是网页自带的文件选择，Forma 不另外要权限。选好的文件和桌面拖进来的一样：存进 Obsidian 的附件文件夹，超过 50 MB 先问，笔记里是一行 `![[...]]`，图片带尺寸。拍的照片没有自己的名字，叫 `Pasted image 日期时间.jpg` 之类，和粘贴的截图一样。）
- 很多大图时只解码屏幕里看得到的（附件设计已定）。

## 4. 表格

- 只看时：完整显示，底色、列宽照桌面；比屏幕宽时整张左右滑，页面本身不跟着横移。
- 编辑时：点格子打字；格子里的列表、Tab 规则照桌面（实体键盘）。
- **长按格子**打开表格菜单：Row above、Row below、Column ▸（左 / 右插入）、Shading ▾（8 个颜色加 No colour，同桌面）、Delete ▸（行 / 列 / 整表）。用的是桌面同一套命令。
- 格式条的 ▦：光标不在表格里时插入 3 × 3 表格，在表格里时打开同一个菜单。
- 手机不拖列宽、行高和整表缩放：手指太粗，容易误触，这是桌面的「大整理」。手机上看得到它们的效果。
- 做 P3 时菜单照桌面右键菜单原样做成一个平的列表（颜色、行、列、删除，按钮和颜色块都是 44 px），没有做 Column ▸ 和 Delete ▸ 的二级菜单；以后觉得太长再分组。

## 5. 链接

- 只看时：点链接就跳；跳之后左上角 ← 回去（链接设计已定，手机也有）。
- 编辑时：格式条 🔗 打开全屏的「Find a place」列表（就是 Ctrl+K 框的手机版：先本文件，再其他 Forma 文件，再 Obsidian 笔记），选一项插入链接；选中文字时，选中的字就是链接文字。
- 笔记页顶部的 Copy link 和桌面菜单里的一样。

## 6. 快速记录

![快速记录](phone-notes/capture.png)

- 规则不变（12-10 已定）：存进总 map，@分支 选位置（2026-12-23 起；# 改成打标签），不选就进 Inbox，Save and next 连着记。
- 文字框换成同一个格式编辑器，键盘上方一行短的格式条：@、#、**B**、•、☐、📷 拍照、🖼 相册、📎 文件。
- 附件按附件设计存进 Obsidian 的附件文件夹，那条记录的笔记里是一行 `![[...]]`。（做 P5 时：图片就显示在编辑器里，不另做缩略图；要去掉就按退格删掉那一行。）
- （做 P5 时定的细节：第一行是标题，去掉粗体、标题、列表这些符号，只留字；第一行如果是图片或文件，标题就用文件名，那一行留在笔记里。Enter 换行；@ 列表开着时 Enter 选第一个分支；Ctrl+Enter 保存；Esc 先收起 @ 或 # 列表，再按一次关面板，没存的字下次打开还在。格式条只有 @、#、B、•、☐ 和三个附件按钮；电脑上也是同一个编辑器。）
- 没有做「从别的 App 分享进 Forma」：Android 的分享菜单只认 Obsidian 本身，插件收不到。已有的 `obsidian://forma-capture?text=` 链接可以放到手机桌面。

## 7. 看板和 Sprint 框：手机画成一列

![看板和 Sprint 框](phone-notes/board.png)

现在原位看板在手机上画成导图，Sprint 框的手机版（M5）计划画成一列。这里把两者统一成**同一种手机清单**，M5 直接用它。

- 框还在 space 里它的位置，宽度是屏幕宽，里面是竖向一列：标题行（名字、Sprint 的日期、完成几张）、Sprint 的一行目标。
- 按状态分组：WIP、Backlog、Done；Done 默认收起成「Done · 5 ▸」。原位看板有泳道时，先按泳道分段（可折叠，显示 2 / 4），段里再按状态排。
- 每张卡一行，高至少 44 px：左边勾选框（点一下 Done ↔ 原来的状态，一次撤销；M5 的 Sprint 框做成 Done ↔ Backlog，文件里没存原来的状态，见 [sprint-module.md](sprint-module.md) 的 M5 一节），标题最多两行，右边一个小标签（优先级、分支或 carried 2×，按桌面 Display 里选的字段取第一个）。
- 点卡片文字：它有笔记就打开笔记页，没有就选中那个 Node。长按：Status ▸、Move to…、Open in map。
- 手机上不能拖卡片、不能改列、不能 Add cards、不能 End Sprint（决定 9：规划和结束只在桌面）。
- **做 P6 时的实际样子**：原位看板和 Sprint 框用同一种行（`cards/phonecard.ts`）。笔记框的 ⋮ 菜单有 **Turn into Kanban**，看板的 ⋮ 菜单有 **Turn into Mind Map**（和 Back to note）。点卡片文字：选中这张卡并在它下面打开它的菜单（Status、Priority、Move to…、复制、删除；没有 Edit，没有 Sprint 项）。**和设计的差别**：Done 打回去的是 Backlog，不是「原来的状态」（文件里没存原状态，Sprint 框也是这样）；有子任务的卡没有勾选框，它的状态由子任务算出，行尾的小标签显示「完成数/总数」；卡片的笔记不是笔记页（笔记页只给笔记框），所以点卡片是菜单，不是笔记页；长按留给整个看板（拖动位置），长按菜单没做。

## 8. 找东西

12-10 已定的 Outline 视图、Focus 分支、搜索跳转（Jump to）都还没做，照旧保留在 PR 顺序里（第 7、8 个）。笔记页的「上一条 / 下一条」和链接跳转已经能解决一部分「在小屏上找不到」的问题。

## 别的 App 怎么做（REA，简短）

| App | 手机上怎么看和改笔记 | Forma 借什么 |
| --- | --- | --- |
| OneNote Android | 页面是画布，笔记容器按电脑上的位置摆，手机上只看到一小块；点一下就进编辑 | 反面例子：不在小画布上读和改 |
| Obsidian Canvas 手机版 | 卡片在画布上原地编辑；键盘一出来就自动缩放到整张卡片，用户抱怨字变得很小、每移一次光标就重新缩放（[论坛](https://forum.obsidian.md/t/problem-with-mandatory-canvas-auto-zoom-on-mobile-android/107971)），大卡片曾经根本改不了（[论坛](https://forum.obsidian.md/t/canvas-large-card-cannot-be-edited-on-mobile/89977)） | 反面例子：原地编辑在手机上走不通 |
| AFFiNE（开源，画布模式 edgeless） | GitHub 上有人报告：手机上画布里的文字不能编辑、表格不能加行，只有桌面模式可以（[#11183](https://github.com/toeverything/AFFiNE/issues/11183)） | 又一个原地编辑在手机上走不通的例子 |
| [Milanote 手机版](https://help.milanote.com/en/articles/2966365-milanote-iphone-android-apps) | 板子照样是板子：点一下选中，长按拖动；表格在手机上只能看 | 和我们的选中 / 长按一样；手机不改表格结构是常见做法 |
| Google 地图、Apple Podcasts | 非模态的底部卡片：先占一半，背后的地图还能拖；上拉变全屏。[NN/g](https://www.nngroup.com/articles/bottom-sheet/)：适合「还要看着背景」的时候，长内容要能展开成全屏；要有看得见的 ✕，返回键要能关；滚动时别误关 | 半屏起、上拉全屏、✕ 和返回键、只在把手处下拉关 |
| Obsidian 手机版 | 每条笔记一整页；阅读视图和编辑视图分开；键盘上方一行可自定的工具栏。曾有插件专门防止「阅读时双击误进编辑」（[Reading Tap Guard](https://community.obsidian.md/plugins/reading-tap-guard)） | 整页、先看后改、键盘上方格式条 |
| [Heptabase 手机版](https://apps.apple.com/gb/app/heptabase/id6445801508) | 白板在手机上先只能看，卡片用全屏卡片页打开编辑（带格式条）；快速记录做成 journal | 画布上点卡片 → 全屏页；收集优先 |
| Apple Notes、Notion | 打开就是看，点文字才弹键盘，格式条贴着键盘 | 同上 |
| XMind Android | 点 topic 选中，再点才编辑；有大纲视图 | 第一下选中（已做） |

## 要你决定的点

每次只问一个，用决定卡片。不回的话按建议做。

1. **第二下点笔记框，笔记页要多大？** ✅ 12-14 你选了 A：半屏起，上拉全屏，打字时自动全屏。（当时的建议：半屏起，上拉全屏，打字时自动全屏。另外两个：直接全屏；或不开页，在导图里原地用格式编辑器打字。三个都是先看后改。）
2. **看板和 Sprint 框在手机上怎么画？** ✅ 12-14 你选了一列清单，按状态分组。（当时的建议：一列清单，按状态分组，点框打勾。另一个：一次看一列，上面有 Backlog / WIP / Done 标签切换（12-10 给整文件看板定的做法，现在整文件看板已关掉）。）
3. **先做哪一批？** ✅ 12-14 你选了先做笔记（P1 到 P5），再 P6 看板清单，最后 P7、P8。（当时的建议：先做笔记（下表 P1 到 P5），因为图片、表格、链接、底色在手机上都卡在 P2。另一个：先做找东西（Jump to、Focus、Outline），这是 12-10 定的顺序。）

## PR 顺序

每个 PR：先写会失败的测试，smoke 用 411 × 917 和真触摸（CDP），CI 全绿，code review，合并卡片。按 12-14 的规则，PR 线程只合并，不改版本号，由发版线程批量发版。Gboard 相关的（P2、P4）先发 BRAT beta 给你在 POCO M5 上试。

| # | 内容 | 模型 · effort | 备注 |
| --- | --- | --- | --- |
| P1 | 笔记页（只看）：第二下 / Open 打开半屏，上拉全屏，点上面别的笔记就换，16 px 正文，链接、勾选框、图片全屏、播放卡片，上一条 / 下一条，← 和返回键 | Sonnet 5.5 high | 不用 ProseMirror，用画布那套 HTML |
| P2 | 笔记页里编辑（= 笔记编辑器 PR 5）：手机用 ProseMirror，格式条，键盘位置，隐藏标记不露出，实体键盘 | Opus 5.5 high | 要把编辑器从「盖在画布上」改成也能放在页里，加上 Android 输入法的坑；先 beta |
| P3 | 触控工具：图片圆点改大小、长按拖动；表格长按菜单和 Shading；🔗 的全屏 Find a place | Sonnet 5.5 high | 用桌面已有的命令 |
| P4 | 手机加附件（= 附件 A3）：📎 照片 / 拍照 / 文件，Gboard 粘贴截图 | Sonnet 5.5 high | 先 beta |
| P5 | 快速记录用格式编辑器，格式条加 📷 🖼 📎 | Sonnet 5.5 medium | 用 P2、P4 的东西 |
| P6 | 手机清单：原位看板画成一列，打勾、点开笔记页、长按菜单 | Sonnet 5.5 high | Sprint M5 用同一个清单，M5 变小 |
| P7 | Jump to（搜索跳转）+ Focus 分支和路径 | Sonnet 5.5 high | 12-10 已定 |
| P8 | Outline 视图 | Opus 5.5 high | 12-10 已定；新视图，要和导图共用撤销和选中 |

## 风险

| 风险 | 为什么 | 怎么办 |
| --- | --- | --- |
| Gboard 和 ProseMirror | 组字、删除、列表里换行在 Android 上有已知的坑：Backspace 把光标放错位置（[#837](https://github.com/ProseMirror/prosemirror/issues/837)）、在列表里 Enter 丢掉样式（[#1268](https://github.com/ProseMirror/prosemirror/issues/1268)）、用 Backspace 退出嵌套列表很乱（[#1448](https://github.com/ProseMirror/prosemirror/issues/1448)）；Android 常常不告诉网页按了哪个键，所以快捷键靠不住，Gboard 和三星键盘表现也不一样（[讨论](https://discuss.prosemirror.net/t/contenteditable-on-android-is-the-absolute-worst/3810)） | P2 先发 beta；格式条的 ⇤ ⇥、•、1. 按钮不靠按键，Backspace 不灵时也能退缩进；P2 带一张真机清单给你逐项试（列表里 Enter、空行 Enter、行首 Backspace 退一层、粗体后 Enter、中文输入、删除整行）；smoke 只能测触摸 |
| 键盘高度 | Obsidian 手机版缩小视图的方式和网页不同 | 沿用 `toolbar.ts` 已经在用的 keyboardDidShow 事件 |
| 插件体积 | 不会变大：ProseMirror 已经在插件里，只是手机也用 | 无 |
| 两种编辑器并存 | 手机的纯文字框在 P2 之后只剩 Node 标题用 | P2 里删掉笔记的纯文字框路径，少一条要维护的路 |

## 来源

- 代码：`obsidian-plugin/src/space/editing.ts`（`start`、手机判断；R7c 之前在 `view.ts` 的 startEditing）、`note/editor.ts`、`note/html.ts`、`mapview/toolbar.ts`、`mapview/localboards.ts`、`obsidian/capturepanel.ts`
- [phone-experience.md](phone-experience.md)、[note-editor.md](note-editor.md)、[attachments.md](attachments.md)、[internal-links.md](internal-links.md)、[sprint-module.md](sprint-module.md)、[decisions.md](../decisions.md)
- [Heptabase App Store 页（release notes）](https://apps.apple.com/gb/app/heptabase/id6445801508)
- [Obsidian 插件 Reading Tap Guard](https://community.obsidian.md/plugins/reading-tap-guard)
- [OneNote 手机版页边距更新（Microsoft 365 Insider）](https://techcommunity.microsoft.com/blog/Microsoft365InsiderBlog/improved-margins-in-onenote-for-android-and-ios/4441604)
