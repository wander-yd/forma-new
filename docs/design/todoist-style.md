# 像 Todoist 那样打字，像 Todoist 那样看任务

**状态（2026-12-25）：设计已定，TD1 做好了（`src/whenwords.ts`、`src/note/pm/whenmark.ts`），TD2 做好了（`src/planner/typedhour.ts`：打的几点放进 Daywheel），TD3 做好了（`src/whentake.ts`：Node 标题和卡片里按 Tab 拿时间），TD4 做好了（`src/tasks/`、`src/taskstab.ts`：Tasks 标签页的 Today），TD5 做好了（`src/tasks/upcoming.ts`、`drag.ts`：Upcoming），TD6 做好了（`src/tasks/filtered.ts`、`filters.ts`：No time、时间筛选条、存下来的 Filters）。第 9 节的两个用法问题 Andrew 都选好了；他 2026-12-24 同意了 TD1 到 TD6 全部，按顺序做，不用每步 go；合并卡照第 10 节。**

> 仓库里的这份是正本。相关：[typing-tags-priority.md](typing-tags-priority.md)（打 `#` 和 `!1`）、[planner-levels.md](planner-levels.md)（When、五层时间、任务放进小时）、[priority-as-time.md](priority-as-time.md)（PP4：速记里打 `!1`）、[search.md](search.md)（筛选条）、`google-calendar.md`（另一条线在写，约会怎样显示由它决定）。读的代码：`main` 9c8c989。图在 [todoist-style/](todoist-style/)：速记那两张是真的窗口加上这次要做的；Tasks 的图是示意图。

起因：Andrew 待办里的“Todoist”。他选了“学它的打字方法”，再加一句“還有它看東西的方式”。不和 Todoist 同步。

## 1. 一句话

**打字时写“明天下午 3 点”，时间自己填好；另外有一张清单，从今天往下看到所有 Forma 文件里的任务。**

![速记：认出来的字有底色，上面多一个时间标签](todoist-style/capture.png)

## 2. 现在已经能做到多少

| 想做的 | 现在 |
|---|---|
| 打 `#工作` 加 tag | 能：Node、note box、卡片、搜索、速记 |
| 打 `!1` 设 priority | 能：Node 和卡片。速记还不行，已经排好（PP4） |
| 打 `@` 选分支 | 能：速记 |
| 给任务一个时间 | 能，但要右键 → **When**，不能打字 |
| 今天要做什么 | 能：Daywheel 的“天”。只有主图和它门后面的文件 |
| 按 tag、priority、status 找 | 能：搜索框和 Display。**不能存下来，也不能按时间筛** |
| 打“明天下午 3 点”就填好 | **不能** |
| 一张从今天往下滚的清单，包括别的 Forma 文件 | **不能** |
| 重复的任务（每周五） | **不能**，Forma 没有这个东西（只有 Daywheel 的模板按星期套用） |
| 到时间响铃提醒 | **不能**，这次也不做 |

## 3. 打字

### 在速记里：自动认

- 认出来的字**马上有底色**，上面多一个标签 `Fri 25 Dec, 15:00 ×`。按 Save 时，这几个字离开标题，Node 有了时间。
- **认错了，点一下有底色的字**（或标签上的 ×），它就变回普通的字，这一次不再认它。Todoist 也是这样。
- 只看第一行，也就是标题。下面的行是笔记，不认。
- 改了字，时间跟着改。最后 Save 时标签上写什么，存的就是什么。

![手机上一样](todoist-style/capture-phone.png)

### 在 Node 标题和卡片里：按 Tab 才算

![Node 标题里打 fri，下面出现一行，按 Tab](todoist-style/node-title.png)

- 刚打完一个日子，下面出现一行 `Fri 25 Dec`。**Tab 或点一下**才拿；继续打字或按 Enter，它就只是字。
- 和 `!1` 用同一张小清单，只差一点：Enter 不拿时间。Enter 在这里是“写好了”，不能让一个普通的标题多出时间。手机上点那一行。
- Note box 里不认：它是一篇笔记，不能有时间（和现在一样）。

### 认哪些字

| | 中文（简体、繁体都认） | 英文 |
|---|---|---|
| 一天 | 今天、明天、后天、大后天、3 天后 | today、tomorrow、tmr、in 3 days |
| 星期几 | 周五、星期五、礼拜五（下一个到来的）、下周五、下下周五 | Friday、fri、next Friday |
| 日子 | 12 月 31 日、31 号、月底、2026-12-31 | Dec 31、31 Dec |
| 一段时间 | 这周、下周、这个月、下个月 | this week、next week、next month |
| 几点（要和日子在一起，或者自己说得清楚） | 下午 3 点、晚上 8 点半、明天 3 点 | 3pm、15:30、at 9am |

- **“下周”是整个星期，不是下星期一。** Forma 的时间可以只到一个星期或一个月，Todoist 不行，所以它把 next week 当成星期一。
- “明天 3 点”没说上午下午：1 到 6 点当下午，7 到 12 点照写的。标签上写着 15:00，看得到。
- 只有几点、没有日子（“下午 3 点”）：今天；已经过了就是明天。“今晚”“明晚”当 20:00。
- 日子已经过了（“12 月 1 日”）：明年的。写明年份又过了的（“2024-05-01”），多半是在记事，不认。
- 一行里有两个日子：用后面那个。
- `!1`、`#`、`@` 照旧，可以混着打，次序随便。

### 几点放在哪里（第 9 节问题 2，已定）

**放进 Daywheel 那一天的 15:00**，Node 上只写 Fri 25 Dec。和现在把任务拖进小时是同一件事：小时里有任务的名字和 ↗，打勾时问一次要不要一起 Done。

- 3 点半放在 15:00 那一格。Daywheel 一格是一个小时；速记的标签写 15:30，存好后的通知写“15:00 – 16:00”，免得以为会准时提醒。
- 那个小时已经有字：**不盖掉**。Node 只有日子，通知写“15:00 has Gym”，旁边一个按钮 Put here。
- 通知上的 Undo 把 Node 和小时一起拿掉；其中一个后来改过，就都不动并说明。

## 4. 看任务：Tasks 标签页（第 9 节问题 1，已定）

![Tasks：Today](todoist-style/tasks-tab.png)

- 左边：**Today、Upcoming、No time**，下面是自己存的 **Filters**。右边是清单。打开的方法和 Daywheel 一样：左边栏的图标和一个命令。
- 所有 Forma 文件里的任务都在，不只主图。**它只是看，不是另一份**：打勾、改时间都写回任务所在的 Node。
- 一行：勾选框、标题、在哪里（`Thesis › Methods`）、tag、priority、时间。点标题去那个 Node；右键（手机长按）是 When、Priority、Status、Tags…。
- **Add task** 打开速记。在 Upcoming 的星期六下面按，时间先填好星期六。

### Today

1. **Overdue**：时间过了还没做完的，旁边 **Move to today**。不会自己搬（planner-levels 第 3 节第 5 条）。
2. **Today**：有小时的按小时排在前面，其余按 priority。
3. **Any day this week**：只说了这个星期、没说哪天的，和这个 Sprint 里还没有日子的。和 Daywheel 的“天”同一套规则，两边不会说得不一样。

### Upcoming

![Upcoming：一天一段往下滚](todoist-style/upcoming.png)

- 一天一段，往下滚。上面一条星期，点哪天跳到哪天。
- 每个星期的最前面是“Any day in …”；每个月、每一季也有一段，不然只说了“二月”的任务会看不到。今天的那个星期只从今天开始画。
- 空的日子也画出来，两个星期以后的空日子就省掉。
- 电脑上可以把一行拖到另一天。手机上不拖，用 When。
- Google 的约会以后放在每一天任务的上面，只能看；由日历那份设计决定。

### Filters

![一个存下来的筛选](todoist-style/filter.png)

- 就是搜索框现在的筛选条（`#waiting`、`!1`、WIP、前面加 `-` 是“不要”），多一种**时间**：Overdue、Today、This week、No time。搜索框也一起有。
- 选好之后按 **Save as filter**，写个名字，就在左边。改名、删除、换次序在右键菜单里。删的只是这个筛选，不是任务。
- **不做 Todoist 那种要背的写法**（`p1 & overdue | #work`）。2026-12-15 已经决定用筛选条（[search-filters-research.md](search-filters-research.md)），这里不改。
- 一开始就有一个：P1 not done。

### 手机（竖屏）

![手机：Today 和 Upcoming](todoist-style/phone.png)

- 左边那一栏变成最上面一排按钮，横着滑。一行至少 52 px，勾选框的触摸范围 44 px。右下角 + 是速记。

### 和 Daywheel、Sprint 框怎么分

| | 回答什么 |
|---|---|
| **Tasks** | 所有文件里，接下来有哪些事？ |
| **Daywheel** | 今天哪个小时做什么？今年、这个月怎么分？ |
| **Sprint 框** | 这一期我答应做完什么？ |

## 5. 盲点检查：看起来像时间，其实不是

规则先在一个用完就丢的小程序里试过，46 句（今天当作 2026-12-24）。同样的中文句子也给现成的 chrono-node 试过。

| 打的字 | 会怎样 | 为什么 |
|---|---|---|
| 买两**点**心、**一点**都不难、**三点**水旁 | 不认 | “几点”旁边没有日子也没有上午下午，不算。chrono 三句都认错 |
| **三月**的狮子、**今天**的报纸、**Friday**'s notes | 不认 | 后面跟着“的”或 's 的，是在形容东西 |
| **march** in the parade、call **May** | 不认 | 英文的月份要有数字才算 |
| watch **Friday** Night Lights | 不认 | 英文的日子要在标题的头或尾 |
| **Sat** exam practice、about the **sun** | 不认 | 三个字母的短写只在最后才算，前面不能是 the、a、my |
| fix **3/4** inch pipe、version **1.2** | 不认 | 3/4 也分不出是 3 月 4 日还是 4 月 3 日 |
| **Q3** 报告 | 不认 | Q3 也是 Daywheel 的 3 小时。要一季，用 When |
| 把周五的会改**到下周一** | 不认 | “到”、until 后面的日子是内容，拿掉就读不通 |
| **每周五**倒垃圾、**every** Monday | 不认，也不会变成“这个星期五” | 重复还没有；下面写一行小字 “Repeating is not in Forma yet” |
| “引号”、`代码`、链接里面的字 | 不认 | 和 `#` 一样 |
| **明天**会更好、**星期五**餐厅、**Today** show | **会认错** | 分不出来。底色看得到，点一下就变回字 |

所以速记可以自动认：认错的时候，Save 之前就看得到。Node 标题没有 Save 这一下，所以要按 Tab。

## 6. 其他会出错的地方

| 风险 | 怎样处理 |
|---|---|
| 中文输入法还没选好字 | 等选好才认（和 `#` 一样）。手机的 Gboard 连英文也当成还没选好，所以 Save 时再认一次 |
| 粘贴、分享进来的文字里有日子 | 不认。只认用手打的 |
| 整个标题都是日子（只打了“明天”） | 不拿走，不然 Node 没有名字；时间不设 |
| 半夜 1 点，“今天”是哪天 | 用 Daywheel 的今天。☀ / ☾ 模式一天从早上 6 点开始 |
| 速记的分支在 `.md` 里 | 时间存在 `.forma` 里，和现在用 When 一样 |
| 所有文件都要读，手机会慢 | 用搜索已经有的索引：一个文件只在变了的时候读一次。先画已经读好的，其余慢慢补上，上面写“Reading 3 files…” |
| 图库里几千个普通 Node 都变成任务 | Today 和 Upcoming 只列有时间的。**No time 只列有 priority 或已经是 WIP 的** |
| 主图和门后面的文件，同一个任务出现两次 | 每个文件只读自己的 Node，不顺着门走 |
| 上面和下面的 Node 都是今天 | 下面的有自己的时间才有自己的一行，和 Daywheel 一样 |
| 打勾之后那一行马上不见，点错了找不回来 | 划掉，留在原处直到离开这一页；通知上有 Undo |
| Move to today 写到几个文件 | 一个通知，一个 Undo。中途有一个文件写不进去，说出是哪一个，其余照做 |
| 任务所在的文件正在另一个标签页开着 | 走同一份文档（`store/registry.ts`），两边一起变 |
| 两台设备都加了筛选 | 存之前先读一次，按 id 合并，不整份盖掉 |
| 只读的文件、冲突副本 | 冲突副本不列；只读的能看，勾选框是灰的 |

## 7. 不做的

- **重复的任务。** 一个 Node 只有一个时间，“每周五”要另外的存法，还要决定打勾之后怎么办、漏了一次怎么办、在看板和 Sprint 里算几张。单独设计。
- 响铃提醒；和 Todoist 同步；开始日和截止日分开（12-14 已定：只有一个日期段）；P4（12-24 已定）；`p1` 这种写法（`!1` 已经有）。
- 日期段（“周一到周三”）先不认，用 When。

## 8. 内部细节（线程自己定）

- **`.forma` 没有新字段。** 时间还是 `formaDate`，经过 `when.ts` 的 `setWhen`；小时还是当天文件里的 `node`（B5）。
- 新模块 `src/whenwords.ts`（只计算）：`readWhen(一行字, 今天)` 给出从哪到哪、什么时间、几点。上面两张表就是它的测试。不用 chrono-node：它认错“两点心”“一点都不难”，把“下下周三”读成下周三，不认“月底”“十五号”“下个月”，也没有“整个星期”这种时间；而且数日子只能在 `core/days.ts`。
- 底色用编辑器自己的 decoration，不改文字；拿掉的字在 Save 时才拿。Node 标题走 `tokenpick.ts`，多一种 `when`。
- 每个文件的任务由 `tasks/read.ts` 读出来，和搜索的条目放在同一份索引里（`FormaIndex.readTasks`），一个文件只在变了的时候读一次，没打开 Tasks 就不读。没有放进 `SearchEntry`：搜索要全部的字，Tasks 只要有时间或在 Sprint 里的，几千个 Node 的图库差很多。
- Today 的规则在 `planner/levels.ts`（`dayList`、`missed`、`runsIn`、`anyDayIn`），Daywheel 的 `dayTasks`、`leftOver` 用的是同一份；`tasks/today.test.ts` 拿随机的图对照两边，有门的也对照。门的 status 要等别的文件也读好才算得出，在 `tasks/roll.ts`。
- 标签页是 `src/taskstab.ts`，像 `daywheeltab.ts`：不认识 Obsidian，写回走 `DoorWrites.each`（一个文件一步 undo，全部一个通知、一个 Undo；写的那一刻再看一次 Node 还收不收）。Obsidian 那一层是 `obsidian/daywheel.ts` 的 `TasksView`；标签页看不见时什么都不读。
- 筛选存在 `filters.json`，和 Daywheel 的每天放在一起，跟着同步。看哪一页只记在这台设备。
- Google 的约会：以后问日历那边共用的模块（计划在 `src/calendar/`）“这几天有哪些约会”，画它给的那一行。没有连日历就什么都不画，所以这里的步骤不用等它。

## 9. 用法问题

| # | 问题 | 决定 |
|---|---|---|
| 1 | 怎么看任务：新的 Tasks 标签页，还是放进 Daywheel（[图](todoist-style/in-daywheel.png)） | **新的 Tasks 标签页**（Andrew，2026-12-24） |
| 2 | “下午 3 点”放在哪里：[进 Daywheel 的 15:00](todoist-style/hour-in-daywheel.png)，还是[只写在 Node 上](todoist-style/hour-on-node.png) | **进 Daywheel 的 15:00**（Andrew，2026-12-24） |

第 3 到第 6 节其余的是我定的，都能改。

## 10. 步骤（Andrew 2026-12-24 全部同意，按顺序做）

| 步 | 做什么 | 模型 | 合并卡 |
|---|---|---|---|
| TD1 | 认时间的字（中文、英文），速记里有底色和标签，存日子 | Sonnet 5.6 high | 不用 |
| TD2 | 几点放进 Daywheel | Sonnet 5.6 high | 要：速记会写每天的文件 |
| TD3 | Node 标题和卡片里，按 Tab 拿时间 | Sonnet 5.6 high | 要：几点会写每天的文件（做的时候改的） |
| TD4 | Tasks 标签页：Today，打勾、When、Move to today，电脑和手机 | Opus 5.6 high | 要：会写没打开的文件 |
| TD5 | Upcoming，电脑上拖到另一天，Add task 先填好日子 | Sonnet 5.6 high | 不用 |
| TD6 | 时间的筛选条，存下来的 Filters | Sonnet 5.6 high | 要：多一个要同步的文件 |

- TD1 只存日子。几点的字（“下午 3 点”、3pm）认得出，但还留在标题里，等 TD2 放进 Daywheel 时才拿走；只有几点、没有日子的，TD1 什么都不设。“今晚”“明晚”设了日子，字也留着。截止的说法（by Friday、周五前）同样设日子、留字；since、from、从、last、after 后面的日子不认。
- TD2 做了：几点的字和日子一起从标题里拿走，放进那一天 Daywheel 的那个小时（`planner/typedhour.ts`，写法和把任务拖进小时一样）。只有几点的：要自己说得清楚（下午、晚上、am/pm、at 9:00、15:30），今天过了就是明天。截止（3 点前、by 3pm）、时段（3 点到 5 点）不放进小时，字留着。通知：Put here、Undo、Open。TD3 可以直接用：`readWhen` 的 `hour`、`putTypedHour`。
- TD3 做了：Node 标题和卡片（看板、Sprint 框）里，打完时间词下面出现一行，Tab 或点一下才拿；Enter 和接着打字都只是字。拿了几点的，走和速记一样的 `putTypedHour`（所以 TD3 也写每天的文件，要合并卡）。通知上的 Undo 把时间退回原来的、字接回标题末尾。
- TD4 做了：Tasks 标签页（左边栏图标、命令 Open Tasks）和它的 Today，电脑和手机竖屏。左边那一栏（手机上一排按钮）等 TD5 有第二页时才画；**No time 没有排在哪一步，建议放进 TD6**，它和筛选用同一种条件。Add task 先打开空的速记，填好日子在 TD5。
- 给 TD5、TD6：`tasks/read.ts` 的 `Task` 已经有时间、tag、priority、status、在不在 Sprint；`tasks/today.ts` 只是把它们分段，Upcoming 另写一个这样的函数，画行用 `tasks/draw.ts`。No time 要的“没有时间、有 priority 或 WIP”现在不读，要在 `read.ts` 里加。
- TD5 做了：左边的页（手机上一排按钮）Today、Upcoming，记住上次看哪一页（只在这台设备）。Upcoming 按第 4 节：`tasks/upcoming.ts` 分段（天的规则和 Today 共用 `today.ts` 的 `openTasks`、`rowOf`），电脑上鼠标拖一行到另一天、星期条上的某天或“随便哪天”（`tasks/drag.ts`，时间用 `planner/moves.ts` 的 `movedTo`），手机不拖。Add task 带着日子打开速记（`quickCapture` 的 `when`）：Today 和手机的 + 是今天，Upcoming 是那一天或那一段。
- TD6 做了：**No time** 页（没有时间、有 priority 或是 WIP 的，没做完的）；搜索框多了 **Time** 按钮（Overdue、Today、This week、No time，`search/time.ts`），和 **Save as filter**；Tasks 左边（手机上那一排的后面）是存下来的 Filters，+ 开一个新的，右键或长按（或清单上的 ⋯）有 Edit…、Move up、Move down、Delete filter（Delete 有 Undo）。筛选的清单按 Overdue、Today、This week、Later、No time、Done 分段。一开始就有 P1 not done。
- TD6 盲点检查：两台设备同时加筛选（每次改之前先读文件，只改那一个；Syncthing 的冲突副本不合并，留在原处）；文件读不出来（不写它）；几千个普通 Node（只读有时间、priority、tag、status 或在 Sprint 里的）；打勾后行不见（留到离开这一页）。
- 先等 PP4（速记里的 `!1`）做完，它和 TD1 改同一个窗口。TD1 → TD2 → TD3 是打字，TD4 → TD5 → TD6 是看；两条互不挡。
- TD1 先写测试（第 3、5 节的表）。手机要在真的 Gboard 和中文输入法上试，模拟的键盘试不出来。
- 做的时候词表加：Tasks、Today、Upcoming、Overdue、Filter。

## 11. 别的 App 怎么做（2026-12-24，都是帮助页，只写读到的）

| App | 读到的 | 我们拿什么 |
|---|---|---|
| Todoist：认日子（[帮助](https://www.todoist.com/zh-CN/help/articles/turn-smart-date-recognition-on-or-off-63WfIr)） | 自动认，有底色；点一下或按 Backspace 变回字；整个功能能关掉。自己的例子：“创建每月报告”的“每月”会认错 | 底色 + 点一下。先不做开关 |
| Todoist：能打什么（[帮助](https://todoist.com/help/articles/205325931)） | “Friday”是下一个星期五；“next week”是下星期一；24 小时制要有冒号 | 星期几一样；“下周”用整个星期 |
| Todoist：Today（[帮助](https://www.todoist.com/help/articles/plan-your-day-with-the-todoist-today-view-UVUXaiSs)） | Overdue 自己一段，旁边 Reschedule 一次搬走；P1 在最上面；没有日子的不出现 | 一样 |
| Todoist：Upcoming（[帮助](https://www.todoist.com/help/todoist/get-started/plan-your-week-with-the-upcoming-view-OKOg1mR8)） | 一天一段往下滚，上面有星期，能拖到另一天 | 一样，多了“随便哪天” |
| Todoist：Filters（[帮助](https://todoist.com/help/articles/introduction-to-filters-V98wIH)） | 写一句条件，存成名字，在侧栏；打开时才算 | 存成名字；条件用筛选条 |
| chrono-node（开源，在这里跑过） | 有中文；结果见第 5、8 节 | 不用 |
