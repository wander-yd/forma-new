# Sprint：其他软件怎么做（REA 调研）

**状态（2026-12-14）：调研完成，只是资料，不是决定。** 决定写在 [design/sprint-view.md](design/sprint-view.md) 和 [decisions.md](decisions.md)。

依据是各家官方帮助文档、论坛和 Stack Exchange（链接见每节）。Reddit 从这里打不开（云端和内置浏览器都被拦），所以用户的声音来自 Obsidian 论坛、Sunsama 的需求墙、Project Management Stack Exchange 和个人博客。下面写的都是文档里查得到的，没写到的地方标明“文档没说”。

## 一张表看完

| 软件 | 怎么开一个 Sprint | 卡片怎么进去 | 没做完的怎么办 | 回顾 |
|---|---|---|---|---|
| [Linear](https://linear.app/docs/use-cycles)（叫 Cycle） | 团队定长 1–8 周、固定起始日，自动排好后面的周期；可加冷却期 | 把 issue 放进当前或后面 15 个周期之一；可设“开始做了就自动加入当前周期” | **自动滚到下一个周期**，不问。结束前移回 Backlog 的不滚 | 周期看板：范围、进度、完成率；有容量表盘，按过去几个周期估算能做多少 |
| [Jira](https://confluence.atlassian.com/x/jwG7E) | 手动开始，填名称、起止日期、Sprint 目标 | 从 Backlog 拖进 Sprint | 点“完成 Sprint”，整批移到下一个计划好的 Sprint，没有就回 Backlog | Sprint 报告；开始后才加进来的卡片标星号（[说明](https://community.atlassian.com/forums/Jira-questions/how-do-I-identify-issues-added-to-a-sprint-after-it-has-started/qaa-p/885493)） |
| [Notion](https://notion.com/help/sprints) | 打开 Sprint 功能，选 1–8 周和起始星期；可设自动完成并开始下一个 | Sprint planning 视图：本期、下期、上期和未分配的任务放一起，拖进去 | 手动完成时三选一：**挪到下一个 / 回 Backlog / 留在这个 Sprint**；也可设成默认 | 文档没说 |
| [Plane](https://docs.plane.so/core-concepts/cycles)（开源） | 自己填起止日期，长度不限；默认不能重叠，“并行周期”要企业版（[issue #4386](https://github.com/makeplane/plane/issues/4386)） | 卡片上设 Cycle 属性，**一张卡片同时只属于一个周期** | 完成时选：留在旧周期，或转到下一个；以后还能补转一次。自动滚动是付费功能 | 燃尽图，领先或落后于理想进度 |
| [ClickUp](https://help.clickup.com/hc/en-us/articles/6303829495703-Manage-Sprint-spillover-tasks) | Sprint 文件夹，按日期，可自定长度 | 从 Backlog 列表加入 | 结束前约 24 小时提示“有未完成任务”，点开列表，**取消勾选不想带走的**，再点“移到下一个 Sprint” | 燃尽、燃起、速度图 |
| [GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/understanding-fields/about-iteration-fields)（Iteration） | 一个字段，长度任意（天或周），可插入休息期 | 卡片上设 Iteration 值；可整组“Move items to…” | 文档没说会自动移，要自己批量改 | 用筛选 `@current` / `@previous` / `@next` 看 |
| [Todoist](https://todoist.com/help/articles/introduction-to-filters-V98wIH) | 没有 Sprint，只有日期和筛选 | 用查询语句筛：`p1`、`7 days`、`%标签`、`#项目`，可用 & 和 \| 组合，存成侧栏的筛选 | 过期的留在“已过期”，可一次重新安排 | 无 |
| [Sunsama](https://help.sunsama.com/docs/weekly-planning) | 每周计划仪式（只在网页和桌面版）；周四起规划下周 | 先写几个“本周目标”，再把任务挂到目标下，或从 Backlog 拉进来；有“这周装得下吗”的提示 | 没完成的目标出现在“上周未完成”，可一键带到本周（[目标说明](https://help.sunsama.com/docs/weekly-objectives)） | 每周回顾：每个目标的进度、这周做完了什么、一段可以分享的总结 |
| [Obsidian Sprint 插件](https://community.obsidian.md/plugins/sprint) | 每 1–8 周自动生成一个 Sprint 笔记，默认先建好后两个 | 看板列里新建任务，自动归到当前 Sprint | 可设：挪到当前 Sprint、回 Backlog、或留在原 Sprint | Sprint 卡片：日期、完成数、回顾状态、速度图、自动总结 |

## 七个共同点

1. **一张卡片同一时间只在一个 Sprint 里。** Plane 写明了；GitHub、Linear、Notion 都是一个字段一个值。换 Sprint 就是改这个值，旧 Sprint 不再算它。
2. **Sprint 长度两派。** 团队工具（Linear、Notion、Obsidian 插件）固定长度、自动排后面的；个人和灵活派（Plane 手动、GitHub、ClickUp 自定）自己填起止日期。
3. **没做完的，各家给的是同样三个去处：** 挪到下一个、回 Backlog、留在旧 Sprint 里当记录。区别只是**谁来选**：Linear 全自动；Jira 整批一键；Notion、Plane 在完成时问一次；ClickUp 给一个勾选列表。
4. **Scrum 的标准答案是“回 Backlog，下次重新决定”**，不是自动带走。Stack Exchange 上的高赞回答：没做完的回到 Backlog，由负责人重新判断它下次还重不重要，“多半会被拉进下一个，但不是理所当然”（[PMSE](https://pm.stackexchange.com/questions/25694/carrying-items-over-from-one-sprint-to-the-next)）。
5. **一直被带走的任务是个警号。** 有文章说，同一件事第三次从上周搬到这周还叫“计划”，其实是在逃避；建议把它改小到这周能做完，而不是原样再搬（[文章](https://aibusiness-insights.beehiiv.com/p/your-monday-list-has-three-dead-tasks)）。Sunsama 用户要求卡片上显示“已顺延几天”，已经做了（[需求](https://roadmap.sunsama.com/improvements/p/visually-distinguish-tasks-that-got-rolled-over-from-yesterday)）；Amazing Marvin 在标题前加感叹号，拖得越久越多（[Delay Count](https://help.amazingmarvin.com/en/articles/1950154-procrastination-count)）。
6. **回顾很短。** 一个人做 Sprint 的建议：回顾 10 分钟，问“承诺的做完没有”，只答是或否，“差不多”算否；再问什么拖慢了你、下次改什么（[dev.to](https://dev.to/dinukanilupul/how-i-do-sprint-planning-as-a-solo-developer-no-standups-no-scrum-master-no-bs-5h9n)）。Obsidian 论坛上一个独立开发者的做法：每周一篇回顾，列出这周交付了什么，下周只写“三件事”，卡住的事作为未勾的待办带过去（[论坛](https://forum.obsidian.md/t/a-small-weekly-review-ship-log-workflow-folder-layout-two-templates-worked-example/119489)）。
7. **目标一句话。** Jira 有 Sprint 目标栏；Sunsama 是“几个本周目标”；个人 Sprint 的建议是先写一句具体的结果，写不出来说明还没想清楚。

## 和“装多少”有关

- 个人 Sprint 常见建议：只排空闲时间的 **60%**（独立开发者那篇；12-09 设计稿引用的另一篇也一样），并在开始后锁定范围，不往上加。
- Linear 用过去几个周期算容量；Sunsama 提示“这周装得下吗”。两者都要估时，Forma 现在没有估时，也不打算加。
- Personal Kanban 的 WIP 上限建议从 **3** 开始，但它只是提醒，不是硬规定，累的时候调低（[Personal Kanban](https://www.personalkanban.com/pk/uncategorized/how-to-setting-your-personal-wip-limit)）。

## 手机

查到的文档几乎都不讲手机。唯一明确的是 Sunsama：**每周计划和回顾只在网页和桌面版**。这和 Forma 的规则一致：手机记录和查看，桌面做大的整理。

## 对 Forma 值得借鉴的（建议，待 Andrew 决定）

1. 图钉写的是“这张卡在哪个 Sprint”，一个值；换 Sprint 就是改它（共同点 1）。
2. 起止日期自己填，默认周一到周日（12-09 已定周一开始）；结束时顺手提议“开下一个，同样长度”，像 Notion 和 Linear 那样不用每次从零开始。
3. 结束时一次处理没做完的：三个去处，挪到下一个、回 Backlog、留在旧 Sprint（Notion、Plane、ClickUp 的合集）。
4. 卡片上显示“已带过 2 次”这样的小标记，提醒你把它改小或放弃（共同点 5）。
5. 一句 Sprint 目标；结束时一页小结：做完了什么、没做完的去了哪、一句备注，可以复制成文字（像 Daywheel 的 Copy）。
6. 找候选用筛选条（P1/P2/P3、领域、状态），不做 Todoist 那种查询语句；筛选结果可以一次全部加入。
7. 不做估时、容量、燃尽图（个人用太重）；最多显示“已承诺几张、完成几张”。
