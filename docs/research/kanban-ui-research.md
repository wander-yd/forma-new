> 收进仓库：2026-12-16。原来是项目文件 `kanban-ui-research/kanban-ui-research.md`（2026-12-14 写）。下面是原文，没有改。

# Kanban 界面调研（只写读到原文的内容）

日期：2026-12-14。只读调研，没有改代码。

## 先说明方法和限制

- 每一条都是我用工具打开页面后读到的。工具返回的是页面摘要加有限的引用，所以引号里的话可能被截短，页面也可能是缓存副本（每条括号里没写日期的，缓存日期在 2026-09 到 2026-12 之间）。
- **Reddit 打不开**（工具返回 SITE_BLOCKED）。所以 r/ObsidianMD、r/productivity、r/kanban 一条都没有核实，全部标“未核实”。
- **Stack Overflow / UX Stack Exchange**：搜了两次，没找到讲看板泳道、卡片信息量的相关帖子，所以没有引用。
- Obsidian Kanban 插件（mgmeyers）的 GitHub issue：只读到 ecosyste.ms 列出的 issue 标题，没有打开 issue 正文。论坛帖里没找到卡片界面的抱怨。
- 以下“未核实”的意思是：没有读到原文支持，不代表不存在。
- 最后的排序是我的判断，依据是前面读到的投票数和抱怨数量，不是原文说的。

## 纠正之前（协调者上一条）里几处说法

| 之前说的 | 实际读到的 |
|---|---|
| Jira 泳道标题只显示数字 | 那条链接 [JRACLOUD-98571](https://jira.atlassian.com/browse/JRACLOUD-98571) 讲的是读屏软件不报每列的问题总数，不是泳道进度。不能用来证明 Jira 的做法。 |
| Linear 泳道有计数 | [Linear 泳道更新日志](https://linear.app/changelog/2024-04-03-swimlanes) 没提计数。能确认的是 [Display options](https://linear.app/docs/display-options)：“Beside each group in board or list view, you will see either the total number of issues in the group”（每个分组旁边显示问题总数或估点总数）。 |
| GitHub 有子任务进度条 | [GitHub 文档](https://docs.github.com/en/enterprise-cloud@latest/issues/planning-and-tracking-with-projects/understanding-fields/about-parent-issue-and-sub-issue-progress-fields)只说字段显示“已完成多少个子 issue”，加字段的位置在表格视图。没读到进度条这个说法。 |
| Trello 清单标签 “3/5” | [Trello 文档](https://support.atlassian.com/trello/docs/adding-checklists-to-cards)原文是“total number of checklist items on the front of a card”，全部完成时数字变绿。“3/5” 这个格式我没核实到。 |

---

## 一、我们的 9 条想法

### 1. 设置收进一个 ⋯ 菜单

**有依据。** 这几个工具都把显示设置放在一个入口后面：
- Notion：数据库右上角的设置菜单，里面有 Layout、Property visibility、Group、Sub-groups（[Notion Board view](https://www.notion.com/help/boards)）。
- GitHub Projects：搜索栏旁的 **View** 按钮，Fields、Slice by、Sort、Group by、Field sum 都从这里进（[GitHub 看板设置](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout)）。
- Linear：看板和列表图标旁的 `Display options`（[Linear Board layout](https://linear.app/docs/board-layout)）。
- ClickUp：右上角的 Customize 或设置图标（[ClickUp Customize Board view](https://help.clickup.com/hc/en-us/articles/35342044832279-Customize-Board-view)）。

没读到有人抱怨“设置藏太深”。Jira、Trello：未核实。

### 2. 格子底下的 “+” 平时隐藏，鼠标停留才出现

**没找到支持，反而找到一条反对。** 
- Fibery 的看板列底部的 “New X” 按钮本来就是停留才出现，一位用户提议改成一直可见的 “New…” 链接，理由是“the on/off hover behaviour is somewhat distracting when moving around a view”（停留才出现的做法在移动鼠标时有点烦），而且多种类型的按钮会把下面的行推开。标题带 [APPROVED]（[Fibery 论坛](https://community.fibery.io/t/approved-simplify-new-ctas-in-board-view-columns/2324)）。
- Linear、Notion、Trello 是否停留才显示：未核实。
- Obsidian Kanban 有一条 open issue 是“鼠标停在卡片上时用快捷键归档/删除（Trello 风格）”（#1011，只读到标题，来自 [ecosyste.ms 列表](https://issues.ecosyste.ms/hosts/GitHub/repositories/mgmeyers%2Fobsidian-kanban/issues)），这说的是卡片，不是 “+”。
- 手机上没有“停留”，这条在触屏上不成立（这是常识推论，不是读到的）。

### 3. “Reference (5)” 改成标题旁边的小标签

**未核实。** 没有找到任何工具文档或帖子讲“关系标签放在卡片标题旁”。能找到的相关内容只有 Workfront 上一条 0 回复的请求：要求在看板上直观显示父任务和子任务的关系，子任务缩进放在父任务下面（[Adobe Workfront](https://experienceleaguecommunities-beta.adobe.com/workfront-23/visually-associate-tasks-and-sub-tasks-in-the-kanban-board-140182)）。

### 4. “Manual” 标记和 “1/1” 进度放在标题同一行

**部分有依据。** 同一行放计数的先例：
- Trello：卡片正面显示清单项总数，全部完成时变绿（[Trello 文档](https://support.atlassian.com/trello/docs/adding-checklists-to-cards)）。
- Linear：分组标题旁显示总数（见上）。

“Manual” 这类标记没有对应先例：未核实。

### 5. 子任务进度（0/2、1/2）跟在文字后面，不掉到下一行

**有需求，但没读到别人的具体排版。**
- Jira 用户在 [这个帖子](https://community.atlassian.com/forums/Jira-questions/Display-quot-Progress-quot-on-Kanban-card-layout/qaa-p/2351439)里反复问怎么在看板卡片上显示子任务进度：卡片布局里启用 “Progress” 后看板上只显示 “None”（被标为 bug，JSWCLOUD-18988），有人写 “Two years later, bumping this again”，有人说没有就会离开这个服务。
- GitHub 有子 issue 进度字段，在表格视图加（见上）。看板卡片上是否显示：未核实。

### 6. 已完成的子任务默认折叠，只显示没做完的

**证据最多，也最清楚地告诉我们该避开什么坑。**
- Trello：卡片正面展开清单时自动隐藏已勾选项；卡片背面有 “Hide checked items” 开关；官方人员（Caity）说“Right now, it's not possible to show all checked items on the card front”，勾选时项目会短暂显示然后消失，可以立刻取消（[Trello 文章](https://community.atlassian.com/forums/Trello-articles/Checklists-Now-appearing-on-the-front-of-your-cards/ba-p/3227768)）。
- Trello 用户抱怨：
  - 隐藏状态记不住。Trello 官方回复：“the Hide checked items option relies on your browser's cache and isn't saved on our servers”，没有内置的自动隐藏（[问答](https://community.atlassian.com/t5/Trello-questions/How-to-auto-hide-completed-items-in-checklist/qaq-p/2369750)）。另有用户说清缓存后已完成项又回来了、官方复现不了（[帖子](https://community.atlassian.com/t5/Trello-questions/When-you-hide-completed-items-in-a-checklist-how-do-you-keep/qaq-p/1681727)）；有用户说状态因设备而异、不稳定（[帖子](https://community.atlassian.com/forums/Trello-questions/Is-there-a-way-for-hidden-checklist-items-to-remain-hidden-when/qaa-p/929759)）。
  - 勾选后项目消失，误点难撤销：用户希望卡片预览里能看到已勾选项，理由是“accidental checks are hard to undo”（同上 Trello 文章评论）。
  - 占空间：“takes up too much space”，也有人说“great for some cards, but not for others”（同上）。
- Linear：子 issue 的 `...` 菜单里有 “Always hide completed sub-issues” 开关（[Linear Parent and sub-issues](https://linear.app/docs/parent-and-sub-issues)）。
- ClickUp：卡片上 “Show closed subtasks” 开关（[ClickUp](https://help.clickup.com/hc/en-us/articles/35342044832279-Customize-Board-view)）。
- Todoist：看板卡片可显示子任务；已完成子任务要打开父任务点 “Show completed”（[Todoist 看板](https://todoist.com/help/articles/use-board-view-in-todoist-AiAVsyEI)）。

读到的最大教训：**折叠状态要存住（存在文件里，不是浏览器缓存），而且折叠后要留一个 “N 项已完成” 的入口，不要让项目直接消失。**

### 7. 泳道标题的 “2/5” 加一条细进度条

**没找到先例。** 
- Linear：只有数字，没有进度条（[Display options](https://linear.app/docs/display-options)）。
- GitHub：列顶部显示字段合计，可包含条目数（[GitHub 看板设置](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout)）。没读到进度条。
- Jira、Notion、ClickUp、Planner：未核实。

### 8. 卡片标题最多两行，鼠标停留显示全文

**截断本身是抱怨，不是卖点。**
- Jira：新版看板截断摘要，用户难以阅读（[JSWCLOUD-26116](https://jira.atlassian.com/browse/JSWCLOUD-26116)，16 票，已修复）。社区帖标题 “Truncating story summary on new boards is AWFUL”，说这让站会难进行，回复称 bug 仍未解决（[帖子](https://community.atlassian.com/forums/Jira-questions/Truncating-story-summary-on-new-boards-is-AWFUL/qaq-p/2544374)）。另有 JSWCLOUD-26441 “Long summary is not wrapped when viewed on the board/swimlanes”（只看到标题）。
- Airtable 用户嫌卡片太“chunky”，有人用自定义 CSS 把标题缩小并允许两行（[Airtable 社区](https://community.airtable.com/legacy-product-ideas-75/kanban-cards-need-to-be-more-compact-42115)，80 个赞）。
- Linear：“If an issue has many properties, not all properties may have space to be displayed on the card”，没写标题怎么截断（[Linear Board layout](https://linear.app/docs/board-layout)）。
- 鼠标停留显示全文：没有读到哪个工具这样做。手机上没有停留，要点一下才行（常识推论）。

### 9. 子任务层级用缩进加细竖线

**卡片上的缩进线：未核实。** 能读到的只有：
- Obsidian 论坛 2020 年起有人要笔记里缩进竖线，最后一条回复称缩进线已是 Obsidian 核心功能，但没给来源（[论坛帖](https://forum.obsidian.md/t/vertical-lines-for-indents/442)）。
- Jira：泳道按 Stories 分组时，有子任务的问题可折叠显示（[社区回答](https://community.atlassian.com/forums/Jira-questions/Collapsible-sub-tasks-in-Kanban-backlog/qaq-p/2162105)）。
- Workflowy、Logseq：没有打开原文，未核实。

---

## 二、我们计划里漏掉的 5 种做法

### A. 泳道一键全部折叠，加 “其他” 泳道

- Linear：`T` 折叠或展开泳道，泳道可折叠（[更新日志](https://linear.app/changelog/2024-04-03-swimlanes)）；“Show empty groups” 开关（[Display options](https://linear.app/docs/display-options)）。
- Jira：View settings 里有 “Collapse all”，但不能默认折叠。回答里称有一个“六年多前”提的建议，Atlassian 没有回应（[问答](https://community.atlassian.com/forums/Jira-questions/Can-I-set-swimlanes-collapsed-by-default-on-sprint-board/qaq-p/2928426)；建议本身 [JSWSERVER-16685](https://jira.atlassian.com/browse/JSWSERVER-16685)，26 票，“Gathering Interest”）。
- Jira 的 “Everything Else” 泳道：有用户要求能隐藏它（[JSWSERVER-20019](https://jira.atlassian.com/browse/JSWSERVER-20019)，30 票）。
- Jira Product Discovery：官方人员确认现在不能一键展开或折叠全部泳道（[问答](https://community.atlassian.com/t5/Jira-Product-Discovery-questions/Expand-Collapse-All-Swimlanes/qaq-p/2453834)）。
- Miro：要求折叠泳道及其卡片，9 个赞；有人说用遮盖的变通办法没真正折叠、留空白（[Miro 社区](https://community.miro.com/ideas/option-to-collapse-hide-swimlanes-on-a-kanban-template-9151)）。
- Todoist：折叠分栏只在网页和桌面端，手机不行；“No Section” 列不能折叠（[Todoist](https://todoist.com/help/articles/use-board-view-in-todoist-AiAVsyEI)）。
- 最常见的抱怨：**不能默认折叠，也记不住折叠状态**。

### B. WIP 上限

- Jira：列约束，超过最大值列变红，低于最小值变黄（[Jira 配置列](https://confluence.atlassian.com/jirasoftware/configuring-columns-1688898410.html)）。
- GitHub Projects：每列可设数量上限，列顶显示数量与上限，超出时高亮，不阻止添加（[GitHub 看板设置](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout)）。
- ClickUp：页面只说可以设置 WIP 限制，没写怎么设、超限什么样（[ClickUp WIP](https://clickup.com/p/features/kanban-board/wip-limits)）。
- Linear、Notion：本次读的页面没提 WIP。
- 抱怨：Jira 有 “WIP Limits not highlighting when over” 的帖子（只看到标题）。

### C. 自选卡片显示哪些信息

这是读到的**需求量最大**的一条：
- 已有：Notion “Property visibility”；GitHub View → Fields；Linear 显示属性；ClickUp 可选字段、可调顺序、可隐藏，还可选择堆叠显示或不堆叠（ClickUp 工作人员 2024-05-30 的回复）；Jira 卡片布局最多加三个额外字段（[Jira 文档](https://confluence.atlassian.com/jirasoftware/customizing-cards-1688898445.html)）。
- 需求：Jira 团队托管项目要求自定义卡片字段 **2,460 票**，状态 “Future Consideration”（[JRACLOUD-85694](https://jira.atlassian.com/browse/JRACLOUD-85694)）。ClickUp 同类请求 109 票（汇总约 161 票）、2024-05 已完成，里面还有人要“紧凑卡片”和“展开全部”（[ClickUp 反馈](https://feedback.clickup.com/feature-requests/p/user-customisation-of-cards-in-board-view)）。Airtable 要求更紧凑的卡片 80 个赞。
- Jira 问答里有人问能不能只显示标题，回答是：“You cannot remove default fields in cards on a board”（[问答](https://community.atlassian.com/forums/Jira-questions/Is-it-possible-to-minimise-details-shown-per-issue-card-in/qaq-p/2060567)）。
- Workfront 用户抱怨折叠的卡片信息太少，看不出是否被阻塞，想自己选字段（[Adobe Workfront](https://experienceleaguecommunities.adobe.com/adobe-workfront-23/collapsed-view-of-tasks-in-kanban-board-does-not-offer-enough-info-141602)）。
- GitLab 一条请求说板上要更多上下文，但“The UX challenge is clutter”（[GitLab #4345](https://gitlab.com/gitlab-org/gitlab/-/issues/4345)）。

两边都有人抱怨：太挤，也太少。所以**可选**比任何固定布局都更有依据。

### D. Done 自动收起

- Jira：Done 里的问题 14 天后从看板消失。用户抱怨不能配置：一条 19 票的请求要求能调整或关闭（[JSWCLOUD-21790](https://jira.atlassian.com/browse/JSWCLOUD-21790)，作为重复关闭），另一条要求 Business 看板显示超过 14 天，521 票，2024-12-18 标为已修复（[JRACLOUD-68260](https://jira.atlassian.com/browse/JRACLOUD-68260)）。
- Obsidian Kanban Archiver 插件：把已完成卡片移到单独的存档文件，默认阈值 30 天，但要手动运行命令（命令面板里 “Archive completed items older than threshold”），不是真正自动（[插件页](https://community.obsidian.md/plugins/kanban-archiver)）。
- Linear：看板上已完成问题的天数设置，没在 Display options 页读到（页面只写了项目的 “completed in the last week, month, or year”）。
- 抱怨：**自动隐藏的天数不可配置**。

### E. 快速切换泳道依据（Slice by / Group by）

- GitHub：Group by 做横向分区；Slice by 在侧边面板按字段值筛选（标题、审阅者、关联 PR 不能用）（[GitHub](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout)）。
- Linear：默认按 Status 分组，可改 Project、Priority、Cycle 等；泳道是 “Rows” 分组（[Board layout](https://linear.app/docs/board-layout)）。
- Notion：Group 加 Sub-groups（第二层分组）。
- Microsoft Planner：按 Bucket、Assigned to、Progress、Due date、Labels 分组（[Planner](https://support.microsoft.com/office/manage-your-tasks-in-microsoft-planner-7e3d66b4-684d-4a2f-8fbe-908c614d8314)）。
- 没读到抱怨。

### F. 手机：一次一列、左右滑

- **没有读到哪个主要工具在手机上一次只显示一列。**
- Trello：手机上要看最右边的列只能一直左划，一条请求（0 票，“Gathering Interest”）说这“time-consuming and cumbersome”，想要像桌面端那样的滑块（[TRELLO-1063](https://jira.atlassian.com/browse/TRELLO-1063)）。
- 37signals 的卡片表格：手机上不同时显示 Triage 和进行中的列，因为“real estate ... too small”，改成切换，Done 列折叠时不固定（[37signals 博客](https://dev.37signals.com/bringing-card-table-to-the-small-screen/)）。没有写滑动。
- Todoist：手机上一直滑到最右才能加分栏；长按分栏名重排；折叠分栏手机上不行（见上）。
- Obsidian Kanban：iPad 上不能在列之间移动卡片（#1005），移动版控制按钮（#995）（均只读到标题）；iPadOS 或 Obsidian 的界面会盖住泳道底部的“添加卡片”，办法是改成新卡片加在顶部（[博客](https://curtismchale.ca/2022/07/20/fix-obsidian-kanban-mobile)）。

---

## 三、排序建议（我的判断，依据是上面读到的数量）

1. **C 自选卡片显示哪些信息，加紧凑模式。** 读到的票数最多（Jira 2,460、ClickUp 109、Airtable 80），而且两种抱怨（太挤、太少）都有。存在文件里。
2. **第 6 条：已完成子任务折叠。** 证据多，Trello 的坑已经读清楚：状态要存住，折叠后留 “N 项已完成” 的入口，不要直接消失。
3. **第 5 条 + 第 4 条：卡片上的子任务进度放在一处。** Jira 用户多年反复在要；先例有 Trello 的计数标签。
4. **第 8 条：标题限两行，前提是有看全文的办法。** 读到的抱怨都是“截断后看不全”。手机上要点一下展开。
5. **A 折叠全部泳道，并记住折叠状态。** Jira、Miro、Todoist 都有人要，核心抱怨是不能默认折叠、状态不保存。
6. **第 1 条：设置合并进一个菜单。** 四个工具都这样，但没有读到这是用户痛点，属于整理。
7. **D Done 自动收起。** 只有天数可配置才做；Jira 的抱怨就是不能配置。
8. **B WIP 上限。** Jira、GitHub 都有，做法是只提示不阻止。读到的需求主要来自团队场景，个人用是否需要，调研没法回答。
9. **暂不做或先验证：** 第 2 条（唯一的证据是反对）、第 3 条、第 7 条、第 9 条（都没有核实到先例），以及手机“一次一列”（没有读到哪个工具这样做，Trello 的抱怨是左划太费劲）。

## 四、没能核实的来源

- Reddit（r/ObsidianMD、r/productivity、r/kanban）：站点被屏蔽。
- Stack Overflow、UX Stack Exchange：没找到相关帖子。
- Obsidian Kanban 插件 GitHub issue 正文：只读到标题。
- Notion 看板子项目显示、Notion/Linear 的 “+” 停留行为、Linear 与 Notion 的 WIP、Workflowy 与 Logseq 的缩进线：没读到原文。
