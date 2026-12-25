# 自由连线：从一样东西拉一条线到另一样

**状态（2026-12-25）：C1（规则和两个旧问题）做好了，还没有画线；下一步 C2。** 你的两个选择在第 7 节；步骤在第 11 节：你说了五步全部做，按顺序；动到存档的三步要合并卡。C1 怎样做的在第 12 节。

> 仓库里的这份是正本。相关：[boundary-summary.md](boundary-summary.md)（框，很多规则照它的）、[internal-links.md](internal-links.md)（文字里的链接）、[map-levels.md](map-levels.md)（门）、[draw-visible.md](draw-visible.md)（只画屏幕上的）。读的代码：`main` ea743b6。图是真的 Forma 画面加上画上去的线，源文件在 `connectors/source/`。

![连线的样子](connectors/desktop.png)

## 1. 一句话

选中一样东西，拉一条线到另一样。线上可以写字，两边不管怎么搬，线都跟着。能连的：Node、note box、图片和文件、看板、Gantt、Sprint 框、Daywheel 框、Add view 的框、Boundary。

线只是给人看的：**不改状态、进度、日期，也不算 Gantt 的先后**。文字里的链接（Ctrl+K）是另一样东西：链接用来跳过去，线用来让人看出两样有关系。

## 2. 现在有什么

- XMind 叫它 relationship。从 XMind 打开的文件里有的话，Forma 一直留着，但**不画**。它存的就是两头的 id、一个 id 和线上的字，我们直接用同一份，不另外发明。
- 很多地方已经会照顾它：复制、Ctrl+D、剪切、变成 note box 再变回来、Move to its own file、Bring back、`.md` 来回、两台设备合并。
- **查出两个旧问题**（用小测试跑过，第一步先修）：
  1. 有一条线接在 Boundary 上时，在这份图里剪切**任何**一个 Node，那条线就不见了，因为代码只认 Node，不认框。
  2. 删掉一个 Node，接着它的线还留在文件里，两头少了一头。现在没有画，所以看不出来。

## 3. 怎样连、怎样改（电脑）

| 做什么 | 会怎样 |
|---|---|
| 选中一样，按住它下面的小圆点拖到对方 | 对方亮起来，放手就连好 |
| 拖到空白处放手 | 在那里新建一个 note，马上可以打字，线已经连着。什么都没打就离开，note 和线都不留 |
| 右键 → **Connect to…**，再点对方 | 一样连好。这时可以先移动画面、缩放、打开折起的分支；Esc 取消 |
| 刚好选中两样，右键 → **Connect** | 从先选的连到后选的 |
| 点线，或线上的字 | 选中这条线 |
| 双击线，或选中后按空格 | 在线上打字。Enter 或点别处保存，Esc 不改 |
| 拖选中的线两头的圆点 | 改接到别的东西；放在空白处就回到原来的 |
| 拖选中的线的中间 | 把线拉弯，绕开挡着的东西。右键 → **Reset shape** 变回自动 |
| 右键线 | Text、Arrow ▸（没有、一头、两头）、Colour ▸（灰和 6 种分支颜色）、Go to other end、Remove |
| 选中线按 Delete | **只去掉线，两边的东西都在** |

- 新的线是灰色弯线，箭头在后面那一头。只有箭头和颜色能改，不做粗细、线型那一整排设置。
- 接在哪一边由 Forma 选：短、少压到别的东西的那一边；搬动以后重新选。
- 线画在框和树的线上面，在 Node、note box、图片和看板的下面，所以点东西还是点到东西，不会点到线。
- 两样之间已经有线时，再连一次只是选中那一条。不能连到自己，也不能连到中心 Node 变成的页面标题。
- 每一步都是一个 Ctrl+Z。

![怎样开始拉线](connectors/choice-start.png)

## 4. 折起和藏起

![折起时的两种做法](connectors/choice-fold.png)

分两种情况：

| 看不见的原因 | 线怎样 |
|---|---|
| 被**收在**一样看得见的东西里：折起的 Node、折起的 Boundary、看板或 Gantt 里的卡片 | 接到收着它的那样东西上，变虚线。打开就回到原处 |
| 被**藏掉**：Hide Done、筛选、只看一支 | 线也不画，出现时一起回来 |

- 两头都收在同一样东西里时不画。
- 几条线因为折起而变成同样的两头时，只画一条，中间写有几条，例如 “3”；打开后各自的字都在。
- 看板里的卡片不画自己的线，线停在看板的边上（和框一样，看板保持干净）。
- 虚线能选中，也能 Go to other end：会打开折起的地方再过去。

## 5. 和别的功能一起时

| 情况 | 会怎样 |
|---|---|
| **搬动、排版变了** | 线跟着走。拖的时候就跟着手，不等放手 |
| **复制、Ctrl+D** | 两头都在复制的里面，线一起复制；只复制一头，不带线 |
| **剪切再贴到同一份图** | 等于搬家，接到外面的线也回来（今天会丢）。贴到别的文件，只带两头都在里面的线 |
| **删掉一头** | 线一起去掉，Ctrl+Z 一起回来 |
| **Turn into note box** | 里面的线接到这个 note box 上；变回导图时，还在的那几行，线回到原来的 Node |
| **Turn into Markdown file** | 线不写进 `.md`，留在 `.forma` 里。在 Obsidian 里删掉那一行，线先留着等它，跟框和 Summary 一样 |
| **Move to its own file** | 两头都搬走的，一起走。只搬走一头的，线接到门上；Bring back 后回到原来的 Node |
| **别的文件里的东西** | 不能连过去。先用门或链接 |
| **两台设备同时改** | 各加各的线都在；同一条线两边都改了，后改的算。一边删了 Node，另一边刚接上线：Node 照旧删掉；线上有字时，像今天一样另存一份冲突副本 |
| **搜索** | 线上的字搜得到，跳到线的中间并选中它。大纲里没有线这一行 |
| **Copy as outline、贴到别的 App** | 没有线，也没有线上的字 |
| **缩得很小** | 线照画，字变成灰条看不清时不写字。小地图不画线 |

## 6. 手机（竖屏）

![手机](connectors/phone.png)

- 选中一样 → ⋮ → **Connect to…**，上面出现一行 “Tap what to connect to” 和 Cancel。这时手指照样能移动和缩放画面，点到的东西就连上。多选刚好两样时，⋮ 里是 **Connect**。
- 没有拖出来的圆点：手指拖是移动画面，圆点又小又容易按错。
- 点一下线就选中（按得到的宽度 44 px，但旁边有东西时东西优先），出来一条菜单：Text、Arrow、Colour、Remove，⋮ 里有 Go to other end。
- 选中后两头的圆点可以拖去接别的东西。拉弯只在电脑上做，手机照着画。
- 手指在线上滑动是移动画面。

手机屏幕小，线的另一头常常在外面，所以 **Go to other end** 在手机上最有用。

## 7. 你决定的

| # | 问题 | 你选的（2026-12-24） |
|---|---|---|
| 1 | 电脑上怎样开始：选中后有**小圆点可以拖**，还是**只用右键菜单** | **小圆点**，右键 Connect to… 也有 |
| 2 | 一头折起时：**线接到折起的 Node 上**，还是**线一起藏起** | **接到折起的 Node 上**，变虚线 |

叫什么是我定的，想改随时说：菜单写 **Connect to…**，说明里叫 **connector**。不叫 line，因为 Forma 里 line 已经是笔记的一行（Copy link to line）；不叫 relationship，太长。

## 8. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 删、搬、转换的地方很多，漏一处线就断 | 文件里留下只有一头的线 | 和框一样：每次编辑后在同一处（`ViewHost.apply`、`MapStore.edit`）对一次，紧接在 `settleSpans` 后面，在同一个撤销步骤里 |
| 一头的 id 不是 Node，是框的 id（XMind 可以连框） | 今天一剪切就丢 | “这个 id 还在吗”只问一个函数，它认 Node，也认树里的框 |
| 旧的 XMind 文件突然多出线 | 画面变乱，可能有人不要 | 发版说明写清楚；选中按 Delete 就去掉。XMind 里手工拉的弯不照画，也不删 |
| 画面乱：线穿过文字 | 看不清 note 里的字 | 选边时避开东西；还是压到就手工拉弯。不做直角的自动绕路：Excalidraw 自己写过那是最难的一块（第 9 节） |
| 误拉出线 | Miro 用户一直抱怨 | 圆点只在选中**一样**时出现，鼠标经过不出现；只有画出来的圆点能按；Esc 随时取消 |
| 小圆点和别的把手抢地方：折起的按钮在右边，note 的把手在上面，图片在四角，改宽度在两边 | 按错 | 圆点放在下面正中间，那里现在没有东西。离下一个 Node 很近，所以旁边的 Node 优先。图片的按钮排（[picture-tools.md](picture-tools.md)）放不下时会在图的下面，这时圆点在图和按钮排之间，按钮排往下让开 |
| 两头都在屏幕外，线却穿过屏幕 | 线不见 | 按整条线的范围算要不要画，树的线今天就是这样（`space/cull.ts`） |
| 大图变慢：每条线要比较 16 种接法 | 重画变慢 | 只看两头之间的东西；两头和中间都没动就不再算。2,000 个 Node 加 200 条线，重画不超过现在的 10 % |
| 增量重画和整张重画结果不同 | 自动检查（I1）会失败 | 接哪一边只由现在的位置决定，不看上一次接哪里 |
| 页面上画的位置和存的位置不同（`drawnPlace`） | 线头偏掉 | 一律用画出来的位置 |
| 一头在门后面的文件里 | 今天留下只有一头的线 | 搬走时改接到门上，记下原来的 id，Bring back 时换回来 |
| 从 Sprint 框、快速记录或别的地方删掉一个有线的 Node | 那份图没打开，线没人管 | 同一处规则也跑在 `MapStore.edit`，不靠画面 |
| 还没更新的设备 | 旧版 Forma 不画线，但留着；它剪切时会丢掉接着框的线，删 Node 会留下断的线 | 两边都更新；断的线新版不画，下次编辑时清掉 |
| 线多了以后被当成任务先后 | 以为 Gantt 会跟着动 | 写明不算。要做先后，另外设计 |

## 9. 别的 App 怎么做（REA，2026-12-24，只写读到的）

| App | 读到的 | 我们拿什么 |
|---|---|---|
| **XMind Relationship** | 三种做法：先选一个再点按钮再点对方；先点按钮再点两个；选中两个再点按钮。点空白处会建一个浮动 topic 并连上。双击或空格打字。两头的圆点改接别的，方块改弯度；没有手动动过的那一头会自己找最近的边。Delete 删线。框也可以当一头（[说明](https://xmind.com/user-guide/relationship-new)、[旧说明](https://xmind-help.github.io/en/relationship.html)） | 做法几乎全部；手机的做法就是“先选，再点对方” |
| **XMind 折起时** | 用户说折起后线全部不见，想要线接到最近一个看得见的上级，还想要虚线或淡一点（[2023 的帖子](https://support.xmind.net/hc/de/community/posts/19344150916505-Feature-Request-Relationship-Options-when-Branches-are-Collapsed)）；[2020 也有人](https://support.xmind.net/hc/en-us/community/posts/900001093606-A-marker-showing-relation-when-nodes-are-folded)要一个记号，免得漏看。两帖都没有回复 | 第 7 节问题 2 选的就是他们要的 |
| **Excalidraw** | 箭头的一头记着接的是谁、接在哪个位置，搬动就跟着算（读了公开源码 `binding.ts`）。画箭头时靠近就自动接上，按住 Ctrl 不接。删掉形状，箭头留下，那一头变成没有接（同一份源码）。直角箭头的两篇文章说，难的是“画得像人画的”，避开东西的简单做法会绕得很怪（[文章](https://plus.excalidraw.com/blog/building-elbow-arrows-part-one)） | 拖出来、对方亮起、放手就接上。不学的：线可以不接东西（我们的线一定有两头），直角绕路 |
| **Obsidian Canvas** | 鼠标到卡片边上出现圆点，拖到另一张；放在空白处可以新建卡片。双击写字，右键 Follow connection 跳到另一头，箭头有没有、一头、两头。手机：先点卡片，再拖边上的圆点；点线出工具栏（[帮助](https://obsidian.md/help/plugins/canvas)）。固定接在四边之一，搬动后不会换边，[用户 2022 年起一直在要](https://forum.obsidian.md/t/canvas-auto-change-connection-points-when-connected-items-are-moved/49290)自动换 | 空白处新建、Follow connection、三种箭头；换边我们一开始就自动 |
| **Miro** | 鼠标经过就出现连线的圆点。39 个人投票要关掉它：太近时误拉、双击改字变成拉线、Esc 不能取消（[帖子](https://community.miro.com/ideas/be-able-to-turn-off-the-automatic-connection-lines-6787)） | 圆点只在选中时出现，Esc 一定能取消 |
| **iThoughts**（iPhone、iPad） | 选中一个，点按钮，再点另一个；长按线改颜色、箭头、字（[说明](https://www.toketaware.com/ithoughts-howto-relationships)） | 手机的做法一样 |

没查到：XMind 手机版怎样连、XMind 删掉一头或筛选时线怎样。这些是我定的。没有打开这些 App 实测。

## 10. 存法（内部细节，线程自己定）

- 用 XMind 的写法，放在 sheet 上：`relationships: [{ id, end1Id, end2Id, title? }]`。从 `end1Id` 到 `end2Id`，箭头默认在 `end2Id`。
- 只在改过时才多一个字段：`formaLine: { arrow?: "none" | "both", color?, bend?: { x, y } }`。`color` 和自由框一样是分支颜色的序号；`bend` 是线的中间离自动位置多远，所以搬动后弯度还在。
- 搬到门后面的一头：`formaLine.was: { end1?, end2? }` 记原来的 id，`end1Id` / `end2Id` 换成门的 id。
- XMind 自己的 `style`、`controlPoints`、`lineEndPoints` 原样留着。能确定意思的才照画（箭头、颜色），C2 用真的 XMind 文件核对后再定。
- 新模块，都只计算：`src/connectors.ts`（读、修、建、改、哪一头接到谁）、`src/connectorpath.ts`（接哪一边、弯线、字放哪里、点到没有）。画在 `space/connectordraw.ts`，选中和拖动在 `space/connectors.ts`，手机的条在 `mapview/connectormenu.ts`。
- 它不是方块，也不是 `SpaceObject`（那些都是 Node）。选中它时没有 Node 被选中，跟树里的框一样。
- 合并已经按 id 一条一条合（`store/merge.ts` `mergeById`），只补“一头没了”和“有字就留副本”。

## 11. 分步计划（2026-12-24 已 go，五步全部）

| 步 | 做什么 | 你看得到 | 改 `.forma` 格式 | 模型 | 合并 |
|---|---|---|---|---|---|
| **C1** | 规则：谁还在、删一头线就走、剪切不再丢；先写会失败的测试，修第 2 节两个旧问题 | 看不到 | 没有新字段，但会清掉断的线 | Opus 5.6 high | 合并卡（动到存的东西） |
| **C2** | 画出文件里的线：接哪一边、字、折起、藏起、看板、缩小、大图速度；电脑和手机 | 旧 XMind 文件里的线出现 | 不改 | Opus 5.6 high | 自己合并 |
| **C3** | 建、选中、打字、改接、删：圆点、Connect to…、Connect、空白处新建 note、Go to other end；手机的条 | **能连线了** | 不改（XMind 已有的写法） | Opus 5.6 high | 自己合并 |
| **C4** | 箭头、颜色、拉弯、Reset shape，搜索线上的字 | 能改样子 | **新字段 `formaLine`** | Sonnet 5.6 high | 合并卡 |
| **C5** | 转换收尾：剪切再贴回、note box 来回、`.md`、Move to its own file 和 Bring back、合并冲突 | 不再丢线 | **`formaLine.was`** | Opus 5.6 high | 合并卡 |

**顺序：** C1 → C2 → C3 → C4 → C5。做到 C3 就能天天用。C2 和 C3 改画图和手势，不要和别的改同一处的线程同时跑（图片裁剪也会改手势和手机菜单）。

**每一步都要试的情况**（Boundary 那六步的审查大多错在这里）：只看一支、Hide Done、撤销和重做、开两个标签页、看板变大变小、页面左上边缘、从门带回来。

## Deviations（小的不清楚，我选了保守的）

- 页面标题（页面的中心 Node）不能当一头；思维导图的中心 Node 可以。从导图变成页面时，接着它的线留在文件里不画，变回导图就回来。
- 线不能接到 note 里的某一行。要指到一行，用 Copy link to line。
- Hide Done 藏掉的东西，它的线一起藏，不接到上级：已经做完的事不该再拉出线来。
- 两台设备各自给同样的两样东西连了线时，两条都留着，画的时候稍微分开。
- 快捷键先不给，两个命令可以在 Obsidian 的 Hotkeys 里自己设。XMind 用 Ctrl+Shift+R。

## 12. C1 做成了什么（2026-12-25）

规则只有一句：**线的两头都在，线才在**。看不到变化，没有新字段。

- `src/connectors.ts`（只计算）。`endsIn` 是唯一回答“这一头还在吗”的地方：认 Node（浮动的、note box、图片、看板都是 Node），也认树里的 Boundary 和 Summary 括号。复制、剪切、note box 来回、`.md` 折起和打开、搬到自己的文件、撤销都改用它。
- 每次编辑后 `settleLines` 对一次，紧接在 `settleSpans` 后面（`ViewHost.apply`、`MapStore.edit`），在同一个撤销步骤里：一头没了，线就走；Ctrl+Z 一起回来。
- 旧问题 1（剪切任何 Node 就丢掉接着 Boundary 的线；Back to note 也会）和旧问题 2（删 Node 留下断线）都先有失败的测试：`src/connectors.test.ts`，里面还有随机编辑的测试。
- 顺便补的，都是同一条规则：复制和 Ctrl+D 一个分支时，里面接着 Boundary 的线也复制；变成 note box 或折进 `.md` 时，接着里面 Boundary 的线一起收着，打开就回来；两头各在一个 note box 里的线，两个都变回导图后会回来（`relinkAll`，也是每次编辑后对一次）。

**C1 的 Deviations（保守的做法）：**

1. Move to its own file 只搬走一头的线，在 C5 做好以前留在原来的图里等着（不画），Bring back 后就好了，门里还有门也一样：那扇门搬走时，等它的线跟着走；分不清等的是哪扇门，就两边都留着，回来时合成一条。搬走的 Boundary 一去一回都留着自己的 id，接着它的线也一样。所以图里有门时（折进 note box 的门也算），断的线不清掉。
2. 旧版留下的断线，只在图里没有门、整份文件里也找不到那个 id 时才清。认不得的东西的 id（XMind 以后的新东西）当作还在；没有写明两头的线不动。
3. 两台设备：一边删了 Node（线跟着走），另一边改了这个 Node，合并后 Node 留下，它的线也回来。单独去掉的线不会回来。
4. 从 Sprint 框等地方删掉门后面的卡片，提示上的 Undo 把线也带回来；存档失败退回时也一样。
5. 剪切再贴回时接到外面的线还是会丢（剪切一扇门也一样：接着门后面东西的线会丢；用拖的不会），合并时“一头没了但线上有字”还没有另存副本：照计划都在 C5。
