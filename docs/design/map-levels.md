# 大图的层次和跳转（同一样东西不维护两份）

**状态：已选 B（2026-12-18）：各自一个文件，用门连。LV2（门）做好了（2026-12-18，§10，合并卡）。LV3（Move to its own file / Bring back）做好了（2026-12-18，§11，合并卡；2026-12-19 改成不进撤销）。** 问题 2 已选"要"：门后面的文件算主图的一部分（LV4 设计：[master-behind-doors.md](master-behind-doors.md)）。

> 仓库里的这份是正本。相关：[outline-view.md](outline-view.md)（O1 只看一个分支和路径栏、O2 大纲、O6 小地图，都已做好），[internal-links.md](internal-links.md)（Node 和笔记框之间的链接、跨文件、反向链接），[node-title-editing.md](node-title-editing.md)（A3：Node 标题里的链接能点），[page-space.md](page-space.md)（页面式 Forma space），[decisions.md](../decisions.md)。

## 1. 你要的

"就算有大纲，还是很难 navigate。感觉要有层次，或者不同层次之间跳转。但是我不要重复：不要用户手动维护两个一样的 Node。"

例子：

```
Academic.forma          RA.forma
  1. RA                   1. Dr J
  2. publication          2. Dr Y
```

Academic 里的 "RA" 和 RA 这个文件是**同一样东西**。今天它们是两份：改了一边，另一边不知道。要的是：只有一份，但从 Academic 能走进 RA，从 RA 能看到它在 Academic 下面。

## 2. 今天已经有的（读 `main`，2026-12-18）

| 已有 | 做什么 | 和这个问题的关系 |
|---|---|---|
| 只看一个分支（O1，`src/space/focus.ts`、`src/mapview/branchtabs.ts`） | 任何有子项的 Node 都能"只看它"（右键 Branch ▸ Show this branch only，或 Ctrl+;）；上面有主分支标签和一条**路径**（`Academic › RA`），点路径上的一段就回到那一层；看哪一个记在标签页里（`formaFocus`），不写进文件 | 这已经是"同一个文件里进入一层"。缺的是：入口藏在菜单里；进入后不能再往下一层（Ctrl+; 是回到全部）；没有"回上一层" |
| 大纲侧栏（O2）、小地图（O6）、搜索（Ctrl+F，所有 Forma 文件） | 看结构、跳到某处 | 能跳，但没有"层"的感觉 |
| 链接（8a、8b、L1-L3） | `[[RA.forma#^id\|RA]]` 指向另一个文件的某个 Node；点了打开那个文件并选中；← / Alt+← 回去；被链的地方显示 🔗N | 能从 Academic 走到 RA 文件，但链接只是字，不知道 RA 里面有什么，也没有"在 Academic 下面"的路径 |
| Node 标题里的链接（A3） | 标题里的链接能点 | 今天就能做一个"RA"Node，标题是指向 RA.forma 的链接（手动做法，见 §4 方案 B 的起点） |

## 3. 别的 App 怎么做（REA，2026-12-18）

分两件事看：**怎么在层之间走**，和**一份内容怎么出现在几个地方**。

| App | 在层之间走 | 一份内容在几个地方 | 读到还是推断 |
|---|---|---|---|
| Workflowy | 点圆点"放大"进入任何一项，只看它和下面的；顶上是路径（breadcrumb），点一段回到那一层，Home 回到最上面 | **Mirror**：一项可以出现在几个地方，改任何一个，所有地方都变；菜单 "See them" 列出所有位置；"Detach Mirror" 变回普通项 | 读到（[navigate around](https://beta.workflowy.com/help/navigate-around)、[mirrors](https://workflowy.com/help/mirrors)）。官方说明没写删除原件、循环、镜像里再镜像会怎样 |
| Logseq | 点圆点放大一块，顶上是路径 | **Block reference** 只显示那一块的字；**Block embed** 是"门户"，显示那一块和它下面所有的子块，可以在里面直接改原件 | 读到（[Logseq 论坛：embed 和 reference 的区别](https://discuss.logseq.com/t/the-difference-between-logseqs-block-embeds-and-block-references/8459)）；路径在 [outline-view.md](outline-view.md) |
| Roam | 同 Logseq（Logseq 学的 Roam） | Block ref 可以换成：embed（改哪边两边都变）、复制的字（改了不影响原件）、别名 | 读到（[Outliner Software 讨论](https://www.outlinersoftware.com/topics/viewt/9127)）；Roam 自己的帮助页没打开 |
| Obsidian | 没有层；靠文件夹、链接、反向链接 | `![[笔记]]`、`![[笔记#标题]]`、`![[笔记#^块]]` 把别处的内容显示在这里，原件改了这里跟着变；官方说明没说能在嵌入的地方直接改（论坛上多年的功能请求就是"在嵌入处直接改"） | 读到（[Embed files](https://obsidian.md/help/Linking+notes+and+files/Embed+files)、[论坛请求](https://forum.obsidian.md/t/edit-transcluded-embedded-notes-blocks-in-place-likely-requires-wyswyg-first/15339)） |
| Notion | 页面里放子页面，顶上是路径 | **Synced block**：原件标 ORIGINAL，副本连着它；改任何一个都变；上面写"Editing in N other pages"能跳过去；"Unsync" 断开；原件有 10 个以上副本时删掉原件会删掉所有副本，撤销不回来 | 读到（[Synced blocks](https://www.notion.com/help/synced-blocks)） |
| XMind | **Drill Down**（F6）：选中的 topic 变成中心，只看它和下面的；路径栏在工具栏下面，点中心那段回到整张；Drill Up（Shift+F6） | 没有。只有 topic 链接（指到另一个 topic 或文件） | 读到（[Drill down & Drill up](https://xmind-help.github.io/en/drilldown_and_drillup.html)）。另：drill down 时新加的浮动 topic，回到整张后看不到 |
| MindManager | **Send To > New Linked Map**：把一个分支拆成新文件；选项"删掉原来的 topic，换成指向新文件的链接"（文章说多数时候要勾上），另一个选项是新文件里加一条链回原图；原来的位置显示链接图标，点了打开新文件；View > Linked Maps 能一起管理，也能合回一张 | 没有内置。用户问"一个分支能不能有几个实例"，论坛专家说只有第三方插件，或 Map Roll-up（要刷新才更新；分支搬走后就断；任务和数字会**重复计算**） | 读到（[MindManager 博客：拆大图](https://blog.mindmanager.com/?p=2776)、[社区：branch instances](https://community.mindmanager.com/comments/6593/vote/toggle)） |
| Heptabase | 白板里放子白板，左上角路径显示这是哪个白板下面的 | 同一张卡可以放在好几个白板上，不移动它；卡片和白板是分开的 | 读到（[Nested whiteboard](https://wiki.heptabase.com/nested-whiteboard)）。没写删除会怎样 |

**一句话：** 在层之间走，大家都是"进入一项，上面一条路径，点路径回去"（Workflowy、Logseq、XMind、Notion、Heptabase 一样）。一份内容放几处，分两派：**链接 / 门**（MindManager 拆成链接的文件、XMind topic 链接、Heptabase 子白板）只放一个入口，内容只在一个地方画；**活的副本**（Workflowy mirror、Logseq embed、Notion synced block）在几个地方都画、都能改。做活的副本的都是"一个数据库"的 App；以文件为单位的 MindManager 没做，Obsidian 只做了只读的嵌入。

## 4. 三个方案（拿 RA 举例）

![三个方案：A 进入、B 门、C 镜像](map-levels/levels-options.png)

![手机直屏：进入后上面是路径，↑ 回上一层](map-levels/levels-phone.png)

### A. 只有一份：RA 是 Academic 里的 Node，"进入"看下一层（Workflowy、XMind Drill Down）

- **数据**：没有 RA 文件。Dr J、Dr Y 是 Academic 里 RA 下面的子项。现在的 RA.forma 用一次剪切粘贴搬进来（在 RA 文件里全选、Ctrl+X，在 Academic 选中 RA、Ctrl+V），然后删掉那个文件。不加新功能。
- **进入**：鼠标停在有子项的 Node 上，旁边出现一个小 ⤢（点 = 进入）；右键 Branch ▸ Show this branch only 照旧；Ctrl+; 照旧。进入后就是今天的 O1 样子：上面路径 `Academic › RA`。
- **新加的**：进入后还能在里面再进入一层（Dr J 旁边的 ⤢），路径变成 `Academic › RA › Dr J`；路径最前面一个 ↑ 按钮和 Alt+↑ 回上一层（今天只能点路径或回到全部）。手机：⋮ 菜单第一行"进入"，路径栏的 ↑ 按钮 44 px。
- **想在两处都看到 RA**（例如 Academic 和 Work 都想有）：另一处放一个普通 Node，标题是指向 RA 的链接（今天就能做，A3）。点它跳过去，内容仍然只有一份。
- **好处**：.forma 格式不变；大部分已经做好（O1），只差入口和"上一层"；和"一张主图、按领域分支"的决定一致（Sprint、看板、快速记录都只读主图，见 §5）；不会有两份。
- **坏处**：一个文件会越来越大（手机打开慢、Syncthing 冲突的机会多；已经做了只画屏幕上的部分，2,000 个 Node 也能用）；Obsidian 的文件列表里看不到 "RA"（可以把进入 RA 的标签页钉住，标签页记得进入了哪一层）。

### B. 只有一份：RA 是自己的文件，Academic 里的 RA 是一扇"门"（MindManager 拆成链接图、Heptabase 子白板）

- **数据**：Dr J、Dr Y 只在 RA.forma 里。Academic 里的 RA Node 是一扇门：它记着"里面是 RA.forma"，自己没有子项。
- **样子**：门 Node 标题后面一个小标记 `↘ 2`（2 = 里面第一层有几项）。标题永远读 RA 文件的标题（RA 改名，门跟着变，不用你改两次）。鼠标停在标记上，出现只读的预览（里面两层）。
- **进入**：点 ↘（手机：第一下选中，第二下进入，和标题里的链接一样）。在**同一个标签页**打开 RA.forma，上面路径 `Academic › RA`；↑ / Alt+↑ / 点 Academic 回去（Obsidian 的后退也行）。直接从文件列表打开 RA 时，路径显示有门指向它的那张图（只有一张时；有几张时 ↑ 给一个小列表）。
- **做一扇门**：右键分支 More ▸ "Move to its own file"（MindManager 的做法：分支搬进新文件，原处留下门，一个撤销步骤）；或者把 Obsidian 文件列表里的 `.forma` 文件拖到 Forma space 上。已经有两份的（你现在的 RA）：把 Node 变成门时，如果 Node 自己有子项，先搬进那个文件的末尾，不丢。
- **合回来**：门的右键 "Bring back into this map"：文件内容搬回门的位置，门变回普通 Node（文件留着，由你删）。
- **好处**：每个文件小，手机打开快，Syncthing 冲突少；Obsidian 文件列表、搜索、反向链接按文件走；同一个 RA 可以从几张图进入（Academic 一扇门、Work 一扇门），内容仍然只有一份——这是 A 做不到的；不会循环（门不把里面画出来，预览只看一层文件、不跟着里面的门走）。
- **坏处**：.forma 格式加一个字段（合并卡）；**和已有决定冲突**：Sprint、主看板、快速记录今天只读主图（§5）。RA 里的任务搬出主图后，Sprint 框就看不到，要等"Sprint 读门后面的文件"那一步（今天的 Sprint 设计留了位置，但没设计）；每一层都要开一个文件，看不到全貌（预览只到两层）。

### C. 活的副本：RA 的内容画在 Academic 里，在哪边改都写回 RA 文件（Workflowy mirror、Logseq embed、Notion synced block）

- **样子**：Academic 里 RA 下面画出 Dr J、Dr Y（虚线框，标"来自 RA.forma"），能像自己的 Node 一样打字、加子项、拖动；写回 RA.forma。
- **好处**：一张图看全部，不用走来走去；内容只有一份。
- **坏处**：最难。一次打字要存两个文件，撤销要跨两个文件；两个文件分别被 Syncthing 合并，冲突更难懂；Sprint、看板、搜索会把同一项算两次（MindManager 的 Roll-up 就有这个问题）；A 镜像 B、B 又镜像 A 会无限画下去，要挡；旧版本 Forma 看到一个空的 Node；手机上要同时打开两份大文件。做活的副本的 App 都是"一个数据库"，以文件为单位的工具（MindManager、Obsidian）都没做。

### 对比

| | A 进入 | B 门 | C 镜像 |
|---|---|---|---|
| 内容只有一份 | 是 | 是 | 是 |
| 同一样东西从几处进入 | 只能用链接 Node | 是（几扇门） | 是 |
| 一眼看全貌 | 是（退回全部） | 否（预览两层） | 是 |
| 文件大小、手机打开 | 一个大文件 | 小文件 | 两份都要开 |
| .forma 格式 | 不变 | 加 `formaDoor`（合并卡） | 加 `formaMirror`，改保存（每步合并卡） |
| Sprint、主看板、快速记录 | 照旧 | 门后面的任务看不到，要另做 | 会重复算，要另做 |
| 要做多少 | 1 个小 PR | 2 个 PR + Sprint 另做 | 4 个以上大 PR |

## 5. 和已有决定的关系

- [decisions.md](../decisions.md) 2026-12-09：**一张主图，按领域分支**；2026-12-10：快速记录存进主图；2026-12-14：Sprint 第一版只从主图拿 Node（以后再读别的文件，设计留了位置）。
- **A** 完全照这些决定。**B 和 C** 会把一部分任务搬出主图（或者在主图里重复出现），Sprint、主看板、快速记录要跟着改。这是要你选的地方之一：选 B 就是把"一张主图"放宽成"一张主图加门后面的文件"。
- [architecture.md](../architecture.md) §2 "Single Source of Truth" 和 §5 "允许多个 View 引用同一份数据"：三个方案都是一份数据；C 最像"多个 View 引用同一份"，但代价最大。

## 6. 要你选的（一次一张卡）

1. **RA 这种下一层的东西放在哪里？**（已选 2026-12-18：**B**）A 同一个文件里进入 / B 各自一个文件、用门连 / A 先做、B 以后再做（我的建议）/ C 活的副本。
   - 建议理由：A 只要一个小 PR，大部分已经做好，不碰文件格式，和"一张主图"一致；B 的门和 A 共用同一条路径栏和 ↑，所以先做 A 不白做，等你觉得某个分支真的该是自己的文件（大、或者要从几处进入）时再做 B。C 代价太大，以文件为单位的工具都没做。
2. （只在选了 B 时问）门后面的任务要不要进 Sprint 和主看板。（已选 2026-12-18：**要**，从主图经过门能走到的文件算主图的一部分，LV4。）

下面这些我自己定，写在 PR 里，不问你：⤢ 的位置和大小、Alt+↑ 这个键（Forma 里没用过，Obsidian 默认也没用）、门的字段名、预览显示几层、路径栏怎么记住从哪扇门进来。

## 7. 怎样存（设计线程决定，不问你）

- **A：文件不变。** 进入了哪一层照旧记在标签页（`formaFocus`），不写进 `.forma`。合并、同步不受影响。
- **B：门 = topic 上一个字段**：`formaDoor: { file: "<vault 里的路径>", id: "<那个文件 root 的 id>" }`。
  - 门 Node 自己的 `title` 留着最后一次读到的标题（给 XMind 导出、旧版本、搜索副本看）；画的时候读目标文件现在的标题。标题不同时，下次存 Academic 时顺便写新的，不单独存一次。
  - 文件被改名、搬家：照 8b 的修复，用 `id` 在所有 Forma 文件里找那个 root（`FormaIndex`，按修改时间和大小缓存），找到就改 `file`。找不到：门变灰，右键"Find the file…"或"Remove door"（删门不删文件）。
  - 门 Node 自己万一有子项（旧版本在另一台设备上加的）：照常画在门下面，不丢、不藏。
  - "Move to its own file"：新文件原来是导图（被拆的 Node 当中心 Node，像 MindManager 的"作为新中心主题"）；**2026-12-19 起是页面**（Node 的标题 = 页面标题，每个分支是页面上的一个 Node）；搬过去的 Node 保留原来的 id（cut 已经保留 id），所以指向 Dr J 的链接靠 8b 的修复找得到；门 Node 保留原来 RA Node 的 id，指向 RA 的链接打开 Academic 并选中门。
  - 旧版本 Forma：门显示成一个普通的 RA Node（没有子项）。数据不丢，两台设备用 BRAT 更新就对了。
- **C：** `formaMirror: { file, id }`，主文件里不存镜像的子项（只有一份）。只在选 C 时再细化。

## 8. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 进入一层后新加浮动东西（XMind 也有这个问题：drill down 时加的浮动 topic 回到全部后看不到） | 加了看不到 | O1 已经处理：进入后新做的浮动东西照样画出来 |
| 链接点到被藏起来的 Node | 看不到它 | O1 已经处理：跳到看不到的 Node 时结束"只看" |
| 标签页名 | 进入后应该知道在哪 | 今天已经是 "文件 · 看到的主分支"；进入更深时显示最深那一层（A 的 PR 里改） |
| Alt+↑ 被系统或 Obsidian 用了 | 键没反应 | Forma 里没用过；Obsidian 默认没绑；PR 里在 Windows 和 Mac 上试，冲突就换，写进 Deviations |
| 页面式 space（PG1 以后） | 页面没有中心 Node | A：页面上的顶层 Node 照样能进入，路径从页面标题开始；B：门可以放在页面上；拆出来的新文件是导图 |
| B：同一个文件有几扇门 | 从哪来的 | 路径记住这次从哪扇门进来（标签页状态）；直接打开时有几扇门就给小列表 |
| B：门指向自己所在的文件 | 进去还是自己 | 不允许做（拖放、菜单都挡） |
| B：Syncthing 两台设备一边拆、一边在改那个分支 | 一边分支没了，一边改了它 | 照 FS12/FS13 合并：被拆的那边删掉了分支、另一边改了里面，合并后改的那边的 Node 回来（不丢，可能出现两次），写进发版说明 |
| C：循环、重复计算 | 无限画、数字翻倍 | 只在选 C 时设计 |

## 9. 小 PR 计划

| 步骤 | 做什么 | 看得见 | 合并 | 模型 |
|---|---|---|---|---|
| LV0 | 这份设计（只有文档） | 否 | 自己合并 | — |
| LV1（A） | 进入任何一层：有子项的 Node 旁边的 ⤢（桌面停在上面时出现）、进入后还能再进一层、路径前的 ↑ 和 Alt+↑ 回上一层、手机 ⋮ 第一行"进入"和 44 px 的 ↑、标签页名显示最深一层。先写失败的测试：`focus.test.ts`（上一层、再进一层）；smoke "go into a level and back (desktop, phone)" | 是 | 自己合并（不碰保存和格式；按 12-15 的规则） | Sonnet 5.5 high |
| LV2（B） | 门：`formaDoor`、↘N 标记、同一个标签页打开、跨文件路径、悬停预览两层、找不到时变灰和修复、把 `.forma` 文件拖进来做门、不能指向自己。测试 `door.test.ts`（找 root、改名修复、旧版本读法）；smoke "open a door and come back (desktop, phone)" | 是 | **合并卡**（`.forma` 加字段） | Opus 5.5 high |
| LV3（B） | "Move to its own file" 和 "Bring back into this map"（写两个文件，不进撤销（2026-12-19 定）；id 保留规则见 §7）。测试：拆出去再合回来，文件内容和原来一样 | 是 | **合并卡**（写文件） | Opus 5.5 high |
| LV4（B，另设计） | Sprint、主看板、快速记录读门后面的文件：设计在 [master-behind-doors.md](master-behind-doors.md)（2026-12-19，步骤 LV4a 到 LV4e） | 是 | 先设计 | Opus 5.5 high（设计） |
| C | 只在选 C 时另写设计 | — | 每步合并卡 | Opus 5.5 high 或 Fable 5.2 high |

建议顺序：LV1，然后等你用一阵子再决定要不要 LV2-LV4。

## 10. LV2 做成了什么（2026-12-18）

- **做一扇门**：右键 Node ▸ More ▸ "Make it a door to a file…"，在列表里打字选一个 Forma 文件（不列出这个文件自己）。Node 的标题变成那个文件的标题。中心 Node 和笔记框不能做门。手机 ⋮ 菜单里一样。
- **样子**：标题后面一个小药丸 `↘2`（2 = 那个文件第一层有几项：中心 Node 的分支，加上浮在 space 上的东西）。还没读到时是 `↘`；找不到文件时是灰色虚线 `↘?`。有笔记的 Node，页面图标在药丸左边。
- **预览**：桌面鼠标停在药丸上，出现那个文件的前两层（浏览器自己的提示框，最多 14 行）。
- **进入**：桌面点药丸，或者选中门按 Alt+↓。手机：第一下选中 Node，再点药丸（44 px 的范围）。都在**同一个标签页**打开，选中那个文件的中心 Node。右键菜单第一行也有 "Open its file"。
- **回上一层**：space 上面的路径开头是上面的文件（`Central › RA`），点它回去，并选中你进来的那扇门；Alt+↑ 一样。直接从文件列表打开 RA 时：只有一个文件有门指向它，就用那个；有几个，Alt+↑ 给一个小列表。路径栏没有分支标签时也会为上面的文件出现。
- **文件改名、搬家**：门记着那个文件中心 Node 的 id。原来的路径找不到（或那里已经是另一个文件），就在所有 Forma 文件里按 id 找；找到就打开，并把门改成新路径（一个撤销步骤）。有几个文件是同一个 id（复制出来的），选名字和原来一样的那个；分不出来就当找不到。找不到：药丸变灰，点它只提示"cannot find"；右键 "Find the file…" 重新选文件，"Remove door" 变回普通 Node（标题和它自己的子项都留着，不删文件）。
- **标题跟着文件**：那个文件的中心 Node 改了名，下次读到时门的标题跟着改（一个撤销步骤）。你在门上自己改的标题留着，直到那个文件再改名。
- **存法**：`formaDoor: { file, id, seen }`（`seen` = 门最后一次跟过的文件标题）。旧版本 Forma 只看到一个普通 Node。
- **代码**：`src/door.ts`（只计算：读写字段、预览、往上的路），`src/space/doormark.ts`（药丸的位置和点中），`src/mapview/doors.ts`（读别的文件、打开、回上一层、做门和删门），`FormaIndex` 多记每个文件的预览和门（`note/linkindex.ts`）。测试 `src/door.test.ts`，smoke `smoke/doors.mjs`（桌面做门、进去、回来、Alt+↑/↓、删门；手机点门和回来；文件搬家后找回、找不到时变灰）。

**只写一个链接的新 Node 自动是门（2026-12-23，主人 ok，合并卡）**：新建的 Node（还叫 Main Node / Child Node 时）里只打 `[[RA]]`，而且没有子项，就自动变成门；句子里的链接、旧的 Node 都不变。先存打的字，再变成门，各算一个撤销步骤，所以 Ctrl+Z 一次回到普通链接。代码：`door.ts` doorLink（标题是不是一个指向整个文件的链接）、`mapview/doors.ts` typed、`viewhost.ts` setTitle 之后通知。偏差写在 [decisions.md](../decisions.md) 2026-12-23。

## 11. LV3 做成了什么（2026-12-18）

- **Move to its own file**：右键 Node（没有子项的也可以，2026-12-31 起：新页面只有标题，是普通撤销步骤）▸ More ▸ "Move to its own file"（手机 ⋮ 菜单一样）。Node 下面的分支搬进一个**新文件**，放在这个文件旁边，名字跟 Node 的标题（重名时加 " 1"），新文件是页面（2026-12-19 起；原来是导图），页面标题是 Node 的标题，每个分支是页面上的一个 Node。Node 自己留在原处变成门：它的 id、笔记、状态、标签都不动。搬过去的 Node 保留原来的 id，所以指向它们的链接靠 8b 的修复（按 id 在所有 Forma 文件里找）照样找得到。
- **先写新文件，再从这里拿走**：新文件写完、读回来对过，分支才离开这个地图。中间断电或者 Syncthing 半路同步，最坏是两边都有（不会两边都没有）。写文件期间分支被改了：什么都不搬，新文件进回收站。
- **Bring back into this map**：门的右键 More ▸ "Bring back into this map"。那个文件的分支回到 Node 下面（页面：页面上的每个 Node，从上到下；导图：中心 Node 下面的分支）（接在它自己的子项后面），那个文件里浮着的东西（页面：笔记、看板、图片）在这里浮着（页面的来自另一个坐标系，所以按屏幕的排版避开已有的东西；导图：同样的位置），文件里的 Sprint 列表加进来（这里已经有的不重复），中心 Node 上的笔记给 Node（Node 自己有笔记时接在后面，2026-12-23 起；之前会丢掉文件那份）。这个地图存好以后，那个文件进**回收站**（不是留着：留着就是两份）。不做的时候：别的文件或这个地图里另一个 Node 也有门指向它（那扇门会指向空）、它正开在一个标签页里（那个标签页还会存它）、它还有没存好的改动，或者它有和这里同 id 的 Node。
- **撤销**：搬出去、搬回来都**不是撤销步骤**（你 2026-12-19 定的：撤销只管一个文件）。做完以后这张图的撤销历史从这里重新开始（和从磁盘读到新版本时一样），提示里写着用 "Bring back into this map" 搬回来。Ctrl+Z 不会动另一个文件。
- **把已有子项的 Node 做成门**（LV2 的 "Make it a door to a file…"，你的 RA 情况）：Node 的子项先接到那个文件中心 Node 的最后面（那个文件是页面时：排成一列放在页面已有的东西下面），写好了才从这里拿走；这也不是撤销步骤，要拿回来用 "Bring back"。LV2 的偏差 (b)（子项留在门下面）作废。
- **Sprint**：搬出去的卡片保留它们的 Sprint 钉子（`formaTask.sprint`），但在 LV4 之前 Sprint 框读不到门后面的文件，所以看不到它们；搬的时候提示一句。搬回来就又看得到。
- **往返**：搬出去再搬回来，地图的内容逐字节一样（`src/doormove.test.ts`）；有 XMind 关系线时，回来的关系线排在列表最后（Forma 不画关系线）。
- **代码**：`src/doormove.ts`（只计算：能不能搬、拿走分支、新文件、按 id 拿回、搬回来），`src/mapview/doors.ts`（写文件、回收站、做完后让撤销重新开始）。测试 `src/doormove.test.ts`（内存里的文件和真的 MapStores），smoke "doors: move a branch to its own file, Ctrl+Z leaves it, bring back (desktop)"、"doors: move a branch to its own file (phone)"。

## Deviations

- 原来的 O1 菜单字 "Show this branch only" 不改；⤢ 和手机菜单的"进入"只是另一个入口，不加新的 UI 词（规则 9）。手机菜单的英文字在 LV1 里定，用最短的（例如 "Go into"）。
- ~~B 里拆出来的新文件做成导图，不做成页面~~ **2026-12-19 改了（负责人）：新文件做成页面**，见 decisions.md 同日"Move to its own file makes a page"。
- B 里门的标题读目标文件，但不单独为它存一次 Academic（避免两台设备来回写），下次你改 Academic 时顺便更新。
- LV2：没有做"把 Obsidian 文件列表里的 `.forma` 拖进来做门"（拖进来的数据在真 Obsidian 里是什么样子，smoke 测不到）；先用菜单 "Make it a door to a file…"，拖放以后再加。
- LV2：已经有子项的 Node 做成门时，子项留在门下面照常画，不搬进那个文件（搬是 LV3 "Move to its own file" 的事，写两个文件要合并卡）。
- LV2：悬停预览用浏览器自己的提示框（停一会儿才出现），不是自己画的窗口；手机没有悬停，看 `↘N` 的数字。
- LV2：§7 说门的标题"下次存 Academic 时顺便写"。这样要在每一次改动里加一个钩子；改成：那个文件的标题变了（和门上次看到的不同）才改一次门，算一个撤销步骤。只在那个文件的中心 Node 改名后发生，两台设备都改成一样的字，合并（N5b）不会冲突。
- LV2：路径前面没有单独的 ↑ 按钮（那是 LV1 的东西，没做）；路径里上面文件的名字本身就是回去的按钮，加上 Alt+↑。
- LV2：手机上药丸的 44 px 范围只在 Node 的框里面算（和笔记图标一样），点到框外面算点空白。
- LV2：Alt+↓ 打开选中的门（设计里没写，和 Alt+↑ 配对）。
- LV3：看板和看板里的列、卡片，笔记框、Sprint 框、图片、门都不能 "Move to its own file"（看板的列和卡片要跟着看板走）。
- LV3：新文件的中心 Node 用新的 id，门保留原来 Node 的 id（一个 id 只在一个地方）。搬回来以后，指向那个文件中心 Node 的链接找不到了（那个 Node 不在了，它的标题在门上）。
- LV3："Bring back" 把文件放进回收站，不是留着（§4 B 原来写"文件留着，由你删"）：留着就是两份，和你要的相反；回收站里还找得到。
- LV3：XMind 关系线两端都在搬走的分支里才跟着走；一端在外面的留在这个地图（Forma 不画它们，不丢）。
- LV3：搬回来时，文件中心 Node 上除了标题和笔记的东西（例如它的标签）不搬过来；它们留在回收站里的那个文件里。
- LV3：这台设备记住的看板、笔记框大小是按文件记的，搬到新文件后它们回到默认大小。
- LV3：在另一个文件里放 Node（搬出去、做门时接到已有文件后面）会清掉那个文件的撤销历史，和从磁盘读到新版本时一样：那边一撤销就会把分支弄丢或弄成两份。
- LV3：把一个不能搬的 Node（看板和它里面的列、卡片，图片）做成门时，它的子项照 LV2 留在门下面，不搬。
- LV3：菜单图标用已有的 `split`（搬出去）和 `map`（搬回来），网页版的图标表不用加新的。
- LV3：做门时目标文件已经有这些 Node：完全一样就删掉这里的副本；不一样就不做。新文件不会写在刚被别人占用的名字上，只差大小写的名字也算占用。只读的冲突副本里不搬出也不搬进，也不搬回来（会提示）。有不止一张画布的文件不搬回来（别的画布会进回收站）。做门（Make it a door to a file…）后的提示不提 Bring back：它会把整个文件搬回来，不只是这些分支。有 XMind 概要或外框的 Node 不搬（它们按位置跨着子项）。搬回来只带两端都回来的关系线；文件里有门指向这张图时不搬回来。
- ~~LV3：新文件做成导图，不做成页面~~ **2026-12-19 改了（负责人）：做成页面**，分支各是页面上的一个 Node，带 `formaOut` 记号，搬回来时放回 Node 下面（见 decisions.md 同日的一条）。

## 12. 门和链接能不能合并，能不能几处同步（2026-12-23 调研，还没决定，没有代码）

主人问的：点门停在页面标题而不是里面的 Node；门和链接能不能整合成一样东西；"一处算进去"能不能改成几处同步。

### 现在已经是怎样（读 `main` 4b68700）

- **内容只有一份，本来就是同步的。** 门和链接都指向同一个文件；改了那个文件，每个入口读到的都是新的。
- **两扇门指向同一个文件今天就可以。** Sprint 读的时候那个文件只读一次，卡片算在图上排在前面的那扇门下面（`src/joined.ts`；测试 `joined.test.ts`，"loops and a second door to one file"）。不会算两次。
- **想让某扇门不算**：把那个 Node 标成 Reference（Reference 下面的门不跟进去，同一个测试文件）。所以不需要新开关，也不需要挡住"只能一处开"。
- 缺的只是：界面上看不出另一扇门的卡片算在哪里。
- **点门停在标题的原因**：门记着目标文件中心 Node 的 id，打开时选中并居中那个 Node（`mapview/doors.ts` open → `space/links.ts` goTo）。页面（2026-12-19 起 Move to its own file 做的就是页面）的"中心 Node"就是页面标题。

### 别的 App（补充 §3）

| App | 一个入口和"提一下"怎么分 | 几处出现时算哪一处 |
|---|---|---|
| Tana | 同一个 Node 可以放进别处当 reference，在哪改都改原件 | 每个 Node 只有一个 owner（它的上级）；删 reference 不删原件（[Nodes and references](https://outliner.tana.inc/learn/features/nodes-and-references)） |
| Notion | 整块的 Link to page 像子页；句子里的 @ 提及像超链接（[Links & backlinks](https://www.notion.com/en-gb/help/create-links-and-backlinks)） | 这一页没写 |
| Workflowy | Mirror：改任何一处全部都变；Detach Mirror 变回普通项（[Mirrors](https://workflowy.com/help/mirrors)） | 帮助页没写搜索和标签怎么算 |
| OneNote | Loop 组件几处同步，内容存在 OneDrive；手机和 Mac 还不支持（[Use Loop components](https://support.microsoft.com/en-US/OneNote/loop/use-loop-components-in-onenote)） | 没写 |

### 能做的几种

| 做法 | 看到什么 | 代价（估计） |
|---|---|---|
| 一个"链接"概念 | 整个 Node 只是一个指向 `.forma` 的链接 = 门（↘N、名字跟着文件、算进主图）；句子里的链接 = 只是提到。不加开关，不想算就标 Reference | 1 个 PR，合并卡（打字时会写 `formaDoor`）。只对新打的、没有自己子项的 Node，旧链接不变 |
| 在两处展开只读 | 门下面直接看到那个文件的第一层，点了进去改 | 1 到 2 个 PR；读别的文件的部分 LV4 已经做好 |
| 在两处展开还能改（§4 的 C） | 在哪边打字都写回那个文件 | 4 个以上大 PR；打字要存两个文件，撤销和 Syncthing 冲突更难懂，手机要开两份文件。LV4 已解决"算两次"和写回，打字、拖动、撤销还没有 |

**建议**：做第一行。先不做能改的镜像。

**停在标题**：目标是页面时改成选中页面上第一个 Node（没有 Node 才停在标题）；目标是导图时照旧选中心 Node。一个小 PR，先写失败的测试。

**已做（2026-12-31）**：设置里的试用开关 Settings ▸ Trials ▸ Doors open inside the page，默认关。开了以后，门进到页面会选中第一个导图（有子项的 Node），没有就第一个 Node，再没有就第一个笔记框或看板（`door.ts` `landingOf`）。
