# P1、P2、P3 当作时间：这个 Sprint、下一个、以后再说

**状态（2026-12-24）：用法都已决定（第 7 节）。PP1（Add cards 分组）、PP2（框上的一行）和 PP4（速记里打 `!1`）已做好，PP3 还没写。** Andrew 2026-12-24 已同意第 8 节四步按顺序全部做，不用每步再等 go；PP3 合并前仍然给合并卡。

> 仓库里的这份是正本。相关：[sprint-view.md](sprint-view.md)（图钉的 10 个决定）、[sprint-module.md](sprint-module.md)（Sprint 框）、[planner-levels.md](planner-levels.md)（When）、[typing-tags-priority.md](typing-tags-priority.md)（按 1 2 3、打 `!1`）。读的代码：`main` 2be16de。图在 [priority-as-time/](priority-as-time/)，是真的 Sprint 框，再把这份设计要加的画上去（`source/gen.mjs`）。

起因是 Andrew 待办里的一句：“where to see like P1 is should be working in the sprint, P2 should be working in the recent sprint, P3 and P4 is maybe/someday ?”。“recent sprint” 当作下一个 Sprint 来理解。

## 1. 一句话

**优先级说“打算什么时候做”，图钉说“答应这一期做完”。** Sprint 框会告诉你哪些 P1 还没放进来，按一下就放；Add cards 按 P1、P2、没有优先级、Someday 分组；结束 Sprint 时，P2 可以一起带进新的 Sprint。没有东西自己跑进或跑出 Sprint。

![Sprint 框：还没放进来的 P1，和分好组的 Add cards](priority-as-time/add-cards.png)

## 2. 现在已经能做到多少

| 想做的 | 现在 |
|---|---|
| 把 P1 都放进这个 Sprint | 能，要三下：Add cards → P1 → Add all（[现在的样子](priority-as-time/now.png)） |
| 把 P2 都放进下一个 Sprint | 能，在下一个 Sprint 的框里同样三下 |
| 知道还有哪些 P1 没放进来 | **不能**，要自己打开 Add cards 去筛 |
| 看“以后再说”的清单 | 勉强：Add cards 筛 P3，或搜索 `!3` |
| 以后再说的不要挡路 | **不能**：Add cards 默认把 P3 和别的混在一起，Add all 会一起放进去 |
| 结束 Sprint 时处理 P2 | **不能**，P2 一直是 P2 |
| P4 | 没有，只有 P1、P2、P3 |

12 月 15 日记下这个想法时写的“优先级只排候选卡片”，现在多了几样：也排 Sprint 框里的卡片和 Daywheel 里的卡片，能用来搜索和筛选（`!1`、Display）。**它仍然从来不会把卡片放进或拿出 Sprint。**

## 3. 比较过的做法

| 做法 | 按 P1 之后 | 好处 | 坏处 |
|---|---|---|---|
| 0. 不改 | 没有事，要自己去筛 | 不用做 | 会忘记 P1 |
| 1. 最小：只把 Add cards 分组 | 没有事；打开 Add cards 时 P1 在最上面 | 很小，Someday 不再混进来 | 不打开就看不到 |
| **2. 提醒，你来加（Andrew 选了这个）** = 1 + 框上一行 | 框上写着哪几个 P1 还没进来，Add 一下 | 不会漏；Sprint 里有什么仍然由你定 | 多按一下 |
| 3. 标 P1 就放进去 | 马上进这个 Sprint，有 Undo | 少按一下 | Sprint 做到一半会越来越满；按错 1 就改了承诺 |
| 4. P1 就等于这个 Sprint，没有图钉 | 所有 P1 都在里面 | 只有一件事要记 | 见下 |

图：[提醒](priority-as-time/choice-a.png)、[自动放进去](priority-as-time/choice-b.png)、[等于](priority-as-time/choice-c.png)。

**为什么没有推荐第 4 种：**

- 正在做的 P2 会被移去下一个 Sprint。Andrew 现在放在 Sprint 里的卡片，看得到的那一张正好是 P2、WIP。
- 改掉 12-14 的两个决定（[decisions.md](../decisions.md)）：“卡片靠图钉进 Sprint，P1 只用来排序和筛选”；“P3 的快活儿可以承诺，暂时开始不了的 P1 可以不承诺”（sprint-view 决定 1）。
- 每次结束 Sprint，都要把整张图的 P2 改成 P1。

第 3 种也改掉第一个决定。planner-levels 第 2 节写过“优先级继续只表示重要”；第 1、2 种改了它的意思（优先级也表示打算哪一期），但不改它的规则：给了时间的，时间说了算（第 5 节）。

**别人怎么做**（2026-12-24，都是帮助页）：[Todoist](https://todoist.com/help/articles/introduction-to-priorities-Wy82Jp) 有 P1 到 P4，P4 就是“没有设”，优先级只排序。[Linear](https://linear.app/docs/use-cycles) 的 Sprint（cycle）说明里没有提到优先级；能自动加进来的是“已经开始做”的，不看优先级。[Things](https://culturedcode.com/things/support/articles/4001304/) 的说明里没有优先级这一栏；Someday 是单独一张清单，不出现在别的清单里，每两三个月看一次。三家都没有把优先级当成 Sprint；Someday 不混进平常的清单，这一点照 Things。

## 4. 怎么用

### 框上的一行

- 当前 Sprint 的框：`2 P1 not in this Sprint: Ethics form, Renew passport · Add 2`。没有就没有这一行。名字太长时截断，Add 只加这一行数到的。
- 下一个 Sprint 的框：同样一行，数的是 P2。
- Add 之后卡片在 Backlog，一次 Ctrl+Z 撤回。优先级不变。
- 从 Sprint 拿走一张 P1，它会回到这一行：还是 P1，就是还打算这一期做。不打算做，就改成 P2 或 P3。

### Add cards 分组

- 组名写 Sprint 的名字：`P1 Sprint 3`、`P2 Sprint 4`（还没有下一个时写 Next Sprint）、`No priority`、`P3 Someday`。自己这一期的组排最前面，有 Add N。
- Someday 平时折起，只写几张；按一下打开。用 P3 筛选或在 Find a card 打字时，找到的都会露出来。
- 原来的 Add all 去掉，换成每组自己的 Add，免得把 Someday 一起放进来。
- 每张的 + 照旧：放进这个框的 Sprint，不管是哪一组。P3 的小事仍然可以放进来。

### 结束 Sprint

![结束 Sprint 时带上 P2](priority-as-time/end-sprint.png)

- 没做完的卡片照旧逐张选去处，优先级不变（[现在的窗口](priority-as-time/end-now.png)）。
- 下面多一段：P2 有几张，打勾的进新的 Sprint 并变成 P1，不打勾的不动。跟结束一起是一次撤销。
- 没有勾 Start Sprint 4、也没有下一个 Sprint：不显示这一段。已经在下一个 Sprint 里的 P2 也不列。

### 手机（竖屏）

![手机：只看](priority-as-time/phone.png)

- 清单上面同样一行，44 px，按一下展开名字，按名字去导图上看它。**没有 Add**：规划只在桌面（sprint-view 决定 9）。
- 在手机上可以标优先级（⋮ ▸ Priority），回到桌面那一行就在等你。
- 速记（quick capture）里打 `!1` 现在还不行，这次补上。想到就写下来，回桌面再放进 Sprint。

## 5. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 以前标的 P1 | 有些已经是 Done，有些是很久以前的 | Done 不数。其余第一次会全部列在那一行，什么都不会自己移动；不对的改成 P2 或 P3 |
| 上面和下面的 Node 都是 P1 | 数成两张，放进去只有一张卡片 | 只数最外层的。上面的 Node 已经在这个 Sprint，下面的也不数 |
| P1 但 When 是二月 | 一边说这个 Sprint，一边说二月 | 时间写得更准，听时间的：When 完全在这个 Sprint 之外的不数，在组里排最后，带着时间标签。和周那一层现在的规则一样（`sprintAnyDay`） |
| P3 但 When 是这个星期 | 同上 | Daywheel 照旧显示它；Sprint 框不提醒 |
| Note box 没有优先级 | P1 的事写成 note box 就不会被提醒 | 照旧，用右键 Add to Sprint。以后要再说 |
| 别的 Forma 文件 | 只有主图和它门后面的文件有 Sprint | 那一行也只看这些；别的文件里 P1 还是只表示重要 |
| Reference | 不是任务 | 不数，和现在一样 |
| 还没有 Sprint | 没有框，就没有那一行 | New Sprint 之后，框一出来就写着有几个 P1 |
| 改了优先级，框没有跟着变 | Sprint 框只在“读到的变了”才重画（`sprint/reads.ts`），现在不读没进来的 Node | 把那一行要写的字加进 `sprintReads`，在同一次走图里算，不多走一遍；测试：改 P1、改 When、改 Done、改名，框都要变 |
| 门后面的 P1 | Add 和结束时要写到别的文件 | 用现成的路（`pinOn`、`doorwrite.ts` 的 `endSprint`），Undo 在通知上，和现在一样 |
| 折进 note 里的卡片 | 没有 Node，不能加 | 不列，和现在一样 |
| 从 XMind 来的 priority-4 到 9 | Forma 不显示，但是留着 | 不动 |

## 6. 内部细节（线程自己定）

- **不加新字段。** 优先级还是 XMind 的 `priority-1` 到 `3`，图钉还是 `formaTask.sprint`。哪些 P1 没进来是算出来的。
- 计算放在 `sprint/cards.ts`：`waiting(sheet, sprint)` 给那一行的卡片，`grouped(cards)` 给分组。从 `cardsToAdd` 来，规则只写一份；Add N 用同一份 id，写的数和加的数不会不一样。
- 画在 `cards/addcards.ts`，分组由 Sprint 框传进去。Daywheel 的 Add cards 不分组，也没有变化。
- Someday 展开与否只记在这次打开期间，和筛选一样。
- UI 新词只有 Someday，进词表。

## 7. 用法问题

| # | 问题 | 决定 |
|---|---|---|
| 1 | 标 P1 之后，Sprint 要怎样：提醒 / 自动放进去 / P1 就等于这个 Sprint | **已定（2026-12-24）：提醒，他来加** |
| 2 | 结束 Sprint 时，P2 要不要带进新的 Sprint | **已定（2026-12-24）：在窗口里列出来，他打勾**；打勾的进新的 Sprint，P2 变 P1 |
| 3 | 要不要 P4 | **已定（2026-12-24）：不加，P3 就是 Someday** |

## 8. 步骤（2026-12-24 已说 go，按顺序）

| 步 | 做什么 | 模型 | 合并卡 |
|---|---|---|---|
| PP1 | Add cards 分组，Someday 折起，每组自己的 Add。最小的一步，单独也有用 | Sonnet 5.6 high | 不用 |
| PP2 | 框上的一行：桌面能 Add，手机只看；`sprintReads` 跟着变 | Sonnet 5.6 high | 不用 |
| PP3 | 结束 Sprint 时带上 P2 | Sonnet 5.6 high | 要：会写到门后面的文件 |
| PP4 | 速记里打 `!1` `!2` `!3`（桌面和手机） | Sonnet 5.6 medium | 不用 |

PP1 → PP2 → PP3 → PP4 按顺序。每一步先写测试；冒烟测试用真的鼠标和触摸，只测按下去之后卡片去了哪里，数数和分组用单元测试。
