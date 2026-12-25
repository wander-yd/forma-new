# 时间层级、放进 Forma space 的 Daywheel、Gantt

**状态（2026-12-23）：A1（时间的计算和存法）、A2（When 菜单、窗口、标签）、B1（Daywheel 框，只有天这一层）、B2（框里的年、季、月、周）、B3（拖卡片换时间、Add cards、“没做完”那一行）、B3w（Columns / Wheel 切换）、B4（手机清单，标签页也有五层）、B5（任务放进某个小时）、G1（一个分支变成 Gantt）和 G2（在 Gantt 上拖横条改时间）写好了；其余看第 11 节。** 已确认：时间一层套一层（年 › 季 › 月 › 周 › 天），任务可以放在任何一层，上层看得到下层的全部，一路点到那一天就是 Daywheel，周一开始，一周算在星期四所在的月。4 个用法问题都已决定（第 9 节）。Andrew 2026-12-23 已同意按第 11 节的顺序全部做完，不用每步再等 go；从重构第 9 步合并之后开始，改文件格式的步骤合并前仍然给合并卡。

> 仓库里的这份是正本。相关：[planner-views.md](planner-views.md)（12-14：一个 Node 一个日期段）、[year-view.md](year-view.md)（12-09：年视图）、[sprint-module.md](sprint-module.md)（Sprint 框）、[master-behind-doors.md](master-behind-doors.md)（门后面的文件算主图）。读的代码：`main` 6f7ac66。示意图在 [planner-levels/](planner-levels/)，源文件在 `planner-levels/source/`；图里的转盘是现在的代码（`planner/circle.ts`）画出来的。

![主图、Daywheel 框、When 菜单](planner-levels/desktop.png)

## 1. 一句话

**一个框，从年一路点到天。** Daywheel 变成 Forma space 里的一个框（像 Sprint 框）。框顶上有一行路径 `2027 › Q3 › August › W2 › Mon 9`：点前面的一段往上，点一列的名字往下，到最后一层就是现在的 Daywheel。任务还是导图上的 Node，框只是按时间看它们，不复制。

Gantt 是同一份时间的另一种看法：把一个分支画成横条。

## 2. 你以前写过和定过的，怎么接上

| 来源 | 写的是 | 这里怎么做 |
|---|---|---|
| Vibe Coding：planners | year, quater, month, week | 五层，都在一个框里（第 4 节） |
| Vibe Coding：Gantt Chart | 只有名字 | 第 7 节 |
| Vibe Coding：Daywheel › Calender | 只有名字 | 月那一层就是日历；和 Google Calendar 同步以后另外设计 |
| Vibe Coding：“P1 is should be working in the sprint, P2 … recent sprint, P3 and P4 is maybe/someday ?” | 想用优先级表示时间 | 时间层级直接回答它：这周 / 下周 / 这一季 / 没有时间。优先级继续只表示重要，不改 |
| Vibe Coding：“should I use Qn with sun emoji or Q1-Q8” | Daywheel 的 3 小时叫什么 | 现在更要紧：路径里的 `Q3`（第三季）和转盘上的 `Q3`（3 小时）会同时出现。已定：☀ Q1 这种写法不变（问题 4） |
| 12-14 决定：一个 Node 一个日期段，结束日 = 截止日 | 保留 | 再加一种写法“某一层里随便什么时候”（第 3 节） |
| 12-14 决定：周计划 = Sprint 框按天排，**不另外做一个框** | **和今天的五层有冲突**：周现在是框里的一层 | 已定：五层里的周代替它（问题 2） |
| 12-09 决定：年视图是转盘（Months / Days 切换），Year › Month › Day | 层数变成五层；转盘留着，和一列一列并存，框上一个切换（4.1） |

## 3. 时间怎么放在 Node 上

**一个 Node 只有一个时间，两种写法选一种：**

| 写法 | 例子 | 意思 |
|---|---|---|
| **某一层** | 2027、Q3、August、Aug W2 | 这段时间里随便哪天做 |
| **确切日期** | Mon 9 Aug、9 – 20 Aug | 就是这几天；结束日就是截止日 |

“Q3 里找时间做”和“整个 Q3 都在做”不是一回事，所以分成两种。画出来也不同：Gantt 上前者是斜纹条，后者是实心条。Linear 也是这样，目标日期可以是某一天，也可以是一个月、一季、半年或一年。

**给时间的地方：** 右键 Node 或卡片 → **When** ▸ Today、Tomorrow、This week、Next week、This month、This quarter、Pick…、No time；或者在框里拖到另一列；或者在 Gantt 上拖。有时间的 Node 后面多一个小标签（`Aug W2`）。

**规则（我定的，都能改）：**

1. **一周只属于一个月。** 每个月是 4 或 5 个整周，没有一天算两次或漏掉。所以月份的边会和日历差几天：2027 年的 August 是 2 – 29 Aug；8 月 1 日（星期日）在 July W5；8 月 30、31 日在 September W1；2027 这一年是 2027 年 1 月 4 日到 2028 年 1 月 2 日。框上总是写出日期范围，免得看错。
2. **一张卡片在一页上只出现一次**，放在装得下它的那一列；装不下任何一列的放第一列“Any time in …”。跨几列的日期段放在开始的那一列，后面的列只有一条淡的影子。
3. **没给时间的子任务跟着上面的卡片**，不单独出现。子任务有自己的时间，才有自己的卡片。
4. **子任务的时间跑出了上层的时间**（上层 Q3，子任务 10 月）：允许，标签变红提醒，不拦。
5. **时间过了还没做完：不自动搬。** 现在那一页顶上出现“1 not done from Q2 · Show”，点开逐张选去处或者全部搬过来。和 End Sprint 的规则一样（12-14：没有东西自己滚到下一期）。
6. **拖到另一列**：只有一层或一天的，变成那一列的时间；有开始和结束的，整段搬过去，长度不变，截止日不会悄悄消失。都是一步 Ctrl+Z。

## 4. 五层

![年、季、月、周](planner-levels/levels.png)

- 每一层：第一列是“这一层里随便什么时候”，右边是下一层的每一段。年有 4 季，季有 3 个月，月有 4 – 5 周，周有 7 天。
- 下层的事在上层都看得到，带着自己的小标签（`W2`、`Mon 9`）。太多时折成“+ 5 more”，点列名进去看。
- `‹ ›` 是同一层的前一个、后一个；**Today** 跳到今天；路径最后一段的 ▾ 列出同一层的其他段。
- 任务来自**主图和它门后面的文件**，和 Sprint 框一样。**Add cards** 列出还没有时间的 Node，按分支和优先级筛，拖进来或点 +。
- 卡片就是 Sprint 框的卡片：点一下选中，双击去导图，右键菜单一样，打勾就是 Done。

### 天 = Daywheel

![天这一层](planner-levels/day.png)

- 左边是现在的转盘，右边先是今天的任务，下面是现在的小时列表。上色、模板、Quarter、撤销都不变。
- 今天的任务 = 这一天的，加上日期段盖到今天的，加上“这周随便哪天”的（淡一点）。
- **把任务拖到一个小时**：那个小时写上任务的名字，并且连着那个 Node。在那个小时打勾时问一次“把 Ethics form 也标成 Done？”（12-14 已定：只拉取，不自动改）。

### 放在哪里

- 主图的空白处右键 → **Daywheel here**。能拖动、改大小；按 Delete 只删框，时间和每天的记录都在。
- 第一版只放在主图，和 Sprint 框一样。
- **原来的 Daywheel 标签页留着**，也有同一条路径。同一个画面，两个地方能打开；手机上主要用标签页。

### 4.1 两种画法，一个切换（Andrew 2026-12-23：两个都要）

- 框顶上 **Columns / Wheel**，像 Daywheel 的 12h / 24h。每个框自己记住选了哪一个，新的框先用 Columns。天那一层只有 Daywheel，不显示切换。
- 两种画法读同一份卡片和同一个时间，只是画得不一样；路径、点进去、“Any time in …”、没做完那一行都相同。
- **转盘的格数 = 下一层有几段**：年 12 个月（按季分四种颜色，点一格进那个月，点季名进那一季）、季 3 个月、月 4 或 5 周、周 7 天。不硬凑 12 格。
- 转盘右边是同样分组的清单；把清单上的卡片拖到一格上 = 换到那段时间。
- 手机上转盘在上、清单在下；窄屏上仍然可以只看清单。

## 5. 手机（竖屏）

![手机：季、When、天](planner-levels/phone.png)

- 每一层是一条清单：先是“Any time in …”，再是下一层的每一段，当前那一段打开，其他的折起。勾选框 44 px。点段名进去一层，点路径往上。
- 长按 Node → When 从底下拉出一张表。
- 手机上不拖卡片换列，用 When。大的安排在桌面做。

## 6. 和 Sprint 的关系（已定 2026-12-23）

Sprint 是“我答应这一期做完”，时间是“什么时候做”。两样都留。周那一层自动显示这一周的 Sprint 卡片，没给时间的放在“Any day in W2”，带图钉；拖到星期二，图钉不变。这样不用排两次。

## 7. Gantt

![一个分支变成 Gantt](planner-levels/gantt.png)

- **右键一个分支 → Turn into Gantt**，在原地画成横条，和 Turn into Kanban 一样，随时变回去（问题 3，已定）。
- 左边是这个分支的 Node，保持层级，可以折起；右边是时间。刻度 Weeks / Months / Quarters。
- **实心条**有确切日期：拖中间整条移动，拖两头改开始和结束。**斜纹条**只给了某一层：拖中间一次跳一段（Q3 → Q4），拖两头就变成确切日期。XMind 的 Gantt 也是拖中间改日期、拖一头改长短。
- 父 Node 没给时间：画一条细横杠，是下面全部加起来的跨度（12-14 已定），算出来的，不存。
- 没有时间的 Node 留在左边，右边是空的，直接拖出一条就有了日期。
- 第一版**不做**先后关系的箭头。XMind 有，但它会自动改后面任务的日期，要另外想清楚。
- 手机：只看，左右滑动；改时间用 When。

## 8. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| 两个地方同时开着同一天（标签页和框） | `DaywheelApp` 各有一份当天的内容；后存的会被当成“别的设备改过”，你要重做那一下（`store.save` 返回 `changed`） | 先做一份共用的当天内容，两个画面都听它。这是 B1 的第一件事 |
| 转盘在缩放过的导图里 | 点的位置：`local()` 用实际画出来的大小换算，缩放后也对。但是长按 400 ms、移动超过 10 px 的判断用屏幕距离，导图自己也要处理拖动和滚轮 | 框里的按下归框（`ownsPress`）；冒烟测试在 50 %、100 %、150 % 各点一次、拖一次 |
| Ctrl+Z 撤哪一个 | Daywheel 有自己的撤销（按天），导图有导图的 | 最后动过哪一个就撤哪一个；点导图空白处就回到导图。顶上的 ↶ 永远是 Daywheel 的 |
| 每分钟重画一次（红色指针） | 现在 `draw()` 每分钟重画整个转盘和清单，在框里会让导图也重画，正在打的字可能丢焦点 | 只移动指针；框的内容不变就不通知导图（`keyOf`） |
| 时间存成“开始 – 结束”两天 | 分不清“Q3 里随便什么时候”和“整个 Q3” | 第 10 节：两种写法分开存 |
| 旧的“一个日期段”决定 | 存法要能同时装下 | `formaDate` 这个名字和两个日期不变，只多一种写法；现在没有一个文件有这个字段，不用迁移 |
| 同一段日期算法写了四份（`sprint/model`、`sprint/end`、`board/model`、`planner/store`），有的用 UTC，有的用本地时间 | 午夜前后或夏令时差一天 | A1 合成一份，用年月日数字算，不碰时区；用 2020 – 2040 每一天做测试：每天正好属于一个周、月、季、年 |
| 12 月和 1 月 | 2027 年 1 月 1 日（星期五）在 2026 › December › W5 | 规则 1；框上写日期范围；上面那个测试也管它 |
| ☀ / ☾ 模式下一天从早上 6 点开始 | 凌晨 1 点，Daywheel 说还是昨天，任务清单说是今天 | 框里的“今天”都用 Daywheel 的（`planNow`） |
| 重复的事（每周三次健身） | 一个 Node 一个时间装不下“每周” | 第一版不做重复；放在 Q3 当提醒，每天的写在模板里。以后单独设计 |
| Node 的标签太多（状态、优先级、标签、时间） | 导图很挤 | 时间标签在 Display 面板里能关掉 |
| 卡片很多，年那一页很长 | 慢，也看不完 | 每列最多先画 20 张；和 Sprint 框共用“读到的没变就不重画” |
| 门后面的文件 | 改时间要写到别的文件 | 用 Sprint 框现成的写回（`doorwrite.ts`）；撤回用通知里的 Undo（12-19 已定） |
| 另一台设备还没更新 | 旧版本不认识时间和新的框 | 旧版本保留不认识的字段，框显示成一个普通的浮动 Node。**每天的记录文件不一样**：旧版本重新存那一天时会丢掉小时和 Node 的连接，名字还在（`parseDay` 只留它认识的）。发版说明里提醒两边都更新 |

## 9. 你决定的（2026-12-23，四个都答了）

| # | 问题 | 决定 |
|---|---|---|
| 1 | 年、季、月、周长什么样：**一列一列**（像看板），还是**转盘 + 清单**（像 Daywheel） | **已定（2026-12-23）：两个都要**，框上一个切换，见 4.1 |
| 2 | 周那一层要不要自动显示这周 Sprint 的卡片 | **已定（2026-12-23）：自己出现**，先放在 Any day。Sprint 框不再做“按天排”，代替 12-14 那一条 |
| 3 | Gantt 放在哪里：把一个分支原地变成 Gantt，还是单独一个框 | **已定（2026-12-23）：分支原地变成 Gantt**（Turn into Gantt），能变回来，和 Kanban 一样 |
| 4 | Daywheel 的 3 小时改叫什么，免得和第三季的 Q3 撞名 | **已定（2026-12-23）：不改名**，还是 ☀ Q1 – Q4、☾ Q1 – Q4（“感覺還是這個比較好”）。改成一年的季度写得不一样：路径和列名写 `Q3 Jul – Sep`，Node 的标签和菜单写 `Q3 2027`，从不带 ☀ / ☾；只有在框里已经打开那一季时，栏名才简写 Q3 |

图：问题 1 [一列一列](planner-levels/look-columns.png)、[转盘 + 清单](planner-levels/look-wheel.png)；问题 2 [自己出现](planner-levels/sprint-auto.png)、[不出现](planner-levels/sprint-apart.png)；问题 3 [原地](planner-levels/gantt-place.png)、[旁边一个框](planner-levels/gantt-apart.png)。

## 10. 存法（内部细节，线程自己定）

- `formaDate` 在 topic 上，两种写法：`{ start: "2027-08-09", end?: "2027-08-20" }`（12-14 的，不变），或者 `{ in: "2027" | "2027-Q3" | "2027-08" | "2027-W32" }`。周用 ISO 的周号，不会因为月份规则改了而变；界面写成 `Aug W2`。两种都有时 `start` 优先；读不懂就当没有时间。
- 一段时间装在哪一层、父 Node 的跨度、有没有过期：都是算出来的，不存。
- 新模块 `src/when.ts`（只计算）：段的开始和结束、上一层、下一层的列表、前后一段、一个日期属于哪一段、标签文字。**（A1 已做，见下。）**
- 框：主图根上的一个浮动 topic，`formaDaywheel: { width?, height?, look? }`（`look: "wheel"` = 转盘 + 清单；不写 = Columns）。正在看哪一层、哪一段**不存进文件**，只记在这台设备上：翻页不该算改文件，也不该让两台设备冲突。打开时总是今天。
- Gantt：`formaGantt: { open, scale? }`，和 `formaKanban` 一样在那个分支的 Node 上。
- 小时连着 Node：`planner/日期.json` 的小时多一个可选的 `node: { file, id }`。
- 两个新的框都是 `SpaceObject`：Daywheel 是 `floating`，Gantt 是 `in-place`；拖进来的 Node 用现有的 `dropAt` / `dropIn`。`space/` 不能引用 `planner/`（边界测试），所以框在 `mapview/daywheelbox.ts`，`DaywheelApp` 由外面传进来。

### A1 做了什么，后面的步骤怎么用

- **数日子只有一处：`src/core/days.ts`**（`dayOf`、`isDay`、`addDays`、`daysBetween`、`weekday`、`mondayOf`）。日子是文字，不碰时区；只有 `dayOf` 看时钟。Sprint、看板、Daywheel 原来的四份都改成用它，结果逐日比对过，一样。`boundaries.test.ts` 不让别的文件再用 `Date` 数日子。
- **`src/when.ts`**：一段时间用它的文字称呼（`"2027-Q3"`、`"2027-W32"`、`"2027-08-09"`），和文件里写的一样。

| 要什么 | 用什么 | 哪一步 |
|---|---|---|
| 读、写 Node 的时间 | `whenOf(t)`、`setWhen(t, when)`（`null` = No time；没有变就返回 false，不写） | A2 起 |
| Today、This week、This quarter… | `periodAt(层, 今天)`；下一段是 `nextTo(段, 1)` | A2 |
| 标签和菜单的字、路径的字 | `whenLabel(when, 今天)`（`Aug W2`、`Q3 2027`、`9 – 20 Aug`）、`periodLabel(段)`（`W2`、`Mon 9`） | A2、B2 |
| 一页有哪几列，一张卡片在哪一列 | `childrenOf(段)`、`columnOf(when, 段)`（段自己 = “Any time in …”） | B2 |
| 往上一层，一段的日期范围 | `parentOf(段)`、`spanOf(段)` | B2 |
| 过了没有（第 5 条） | `isOver(when, 今天)` | B3 |
| 父 Node 的跨度 | `branchDays(t)` | G1 |

- **比这一页还大的时间**（打开 8 月，一个“2027 里随便什么时候”的任务）：`columnOf` 返回 `null`，也就是不在这一页。天那一层要显示“这周随便哪天”的（第 4 节），B2 用 `daysOf` 看有没有盖到，自己决定放在哪里。
- **拖到另一列（第 6 条）和跑出上层时间（第 4 条）没有写**，留给用到它们的 B3、A2：各是一行，`addDays` / `holds`。
- **折进 note box 或 `.md` 的 Node**：时间跟着它的记录存在 `.forma` 里（`formaKeep` 的 `more.formaDate`），`.md` 里没有时间。Sprint 框给折起来的卡片做的替身 Node 只带 `formaTask`；B2 要显示它们的时间，得从 `line.more` 读。
- **A2 要决定谁没有时间**：中心 Node 不要给（和状态、Sprint 一样），因为 Bring back into this map 会丢掉那个文件中心 Node 的字段；Sprint 框、图片和文件也不要。
- 今天是哪一天：画 Node 标签用 `dayOf()`；Daywheel 框里用它自己的 `planNow`（☀ / ☾ 时一天从 6 点开始，第 8 节）。

### A2 做了什么，后面的步骤怎么用

- 谁能有时间：`whenmarks.ts` 的 `takesWhen`（和状态一样，再去掉图片 Node）。一次写几个 Node 用 `cardedits.ts` 的 `whenOn`。
- 标签：`timeMarks(root, 今天)` 一次走完整张图，给每个有时间的 Node 一个字和“红不红”。导图上在 `layout.ts` 的 `withTimes`（给标签留位置）和 `space/whenmark.ts`（画在哪里）；卡片上在 `cards/badges.ts` 的 `timeBadge`。
- 选时间的窗口：`ui/whenpicker.ts`（只画，选了什么交给调用的人），桌面放在对话框里，手机放在 `mapview/whensheet.ts`；`screen/filing.ts` 的 `whenBox` 打开它。B2、B3 要让人选时间时用同一个。

### B1 做了什么，后面的步骤怎么用

- **每天的内容只有一份：`planner/shareddays.ts`**（`SharedDays`，整个 App 一个）。标签页和每个框都从它读、往它写；一处改了，其余的马上跟着变。撤销按“天”算，也是共用的：一步如果盖着后来的改动，就不能撤，不会盖掉别处写的字。存文件前先看盘上的有没有被改过（和以前一样）。B5 往小时里写 `node` 时走同一个 `edit`。
- **框的规则：`planner/box.ts`**（只计算：大小、`look`、放一个新的）；**框本身：`mapview/daywheelbox.ts`**（`SpaceObject`，`floating`）。里面的 Daywheel 就是 `planner/app.ts` 那一个，由 `ScreenShell.daywheel` 传进来（`obsidian/daywheel.ts` 的 `Daywheels` 做出标签页和框）；没有传的 App（网页版）里，框就是一个普通的 Node。
- **B2：** 层级页面画在框的 `fdw-view` 里，天这一层留着现在的 `DaywheelApp`。`DaywheelScreen` 上加“给我看哪一天”。看哪一层记在这台设备上，不存进文件。**B3w：** 切换按钮写 `look`（字段和读法已经有了）。**B3：** 框还没有 `dropAt` / `dropIn`，Node 放在上面现在只是放在上面。**Add view V5**（一个分支旁边的 Daywheel）：用同一个 `make`，不要再写一份。
- **键盘归谁：** 最后按过、或者正在打字的地方在框里，键盘就是框的（Ctrl+Z 撤销当天，不动导图）；按框外面或 Esc 就还给导图。`SpaceObject.hasKeys`、`typedAt`（手机键盘不要盖住正在打的那一行）、`placed`（框的元素换了位置之后，把清单滚到原处）是新加的，别的框也能用。
- **手机：** 没有选画笔时，手指按在转盘上是移动导图（不然整个屏幕都是转盘，就移不动了），点一下照样选那个小时；清单自己滚动。iPhone / iPad 上框只显示成一个叫 Daywheel 的 Node（Safari 的内核会把框里的东西画错地方），用标签页。

**和设计不同的地方（选了保守的）：** 见 [decisions.md](../decisions.md) 2026-12-24 “Daywheel box”。

### B2 做了什么，后面的步骤怎么用

- **每一层有哪些列、哪些卡片：`planner/levels.ts`**（只计算）：`levelPage(sheet, 段, 今天)` 给一页的列和卡片（名字、标签、图钉、浅色的影子），`dayTasks(sheet, 天, 今天)` 给那一天的任务和“这周随便哪天”的。卡片从 `sprint/cards.ts` 的 `cardsOf` 来，和 Sprint 框的卡片是同一种。Add view V5 只要先把 `cardsOf` 的结果限在一个分支里。
- **画：`planner/levelscreen.ts`**（`LevelScreen`）：三块，`head`（路径、‹ Today ›，放进 Daywheel 自己的顶栏）、`page`（一页的列）、`tasks`（天那一层，小时清单上面）。它不认识导图，要什么都问 `LevelHooks`；B4 的标签页可以用同一个。一张卡片：`cards/timecard.ts`。
- **`DaywheelApp` 多了三样**：`levels`（上面三块放在哪里；没有的话就是原来的日期和箭头）、`go(哪一天)`、`today()`。框一直带着它的 Daywheel，看别的层时只是藏起来。
- **读和写都走 Sprint 框的路**：`SprintBoxes.readNow()`（主图加上门后面的文件，没有 Sprint 框也读）、`setStatus`；菜单的命令照旧（选中的卡片在门后面，`runBehind` 写到它自己的文件）。
- **看哪一层**记在这台设备上（`planner/levelkeep.ts`，每个框一条，最多 30 个）；看哪一段不记，打开时总是今天那一段。跨到下一段时，正显示今天的那一页自己跟过去。
- **键盘归导图**：层级页面和任务卡片上的按下，选中的是导图上的 Node，Ctrl+Z 是导图的。只有转盘、小时清单和画笔的键盘是那一天的。卡片上的 Enter 和 Tab 不做事（不然会在很远的地方多出一个 Node）。
- **一个 Node 同时是看板上的卡片**：在哪里选的就归哪里（`SpaceObject.picks`）：选中的还是它自己，不会换成看板，按键也先问那一边。去到导图上的那个 Node（双击、Open in map）之后，就归导图。
- **折进笔记里的任务**：只有那一行还在笔记里才有卡片，名字是现在的字（`note/linemarks.ts` 的 `keptTitles`）。
- **什么时候重画**：导图每画一次就问一次，文件的版本、页、今天都没变就不算；算出来的卡片一样就不动页面，滚动的位置留着。
- **B3 要接的地方**：卡片的按下在 `LevelHooks.press`（现在只选中），列有 `data-col`（段的文字），“没做完”那一行和 Add cards 还没有（B3 做了）。

**和设计不同的地方（选了保守的）：** 见 [decisions.md](../decisions.md) 2026-12-24 “Daywheel box, step B2”。

### B3 做了什么，后面的步骤怎么用

- **换到哪个时间：`planner/moves.ts`**（只计算）：`movedTo(when, 段, 随便哪天)` 给一个 Node 放到一列之后的时间；`broughtTo(when, 段, 今天)` 给没做完的搬过来之后的时间；`movesTo(...)` 给一次拖的全部（有一个不能去，就都不去）。单天和整段的，变成那一列的时间；有起止的，整段一起移，长度和星期几不变。
- **没做完、没时间的有哪些：`planner/levels.ts`** 的 `leftOver`（只在有今天的那一页）和 `untimedCards`（Add cards 那一栏）。
- **一次写几个时间**：`cardedits.ts` 的 `timesOn`，经过 `ViewHost.setTimes`（一次撤销）和 `SprintBoxes.setTimes`（门后面的卡片写到它自己的文件）。When 菜单走同一条路。
- **拖：`mapview/daywheelbox.ts`** 用看板的 `BoardDrag`。放在哪里问 `LevelScreen.dropAt(ids, 元素)`，它给出要写的时间并把那一列标亮。导图上的 Node（`dropIn`）和看板的卡片（`timeCard`）放进来，也走 `dropAt`。**B3w 的转盘**：每一格加上 `data-col`（段的文字）就能放。**B5 的小时**：`dropAt` 在天那一层现在给整个天，小时要在它之前先问。
- **`BoardDrag` 的 `scroller`**：拖到这一块的左右边缘时，它自己横着滚。代替没有人用的 `edgeScroll`。
- **Add cards 那一栏是和 Sprint 框共用的**（`cards/addcards.ts`）：列哪些、怎么画、有没有 Add all 和查找，由用它的框决定。
- **B4 手机**：不拖，用 When。没做完那一行和它的按钮（`drawLeft`）可以直接用。

**和设计不同的地方（选了保守的）：** 见 [decisions.md](../decisions.md) 2026-12-24 “Daywheel box, step B3”。

### B3w 做了什么，后面的步骤怎么用

- **转盘：`planner/levelwheel.ts`**（只计算，给出一段 SVG）。`wheelCells(列, 今天)` 是转盘的格子：年是 12 个月，其余和那一页的列一样。每一格、年的四个季、正中间都有 `data-col`，所以拖放走 B3 的 `dropAt`，不用另写；有 `data-go` 的点一下就进去。
- **`LevelScreen` 问 `look()`，切换时叫 `setLook()`**：框把它写进 `formaDaywheel.look`（B1 定好的字段，Columns 不写），一次撤销。两种样子用同一批卡片、同一段画列的代码；转盘旁边的清单就是那些列竖着排，空的不画。V5 和 B4 只要回答 `look()`。
- **年的一格是一个月，清单的一组是一季**：卡片已经在那个月里（9 Aug 放到 Aug），日子不变；这由 `moves.ts` 的 `partOf` 判断。
- **窄的框**：转盘在上、清单在下（B4 手机可以直接用）。

**和设计不同的地方（选了保守的）：** 见 [decisions.md](../decisions.md) 2026-12-24 “Daywheel box, step B3w”。

### B4 做了什么，后面的步骤怎么用

- **手机（框和标签页同一个画面）：** 每一层是一条清单（`LevelHooks.list`）：“Any time in …” 在前，当前那一段打开，其他折起，段右边的数字点一下开合。勾选框和按钮 44 px。长按卡片 → When 从底下拉出来。不拖卡片，没有 + Add cards。
- **标签页也有五层：`daywheeltab.ts`**（`DaywheelTabLevels`）：和框用同一个 `LevelScreen`，读主图和门后面的文件（`joinDoors`），打勾和 When 写回任务所在的文件，提示上有 Undo。看哪一层、哪种样子记在这台设备上。标签页的根元素带 `.pl-tab`，它的样式不要碰到框。
- **B5：** 天那一层的任务清单在标签页里是 `.fpl-tasks`，小时是 `.pl-list`；标签页上拖任务到小时要自己接（现在标签页不拖卡片）。

**和设计不同的地方（选了保守的）：** 见 [decisions.md](../decisions.md) 2026-12-24 “Daywheel box, step B4”。

### G1 做了什么，后面的步骤怎么用

- **看哪个分支、画在哪里，从第一天就分开**：`src/gantt/open.ts` 的 `openGantts` 给出“画在哪个 Node 的位置（frame）→ 看哪个 Node（source）”。原地的 Gantt 两个是同一个 Node。Add view V4 只要在这里多给几对，再说框有多大。
- 计算和画分开，都不认识导图：`gantt/rows.ts`（一行一个 Node、横条是哪几天）、`gantt/axis.ts`（日子和位置互换、列、‹ › 和 Today 去哪里）、`gantt/draw.ts`（画成 SVG）。框本身是 `mapview/gantts.ts`（`SpaceObject`，`in-place`）。
- 文件里只有 `formaGantt: { open, scale? }`（`src/ganttkey.ts`；不认识的字段留着）。Months 是默认，不写。**正在看哪几天、折了哪几行不存**，只记在这个标签页里。
- 一行的高度是固定的，所以整个框多大是算出来的，不用量，也不用像看板那样记住大小。整个框只用 SVG：里面放 HTML 的话，iPhone 会画错位置（WebKit 23113）。
- 手指左右滑：`SpaceObject.swipeAt` 说“这里左右滑归我”，`space/gestures.ts` 先看是横是竖，竖的还是移动导图。
- **G2 从这里接着做**：横条是 `[data-bar]`，那一行的时间区是 `[data-line]`，空行也有；`axis.ts` 的 `dayAt` 把位置变成哪一天；写时间用 `cardedits.ts` 的 `whenOn`。现在在横条上按住拖动是左右移动时间，G2 要让横条先接。把 Node 拖进 Gantt 现在不收（`dropAt`）。

### G2 做了什么，后面的步骤怎么用

- **拖一下变成什么时间：`gantt/bardrag.ts`**（只计算，`dragged(原来的时间, 抓住哪里, 从哪天, 到哪天)`）。实心条按整天走，长度不变；斜纹条去鼠标所在的那一段（同一层）；拖一头变成确切日期，最短一天；空行得到鼠标经过的那几天。没有新的字段，写的还是 `formaDate`。
- **鼠标跟着走：`gantt/hold.ts`**（`BarDrag`）：到了时间区的边上，时间自己往那边走，用的是导图拖动的 `edgeScroll`。B3 拖卡片是“放进哪一列”，不是同一种拖法，所以只共用 `edgeScroll`、`MOUSE_SLOP` 和 `setWhenOf`。
- **放手之前什么都不写**：`ganttRows` 和 `timeMarks` 可以带一个“正在拖的那个 Node 现在算几号”（`Moved`），所以上面的跨度、红色的标签都跟着变。放手时一步 Ctrl+Z；Esc 放回去；拖的时候那个 Node 的时间被别处改了，就不写。
- `GanttRow.drags` 说这一行能不能拖（门后面的、中心 Node、图片、手机都不能）。V4 的 Gantt 直接能用。

**和设计不同的地方（选了保守的）：** 见 [decisions.md](../decisions.md) 2026-12-24 “Gantt bars are dragged”。

### B5 做了什么

- **存法：** `planner/日期.json` 里的小时多一个可选的 `node: { file, id }`（`planner/model.ts` 的 `HourLink`）。`file` 是放进去时任务所在的 Forma 文件，`id` 是 Node 的 id；小时里的名字是放进去时抄的。读的时候少了哪一项就不要这个 `node`。小时的字清空了，连接一起去掉；刷颜色、换位置，连接跟着走。
- **放进去：** `planner/hourput.ts` 的 `putInHour`，框和标签页共用。小时得到任务的名字和 `node`，任务得到这一天（和放在“天”上一样，`planner/moves.ts` 的 `hourPut`；它本来的日期已经盖住这一天就不动）。一次 ↶（或 Ctrl+Z）两样一起退；任务的时间在这之后被改过就不盖掉它。
- **电脑：** 框里和标签页里，把当天清单的卡片、导图上的 Node 或看板卡片拖到清单的一行或转盘的一块上。只拖一个时才算小时；几个一起拖，照旧只给这一天。从当天清单拖卡片时，手指或鼠标在小时清单上下边停一下，清单才会自己滚（路过不滚）；从导图拖 Node 或拖看板卡片时不滚，可以放在转盘上。
- **手机：** 长按当天的卡片，When 窗口上面多一排小时（`hourput.ts` 的 `drawHourChoices`，经 `ui/whenpicker.ts` 的 `WhenExtra` 交给 `mapview/whensheet.ts`）。那个窗口现在不理“打开它的那一下松手”，以免手指下面的按钮被按到。
- **打勾：** 有 `node` 的小时打勾后问一次“把“X”也标成 Done？”（`planner/app.ts`，`Mark Done` / `Not now`）。整个 Quarter 打勾时一次问里面所有任务。任务已经 Done、不能有状态、或这个 Daywheel 读不到那个文件时不问。
- **去任务：** 这样的小时有一个 ↗。
- **卡片：** 当天清单的卡片上写它今天占的小时（“09 – 11”）。

## 11. 分步计划（已同意，按顺序做）

| 步 | 做什么 | 你看得到 | 模型 | 合并 |
|---|---|---|---|---|
| **A1** ✓ | 时间的计算和存法（`when.ts`），四份日期算法合成一份 | 看不到 | Opus 5.6 high | 合并卡（新字段） |
| **A2** ✓ | When 菜单、手机的 When 表、Node 和卡片上的时间标签 | 能给时间 | Sonnet 5.6 high | 合并卡 |
| **B1** ✓ | Daywheel 框（只有天这一层），和标签页共用当天的内容 | Daywheel 在 space 里 | Opus 5.6 high | 合并卡（新字段） |
| **B2** ✓ | 年、季、月、周四层，路径，只看 | 从年点到天 | Opus 5.6 high | 自己合并 |
| **B3** ✓ | 拖卡片换时间，Add cards，“没做完”那一行 | 能安排 | Opus 5.6 high | 自己合并 |
| **B3w** ✓ | 转盘 + 清单，顶上 Columns / Wheel 切换，清单上的卡片拖到某一格 = 换时间 | 两种画法都有 | Opus 5.6 high | 自己合并（记住选择的字段跟 B1 一起定） |
| **B4** ✓ | 手机的清单，标签页里也有五层 | 手机能看 | Sonnet 5.6 high | 合并卡（标签页会写主图文件） |
| **B5** ✓ | 任务拖到小时，打勾时问一次 | 任务进 Daywheel | Sonnet 5.6 high | 合并卡（每天的文件） |
| **G1** ✓ | Turn into Gantt，只看，手机也能看 | 看到横条 | Opus 5.6 high | 合并卡（新字段） |
| **G2** ✓ | 拖横条改时间，空行拖出一条 | 能改 | Opus 5.6 high | 自己合并 |

**顺序：** A1 → A2，同时 B1（两条互不挡）→ B2 → B3 → B3w → B4 → B5；G1、G2 只要 A2 做完就能开始。想先看到 Daywheel 在 space 里，就先做 B1。

**Add view**（[add-view.md](add-view.md)，2026-12-23）：同一个分支旁边多一个 Kanban、Gantt 或 Daywheel 框。十步的内容和顺序不变；它的 V1（“是不是一个框”只问一个地方）在 B1 前面做，G1 从一开始就把“看哪个分支”和“画在哪里”分开写。V1 – V5 也已经同意。

**以后（各自先设计）：** **跨所有 Forma space 的任务总表**，像 Todoist，按今天 / 这周 / 这一季分组，读同一个时间，所有文件的索引（`FormaIndex`）已经有；重复的事；Gantt 的先后箭头。月历和 Google Calendar 的设计：[google-calendar.md](google-calendar.md)（2026-12-24）。

## 12. 别的 App 怎么做（REA，2026-12-23，只写读到的）

| App | 读到的 | 我们拿什么 |
|---|---|---|
| **Linear** | 项目的开始和目标日期可以是某一天，也可以是 “month, quarter, half-year, or year”，“when they more accurately reflect product timelines”（[2024-01 更新](https://linear-web.pages.dev/changelog/2024-01-17-project-timeframes)）。模糊的日期在时间线上怎么画：说明里没写 | 一个时间，两种精度 |
| **NotePlan** | 有周、月、季、年的笔记；放进周笔记的任务自动出现在那周每一天的上方，拖到某天就是搬过去；没做完要自己拖回来（[周计划](https://help.noteplan.co/article/160-weekly-planning)）。用户 2023 年起要求在天里也看到月、季、年的，说 “I'm loosing track of them”，还是 Pending（[请求](https://feedback.noteplan.co/board/p/show-monthly-quarterly-and-yearly-notes-above-the-day-view)） | “这周随便哪天”的也显示在今天；层和层之间要看得见，不然上层的计划会被忘掉 |
| **Klaar**（Obsidian 插件） | 任务可以排到天、周、月、年；每一页列出自己的、外面一层的和里面的；过期的变红，另外有一个复查窗口（[论坛](https://forum.obsidian.md/t/klaar-a-plugin-for-scheduling-tasks-into-day-week-month-and-year-notes-plus-kanban-and-table-bases/119794.md)）。没有季 | 过期的单独一行，不自动搬 |
| **Sunsama** | 只有周目标；“Monthly objectives and planning” 约 1,700 票，留言里有人要 “week, month, quarter and year”（[需求](https://roadmap.sunsama.com/improvements/p/monthly-objectives-and-planning)） | 多层是真的有人要 |
| **Todoist、Things 3** | 开始日和截止日分开（[Todoist](https://www.todoist.com/help/todoist/features/introduction-to-deadlines-in-todoist-uMqbSLM6U)、[Things](https://culturedcode.com/things/support/articles/2803579/)）；Things 另有 Someday | 你 12-14 选了不分开，保持。没有时间 = someday |
| **XMind** | Gantt 在导图下半边，刻度 Hours / Days / Weeks / Months；拖任务改日期，拖一头改长短；进入某个 topic 时只显示它下面的（[说明](https://xmind-help.github.io/en/gantt.html)）；Shift 选几个任务连先后，后面的日期自动算（[新说明](https://xmind.com/user-guide/gantt-chart)）。父 topic 和没有日期的怎么画：没写 | 拖法一样；不占半个屏幕，在原地画 |

## Deviations（小的不清楚，我选了保守的）

- 一周算在星期四的月，你说的是月；我让季和年也跟着整周走，不然同一周会被两季切开。
- 菜单叫 **When**（一个新词）。没用 Date，因为“Q3”不是日期。
- A1：数日子的部分放在 `src/core/days.ts`，不在 `when.ts` 里，这样 Daywheel 不用为了数日子带进导图的代码。
- A1：`formaDate` 里写错的（结束早于开始、没有这一天、没有第 53 周）读成“就那一天”或者“没有时间”，文件里原样留着；新版本多写的字段换时间时保留。
- 框就叫 **Daywheel**，不加 Planner 这个新词，虽然它也有年和季。
