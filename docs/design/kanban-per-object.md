# 在原位把一个 Node 变成看板

> Links to `wander-yd/forma` and PR numbers up to #166 point to an earlier private repository and do not open for others. They are history.

产品设计与分阶段验收 · [当前进度](../progress.md) · [总体架构](../architecture.md) · [产品决策](../decisions.md) · [全文件 Board](kanban.md)。下列目标分阶段交付。早期 HTML 中另开面板的交互已弃用。

选中 Research Project → Turn into Kanban。分支在原位置展开，父连接保留，周围对象仍可操作。切回 Mind Map 后，可以把 Literature Review 拖成 Floating Node，再单独变成看板。全程共用原文件和同一棵树。

## 12 项产品决定

| # | 目标行为 |
|---|---|
| 1 | Node、Note Box、Kanban 原地切换。默认保留父连接，只有明确移出才浮动。 |
| 2 | 未标状态的任务按 Backlog 显示。可改为 Reference，排除任务统计，也能恢复。 |
| 3 | Status 与 Progress 分开。父级默认 Auto，可手动覆盖、恢复 Auto。允许 WIP 且 3/3。 |
| 4 | 初次转换时，平铺清单无泳道，有任务分支时按下一层分泳道。每块板可改 Auto / None 并记住选择（Next Level 已删除，它和 Auto 行为相同，见 [kanban-display-options.md](kanban-display-options.md)）。 |
| 5 | Note Box 默认按标题、列表及缩进组织层级，另提供逐个非空行拆卡。标题不改变状态列。 |
| 6 | 普通段落按空行分卡，段内换行保留。Reference 随所属看板、泳道、卡片或子任务，默认折叠，可隐藏。 |
| 7 | 卡片默认显示下一层子任务，逐层展开。任意子任务也可单独变成看板。 |
| 8 | 可切换成独立子卡，按自己的状态分列并显示父名。切换不改树，统计不重复。 |
| 9 | 混合结构中，有任务下级的直属 Node 成为泳道，其余放在直属任务区。可手动将直属任务提升为泳道。 |
| 10 | Auto 下全部未开始为 Backlog，全部完成为 Done，其余为 WIP。Reference 不参与。 |
| 11 | 无修改切回时恢复布局和折叠状态。有结构变化时尽量局部重排，保留浮动位置、缩放和视口。另提供手动重排。 |
| 12 | 暂定让全文件和局部看板共用逻辑。保留原 Map / Board 入口，整份文件的收录范围另行核对。 |

## 用同一份数据验收

Research Project 下有 Literature Review、Contact Dr J 和资料 Research background。Literature Review 下有 Search papers、Read papers 和资料 Inclusion criteria。Search papers 下有已完成的 Scopus 和未开始的 PsycINFO。

| 显示方式 | Backlog | WIP | Done |
|---|---|---|---|
| Literature Review 泳道，默认 | Read papers | Search papers · 1/2，展开可见两个子任务 | — |
| 同一泳道，独立子卡 | Read papers、PsycINFO（Search papers） | Search papers · 1/2 | Scopus（Search papers） |
| 两种方式下的直属任务区 | Contact Dr J | — | — |

两份资料分别在板头与泳道标题下折叠。将 PsycINFO 拖入 Done 后，Search papers 自动完成，Literature Review 仍为 WIP。切回导图，PsycINFO 仍在 Search papers 下。把 Literature Review 独立转换后，Search papers 成为泳道，Read papers 在直属任务区。无需指定固定工作层级。

建议进度按直接任务计数，所以起初 Literature Review 为 0/2，随后为 1/2。无任务时不显示分数。上级如何计入手动覆盖的子级、Reference 下仍有任务时如何展示，留待相应 PR 前确认。

## PR 2 验收范围

2026-12-14 · [PR #66](https://github.com/wander-yd/forma/pull/66) 的左侧泳道布局已确认。显式展开或折叠跟随任务 ID，切换分组时保留。普通 Map 切换保留局部板，Open in map 只解除挡住目标的祖先板。根看板避让时，浮动对象仍使用原空间坐标。

桌面右键 Node → Turn into Kanban，原位切回 Mind Map。复用 [PR 1](https://github.com/wander-yd/forma/pull/64) 的只读计算与 [ViewHost](view-host.md)。此阶段只做显示和布局，编辑、拖卡留给 PR 3。

- 有泳道时，泳道名与 Direct tasks 在 Backlog 左侧独立一列，按整行高度对齐。分隔线贯穿整行。无泳道时只保留三列状态。
- Auto / None / Next Level、子任务展开状态按对象在会话中保存。切换不改文档或历史，重开回到 Map。
- 两块板能同时显示，操作互不干扰。先让子 Node 显示为看板，再转换父 Node；父级切回后，子看板及其显示选项恢复。无需同时渲染被父板遮住的子板。
- 保持父连接和左右分支方向。按整板尺寸给相邻分支留空间，允许局部重排。无看板时对比普通导图布局、操作与性能，检查有无明显回退。
- 看板内部点击不触发导图拖动。切换时取消待执行的自动平移，按文末漂移标准验证。浏览器真实输入测试后提供截图，本次 UI 已获确认。
- 如需大改布局引擎、ViewHost、编辑器或文件格式，暂停并说明替代方案和维护成本。2026-12-14 已确认左侧泳道布局，PR 2 单独发版，目标版本 0.4.6。

## PR 3 验收范围

2026-12-14 · 在 0.4.6 的原位看板上补齐编辑、拖动、撤销和保存，目标版本 0.4.7。仅桌面。文件格式不变，布局偏好仍只在会话内，重开回到 Map。

- 单击卡片或子任务即选中，Shift 加选。选中存在 [ViewHost](view-host.md)，Delete、复制、剪切、Duplicate、撤销重做都作用于卡片。方向键和 Tab 不进入卡片。从全文件 Board 切回时，卡片若在原位看板中可见则保持选中。
- 双击、Enter 或 F2 打开笔记编辑器。首行是标题，其余是 Node note，卡片显示前三行。Esc 或点击别处保存，空内容不保存。编辑器浮在看板上方并跟随缩放，保存后看板才重新测量。
- 每格底部的 + 新增卡片。泳道行的新卡是该泳道的子 Node，Direct tasks 行的新卡是看板 Node 的子 Node，状态取所在列。
- 拖到另一列改状态，拖到另一行把整个分支移到该行的 Node 下。同格内拖动只写排序 rank，导图顺序不变。Esc 取消，只能在同一块板内拖。
- 有子任务的卡片状态由子任务汇总，不能拖到别的列，只能换到别的泳道。显示泳道时它也不能拖进 Direct tasks，否则会变成新泳道。手动覆盖留给 PR 4。子任务可选中和编辑，不能单独拖出。
- 右键卡片出卡片菜单，条目与导图共用。右键看板其他位置仍是看板 Node 的菜单。
- 每次操作是一次 `ViewHost.change`，对应一次撤销并立即保存。关闭文件时先保存正在输入的卡片。
- 没有直属任务时不显示 Direct tasks 行，此时不能把卡片拖成直属任务，可在导图中添加。
- 漂移按文末标准验证：1× 和 1.5×、根在屏内外，新增、编辑、改状态、换泳道、删除及各自的撤销重做（`smoke/local-cards.mjs`）。

## PR 4 验收范围

2026-12-14 · 在 0.4.7 的原位看板上加入 Reference、手动状态（含回到 Auto）和 Progress，目标版本 0.4.8。文件格式不变（`formaTask` 增加可选字段 `kind` 与 `manual`），旧版本保存时保留这两个字段。全文件 Board 共用同一套规则。

- **Reference**：Node 的 `formaTask.kind = "reference"`。它不是卡片，不进泳道，不计数，它下面的整条分支也一样。原有 status、rank、done 保留，改回任务时恢复。
- **Reference 的显示**：挂在看板标题下、泳道标题下、卡片底部的折叠行「Reference (n)」，n 为该层直接的 Reference 数。展开后是纯文字大纲，没有状态和拖动。折叠状态只在会话内记住。
- **手动状态**：有子任务的 Node 的 `formaTask.manual`。把它的卡片拖到别的列，或在状态菜单选择，即设为手动。没有这个字段即 Auto。Auto 读直接子任务显示的状态（子 Node 显示它自己的状态，手动也算在内）。「回到自动」删除该字段。
- **Progress**：直接子任务中显示为完成的数 / 直接子任务总数（不含 Reference，隐藏任务仍计入）。没有子任务时不显示。显示在父卡片和泳道标题上。
- **菜单**：Status 对有子任务的 Node 同样可用，并多一项 Auto；Reference 是一个勾选项。导图上 Reference Node 显示灰色「Ref」标记，其下的 Node 不显示状态徽章。
- **撤销**：每次改动（设为 Reference、改回任务、设手动、回到 Auto）是一次 `ViewHost.change`。
- **旧文件**：没有这两个字段的文件，显示与 0.4.7 相同。两个字段不被删除，0.4.7 及更早版本保存时保留它们（测试覆盖）。
- **不在本 PR**：完全隐藏 Reference 的开关与显示偏好持久化（PR 5）、Note Box 往返（PR 6）、手机版原位看板、多行标题写回问题。

- **0.4.9 修正**：Node 失去全部子任务时（删除、移走或设为 Reference），把它当时显示的状态写成自己的 status，并删除 `manual`，卡片留在原来的列。Node 得到第一个子任务时也删除残留的 `manual`。这一步在同一次 `ViewHost.change` 里完成（`settleTasks`），撤销一次恢复原样。卡片标题有多行时，编辑不再把后面的行移进 note（`writeCard`）。测试：`src/board/settle.test.ts`、`src/board/cards.test.ts`、`smoke/local-cards.mjs` 的「a card that loses its tasks keeps its column」。

- **0.4.10 修正**：卡片行里的 Manual 标记不再压住 Progress（样式被 `.fk-line button` 覆盖）。子任务的圆点是勾选框：点一下在 Done 和 Backlog 之间切换，Done 显示绿色对勾、文字变淡，一次点击是一次撤销，不改选中。WIP 仍用右键 Status。自己还有子任务的子任务没有可点的圆点（状态来自它的子任务）。点文字仍是选中和编辑。

验收测试（先失败再实现）：`src/board/reference.test.ts`（规则、投影、拖动设手动、徽章、Progress、保存重开、旧字段保留）；`smoke/local-cards.mjs` 的「reference, manual status and progress」（右键设 Reference、折叠行展开、撤销重做、父卡片拖动设手动、Manual 标记回到 Auto、1× 与 1.5× 视口稳定）。

## 架构核对与边界

符合共享数据、独立视图和混合 Forma space 的方向。界面用 Node，代码和文件用 topic。下表记录 PR 1 前的静态核对（b828c1e），用于说明设计原因。实现进度以合并记录为准。

| 现状 | 对实现的影响 |
|---|---|
| [view.ts](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/view.ts) 按全局 active 分派编辑和命令，[BoardView](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/board/view.ts) 读取首张 sheet 的根 | 局部渲染需接收范围 ID 和容器。按焦点分派编辑、菜单和拖动。切换对象先结束当前编辑，避免多个板抢同一个编辑回调。 |
| [cards.ts](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/board/cards.ts) 按根的直接子级建泳道，只收下层叶子。新增、移动也依赖 lanes | 单纯替换根会漏掉 Contact Dr J。提取共享的只读计算，支持直属任务区和无泳道；新增和拖放按真实父 ID 校验。直属任务区不写入虚构父节点。 |
| [model.ts](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/board/model.ts) 从叶子汇总，忽略父级自身状态。hidden 仅控制显示 | 保留已有 status、rank、done 和优先级 1–3。不能把 hidden 当 Reference，也不能把过去的叶子状态自动当作父级手动覆盖。新语义须单独评估。 |
| [ViewHost](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/viewhost.ts) 的 change 记录 sheets 快照、选中、重绘和保存，撤销会替换 sheets | 每次重绘按 ID 重新查找。拖列只改状态和排序，跨泳道移动整棵子树，禁止移入自身后代。先验证再写，合并为一次撤销。沿用共享菜单、剪贴板和笔记编辑器，Enter 换行。 |
| [layout.ts](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/layout.ts) 计算树布局，浮动对象有独立锚点 | 将看板作为一次测量的整体参与布局，保留真实子树。仅经统一尺寸与视口接口更新。若缺少接口，先评估，禁止直接写偏移、缩放或坐标补偿。 |
| [convert.ts](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/note/convert.ts) 的 turnIntoNote 会删除子树，[formaSrc](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/note/source.ts) 保存来源信息 | 不能直接调用现有转换来切换显示。重复文本、改名、重排后仍需稳定 ID，表格、附件、格式和原文须可恢复。先用样例验证，失败就暂停笔记转换。 |

### 保存与冲突

- [xmind.ts](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/obsidian-plugin/src/xmind.ts) 保存 sheets 到 content.json，能保留未知字段。可写入不代表旧版理解新语义。PR 2 仅按打开的文件与 topic ID 在会话中记住显示模式、泳道和展开状态。切换本身不写文件、不占内容撤销。重开回 Map，任务编辑仍保存。局部卡片编辑和拖动留给 PR 3。
- Reference、手动状态覆盖、持久化泳道和显示模式目前没有完整的存储约定。即便添加可选字段也属于数据约定变化。先验证旧文件、保存重开、复制、撤销和旧版往返，再决定是否扩展。不得静默迁移或覆盖 .xmind。
- [原 Kanban 设计](https://github.com/wander-yd/forma/blob/b828c1e545f760d8892c946b342e96cff3829ac3/docs/design/kanban.md) 与产品决策规定全文件板按叶子收卡，浮动笔记需显式加入。局部板需要父卡和直属任务。建议共享计算和操作，保留两种范围规则。若统一收录，旧板会出现额外卡片，须先确认。局部转换不自动加入全文件板。
- 现有笔记转换要求 Back to note 恢复原文。拆卡后自由编辑可能同时改变结构与排版。未证明无损前，保留原转换命令，暂停新的双向编辑。需要大改编辑器、ViewHost 或格式时先停下说明。

## 建议 PR 顺序

| PR | 单一交付与验收 |
|---|---|
| 1 · 共用范围计算 | 先锁定全文件板行为，再测试平铺、混合、单叶、折叠和浮动分支。无写入，无可见变化。 |
| 2 · 原位显示 | 先支持已有导图分支。原位切换、自动与手动分组、直属任务、嵌套展开。验证两块板共存、父连接、焦点和切回布局。 |
| 3 · 局部操作 | 共用编辑、选中和菜单。验证新增、拖列、跨泳道、撤销重做和保存重开。到此为建议 MVP。 |
| 4 · 任务语义（0.4.8） | 先确认存储约定，再分别交付 Reference、手动覆盖与进度。覆盖旧 hidden、父级旧状态、零任务和多层汇总。 |
| 5 · 显示选项 | 分批验证独立子卡、手动提升泳道、重排和偏好持久化。避免重复计数与多个范围争用同一 rank。规格（提案，待回答）：[kanban-display-options.md](kanban-display-options.md)。 |
| 6 · Note Box | 先验证往返与身份，再决定拆卡编辑。覆盖空行、重复行、列表、标题、表格、附件及编辑后撤销。 |

全文件入口持续回归。跨文件、Sprint、WIP 上限不在本轮范围。手机竖屏查看与触控按仓库规则单独验证，不在桌面原型阶段承诺发布。

每项先看到失败测试再实现。遵守 [viewport-drift.md](viewport-drift.md)，在 1× 和 1.5×、根在屏内外时，比较切换、编辑、拖放和撤销前后及 450 ms 后的视口与独立参照物，误差小于 1 px。验证实际内容变化。代码 PR 经类型检查、单测、构建、真实输入 smoke 和独立审查后再给合并卡片。
