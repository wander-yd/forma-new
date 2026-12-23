# Forma 手机体验方案

> 2026-12-23：快速收集里选分支的符号改成 `@`，`#` 改成打标签。下文写 `#分支` 的地方读作 `@分支`。

Dec 10, 2026 · @Andrew Low

**状态（12-14）：部分过期。** 笔记相关部分先被 [笔记编辑器设计](note-editor.md) 取代，12-14 又由 [手机笔记体验](phone-notes.md) 接手；手势、Move to…、快速收集已做，竖屏看全局（Outline、Focus、Jump to）还没做。

> **以仓库里这份文件为准。** Claude artifact 只是给 Andrew 看的副本，其他 AI 工具打不开，也可能比这里旧。

手机上的 Forma 只做三件事，并且都为竖屏和双手设计：**快速收集**（打字时用 #分支 直接放进总 map），**看全局**（大纲视图、聚焦一个分支、搜索跳转），**轻整理**（长按 note 任何地方就能移动，手指不会再误触调宽度）。大整理留给电脑。

## 你遇到的问题

每个问题都对应下面一节里的一个做法。问题来自你 12 月 10 日的回答，原因是我在 Forma 0.3.28 的代码里和 411 px 宽的手机画面上查到的。

| 问题 | 在哪里 | 原因 | 做法 |
| --- | --- | --- | --- |
| 拖 note 右边缘时很容易误触调了宽度 | Forma | 手机上边缘的触碰范围有 18 个 map 单位（照 XMind），手指一碰到边缘附近就变成调宽度 | 手机上边缘不再调宽度，只在选中时出现一个圆形把手（第 3 节） |
| 只能抓顶部那条细栏移动 note，很难抓 | Forma | note 只能用顶部 24 px 的栏移动，按中间是平移画布 | 长按 note 任何地方 300 ms 就提起来，和 topic 一样（第 3 节） |
| 想移动却点到了上面那个 note，进了编辑 | OneNote（Forma 也会） | 点一下文字就直接进编辑，键盘马上弹出 | 第一下只选中，再点一下才编辑（第 3 节） |
| 键盘时不时弹出来挡住 | 两者 | 同上 | 同上；长 note 用全宽编辑面板（第 3 节） |
| 拖动只能横或竖，要从斜方向开始才自由 | OneNote | 那是浏览器原生滚动的「轴锁定」 | Forma 的平移和拖动是自己写的，没有轴锁定；保持这样，并加一条测试守住 |
| 竖屏太小，看不到全局 | 两者 | map 只往右长，三层以后就出了 411 px；没有搜索、聚焦、大纲 | 大纲视图、聚焦分支、搜索跳转、缩小时只显示主分支（第 2 节） |
| 横屏时键盘占掉大半，转来转去很麻烦 | 两者 | 横屏高度只剩大约 180 px | 全部按竖屏设计，不需要转屏 |
| 收集时想马上放进某个分类 | 想要的新功能 | 现在手机上只能粘贴，空白处没有「新建 note」 | 快速收集：打字时用 #分支 选位置（第 1 节） |

## 1. 快速收集

一个「Capture」面板从屏幕底部弹出，光标已经在输入框里：打字，用 #分支 选位置，按保存，它就成为总 map 里那个分支下的一个 topic。不用先打开 map，也不用找空白地方。

**从哪里打开**

- Obsidian 左边栏的 Forma 收集图标，以及命令「Forma: Quick capture」。Obsidian 手机版可以把命令钉在底部工具栏，一下就到。
- 一个 `obsidian://forma-capture` 链接，可以放到手机桌面当快捷方式（Android 上能不能直接放桌面，要实际试一下）。
- 在 map 里：点空白处出现的菜单，除了 Paste 再加「New note」。现在手机上只能粘贴，不能直接打字新建。

**怎么写**

- 第一行是标题，其余是 note 内容，和现在的 note 规则一样。
- 输入 `#` 后，键盘上方出现分支列表。打几个字就筛选，所有层的分支都算，每项显示完整路径，比如「Health › Mental health」。最近用过的排在最前。点一项或按 Enter，它变成输入框上方的一个小标签，可以点 × 去掉。
- 不写 # 的话，就放进总 map 里的「Inbox」分支，以后在电脑上整理。
- 保存后底部提示「已加到 Health › Mental health」，带「撤销」和「打开」两个按钮。「保存并继续」让面板留着，连续记几条。
- 以后可以照 Todoist 的写法加更多记号，比如 `p1` 表示优先级，等看板做好再说。

**要不要做成一个个独立的 Obsidian note？**

我建议不要，收集到的东西就是总 map 里的 topic（带 note 内容）。原因：设计文档定的是「一棵树，多个视图」，看板和 sprint 都读这棵树；拆成独立 .md 文件就会有几百个小文件，而且没有树，设计文档已经因为这一点没选 Obsidian Bases。真的需要某一条成为 Obsidian note 时，再加一个「导出为 note」的操作。

你说的 Advanced Note Mover 是按规则（标签、属性、文件名）把文件自动移到文件夹，不是在移动那一刻打字选位置。我们的 # 选分支是它的「打字版」，而且对象是 map 里的 topic，不是文件。

## 2. 竖屏看全局

竖屏的手机放不下一张横着长的大 map，所以手机上不硬塞整张图，而是给四种看法。都在同一个文件上，不复制任何东西。

1. **大纲视图（Outline）**：同一张 map 变成一条竖着的缩进列表，正好适合竖屏。点 ▸ 折叠或展开，按住左边的 ⠿ 拖动换位置或换父级，点文字编辑。这是设计文档第 4 阶段本来就有的 Hierarchical List，手机上应该把它当成主要的阅读方式。一个按钮在 map 和大纲之间切换，并停在同一个 topic 上。
2. **聚焦一个分支（Focus）**：在 ⋮ 菜单选「Focus」，画面只剩这个分支，顶部出现路径「Life › Health › Mental health」，点路径里任何一级就退回那一级。和 Workflowy 的 zoom in、MindNode 的 Focus Mode 一样。在大纲视图里也能用。
3. **搜索跳转（Jump to）**：顶部一个放大镜，用和收集一样的分支列表，打几个字选一项，画面就移到那个 topic，并把它选中。
4. **缩小时只看主分支**：缩到看不清字的时候，只画主分支，而且字放大，子分支收成一个「+12」小圆点。放大回来再显示全部。这样整张总 map 在一个屏幕里也能看出大概。

另外两个小改动：

- 打开 map 时，如果整张图在这个缩放下看不清，就先停在上次看的位置，而不是缩到很小。
- 一个「从上往下长」的布局（像组织图）可以让竖屏多放一层，但会让 map 在电脑和手机上长得不一样，所以先不做，放在「要你决定的点」里。

## 3. 手机上整理 note

手机上的 note 和 topic 用同一套手势：点一下选中，再点一下编辑，长按移动，拖空白处平移。键盘只在你明确要打字时才弹出。下表只改手机，电脑上的鼠标操作不变。

| 手势 | 现在（0.3.28） | 改成 |
| --- | --- | --- |
| 点 note 文字 | 直接进编辑，键盘弹出 | 只选中，上方出现菜单；再点一下才编辑 |
| 点 note 顶部的栏 | 选中 | 顶部栏在手机上不再需要，去掉 |
| 长按 note 任何地方 300 ms | 没反应，手指一动就平移画布 | 提起 note，可以往任何方向自由拖动；放到 topic 上就接上去，规则和 topic 一样 |
| 不长按直接拖 note | 平移画布 | 不变，仍然是平移，因为 note 常常盖住大片画布 |
| 碰到选中 note 的左右边缘 | 18 个单位以内就开始调宽度，很容易误触 | 边缘不再调宽度 |
| 调宽度 | 拖边缘 | 选中后右边中间出现一个圆形把手（触摸范围 44 px），只拖它才改宽度；左边和顶部不动，字重新换行（OneNote 的规则） |
| 移到很远的分支 | 只能长按拖过去，靠画面边缘自动滚动 | ⋮ 菜单加「Move to…」：用和收集一样的分支列表，打字选一个，就移到那个分支下面；多选时一起移 |
| 编辑很长的 note | 在小框里打字，键盘挡住 40% 画面 | 见「要你决定的点」第 3 条：建议用全宽的编辑面板 |

拖动没有横竖锁定。你在 OneNote 里遇到的只能横或竖，是浏览器原生滚动的轴锁定；Forma 的平移和拖动是自己写的，没有这个问题。会加一条测试，用斜线拖动确认 note 跟着手指走。

## REA：别的 app 怎么做

做得好的手机 app 都不在竖屏上硬看整张画布，而是给一个列表或大纲、一个聚焦模式，再加一个「打字选位置」的快速输入。XMind 一行来自我们之前拆 APK 的记录（the XMind research notes (not published)），其他来自各 app 的官方说明和商店页，这次没有拆代码。

| App | 它怎么做 | Forma 借什么 |
| --- | --- | --- |
| XMind Android | 手机底部长栏里有「大纲」按钮，大纲是同一份内容的另一个视图；双击空白处是整张放进屏幕 | 大纲视图，切换按钮放在底栏 |
| [MindNode](https://apps.apple.com/gb/app/mindnode-6/id1218718027) | Quick Entry：直接打字收集想法；Focus Mode：只看一个分支；大纲和 map 切换 | 快速收集、聚焦分支 |
| [Workflowy](https://beta.workflowy.com/help/navigate-around) | 点一个项目的圆点就 zoom in，只剩它；顶部路径点哪级回哪级 | 聚焦分支的路径导航 |
| [Todoist Quick Add](https://www.todoist.com/help/articles/use-task-quick-add-in-todoist-va4Lhpzz) | 打 `#项目` 会自动补全，`/` 选分组，`p1` 是优先级；Android 上有可拖动的添加按钮和桌面小组件 | 收集时的 #分支 写法 |
| [Advanced Note Mover](https://www.obsidianstats.com/plugins/note-mover-shortcut) | 按规则（标签、属性、文件名）把 Obsidian 文件移到文件夹，支持手机和撤销 | 「Move to…」和撤销提示；规则自动移动以后再考虑 |
| [Notion](https://uno.notion.vip/notion-releases-new-mobile-menu-and-move-to-feature) | 手机菜单里有「Move to」，把内容移到另一个页面下，而不是拖过去 | 「Move to…」取代跨画面的长拖 |
| [Heptabase](https://apps.apple.com/gb/app/heptabase/id6445801508) | 手机版先做收集（journal 快写、语音）和阅读，白板后来才加了小地图、搜索和 Focus Mode | 手机先做好收集和查看，画布编辑放后 |
| OneNote 手机版 | 点一下就进编辑，滚动有横竖锁定，竖屏只看得到一小块 | 反面例子：这三点都不要 |

## 要你决定的点

每条都有我的建议；你不回的话就按建议做。

1. **收集到的东西放在哪里？** 建议：总 map 里的 topic，没写 # 就进「Inbox」分支。另一个选择：每条做成独立的 Obsidian .md note（会有很多小文件，也没有树）。
2. **总 map 是哪个文件？** 建议：在 Forma 设置里选一个文件，收集和 Move to 都用它。没选的话，第一次收集时问你。
3. **手机上怎么编辑长 note？** 建议：note 有两行以上时，第二次点打开一个全宽的编辑面板，停在键盘上方，map 在上面变暗，按 ✓ 保存。只有一行的 topic 仍然在原地改。另一个选择：都在原地的小框里改（现在的做法）。
4. **第一下点 note 只选中，不进编辑？** 建议：是，和 XMind 点 topic 一样。代价是改字要多点一下。
5. **调宽度的把手放哪里？** 建议：选中时右边中间一个圆点。另一个选择：手机上完全不能拖宽度，只能在 ⋮ 里选「窄 / 中 / 宽」。
6. **要不要一个「从上往下长」的布局给竖屏用？** 建议：先不要，先做大纲和聚焦；用了一阵还觉得不够再加。

## 建设计划

先修你现在每天碰到的问题（note 手势），再做收集，最后做看全局。七个 PR，每个一个版本，都能在手机上用 BRAT 试。每个 PR 先写会失败的测试，再改代码；smoke 测试用 411 px 的手机尺寸和真的触摸事件跑。

| # | 内容 | 模型 · effort | 版本 |
| --- | --- | --- | --- |
| 1 | note 手势：点一下选中、再点编辑；长按任何地方移动；去掉手机上的边缘调宽度和顶部栏；圆形调宽度把手；斜线拖动测试 | Sonnet 5.5 high | 0.3.29 |
| 2 | 分支选择列表（打字筛选、显示路径、最近用过）+ ⋮ 菜单的「Move to…」 | Sonnet 5.5 high | 0.3.30 |
| 3 | 快速收集：面板、#分支、Inbox、不打开 map 也能写进总 map、撤销提示、左边栏图标和命令、`obsidian://forma-capture`；空白处菜单加 New note | Sonnet 5.5 high | 0.3.31 |
| 4 | 长 note 的全宽编辑面板（如果你选了第 3 点的建议） | Sonnet 5.5 high | 0.3.32 |
| 5 | 聚焦分支 + 路径导航，搜索跳转 | Sonnet 5.5 high | 0.3.33 |
| 6 | 大纲视图：同一个文件的竖列表，折叠、拖动、编辑，和 map 一键切换并停在同一个 topic | Opus 5.5 high（新视图，要和 map 共用撤销和选中） | 0.3.34 |
| 7 | 缩小时只画主分支；打开时停在上次看的位置 | Sonnet 5.5 medium | 0.3.35 |

第 1 个和第 2 个可以马上开始；第 3 个等你回答「要你决定的点」第 1、2 条。每个开始前仍然先发计划等你说 go。大纲视图也是设计文档里看板之前的一步，所以它也是看板的铺垫。

## 来源

- [Forma 设计文档：braindump → mind map → kanban → sprint](https://claude.ai/artifact/CeuFasHJiJMjf68sZHmZMN)
- Forma 0.3.28 代码（obsidian-plugin/src/view.ts、drag.ts、mapview/toolbar.ts）和 411×917 手机尺寸截图
- the XMind research notes (not published)（XMind Android 的底栏和大纲按钮）
- [MindNode 商店页](https://apps.apple.com/gb/app/mindnode-6/id1218718027)
- [Workflowy：Navigate around](https://beta.workflowy.com/help/navigate-around)
- [Todoist：Use Task Quick Add](https://www.todoist.com/help/articles/use-task-quick-add-in-todoist-va4Lhpzz)
- [Advanced Note Mover（obsidianstats）](https://www.obsidianstats.com/plugins/note-mover-shortcut)
- [Notion 手机菜单和 Move to](https://uno.notion.vip/notion-releases-new-mobile-menu-and-move-to-feature)
- [Heptabase 商店页](https://apps.apple.com/gb/app/heptabase/id6445801508)
