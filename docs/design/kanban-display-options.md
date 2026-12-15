# 原位看板：显示选项与评审遗留问题（PR 5 规格）

状态：**Andrew 已回答全部 13 个问题（2026-12-14）**，结论见下节「已确认的决定」。仍然只是规格，没有代码。每个 PR 开工前还需要单独的计划和 go。

上游：[kanban-per-object.md](kanban-per-object.md) 的决定 4、7、8、9 和「建议 PR 顺序」第 5 行。相关：[全文件 Board](kanban.md)、[ViewHost](view-host.md)、[viewport-drift.md](viewport-drift.md)、[glossary.md](../glossary.md)。Note Box 往返（PR 6）在另一份规格里，本文不涉及。

## 已确认的决定（2026-12-14，Andrew 在卡片上逐条选择）

下面的决定优先。正文已按这些决定改过；末尾的问题列表保留为记录。

| # | 问题 | 结论 |
|---|---|---|
| 1 | PR 5 拆分 | 拆成 5a、5b、5c，按顺序。 |
| 2 | 显示选项存哪里 | 看板 Node 自己的 `formaKanban` 字段，只写非默认值。 |
| 3 | 改显示选项是否算一步撤销并保存 | 算。 |
| 4 | 「这个 Node 是看板」是否存进文件 | **存**，重开仍是看板。建议字段 `formaKanban.open = true`（字段名在 5b 的计划里确认）。注意：手机版还画不出原位看板，手机打开时这一块可能空白或被挡住；手机版之前必须先处理。 |
| 5 | Next Level 的含义 | **删掉 Next Level 按钮**，只留 Auto 和 None。 |
| 6 | 单个 Node 手动提升为泳道或显示为卡片 | 要，一个个手动设，存在 `formaTask.lane`，只影响该 Node。 |
| 7 | 独立子卡显示几层 | 所有层级，父名放卡片底部。 |
| 8 | 子卡能否跨行拖 | **可以跨行搬走**，会真的改树，撤销要能恢复。 |
| 9 | 隐藏 Reference 的范围 | 只用在这块原位看板；全文件 Board 不加。 |
| 10 | Reference 节点的 Turn into Kanban | **直接不显示**，快捷路径也拒绝。 |
| 11 | 泳道标题要加的功能 | 全部加：状态圆点、Manual 标记（可回 Auto）、右键 Status / Reference / Show as card。 |
| 12 | 全文件 Board 的不一致 | 三项都修：加 Reference 菜单项和 Reference 行，Move to 去掉 Reference，泳道数字按画出的叶子卡片算。 |
| 13 | 界面用词 | 按建议：glossary 加 Lane（泳道）；新增界面词只有 Display、Subtasks（Inside / Cards）、Reference（Show / Hide）、Make lane、Show as card。 |

前置状态：PR 71（0.4.10）已合并，5a 不再需要等待，开工前从最新 `main` 变基。

## 要解决什么

1. 子任务可以切换成独立卡（决定 8），不改树。
2. 手动把一个直属任务提升为泳道，或把泳道改回直属任务（决定 9）。
3. 泳道 Auto / None / Next Level 的含义要说清楚（现状见下，Auto 与 Next Level 其实一样）。
4. 完全隐藏 Reference（决定 6）。
5. 看板的显示选项存进文件，不破坏 `.forma`（现在只存在会话里，重开回到 Map）。
6. 修 0.4.8 评审留下的三项：Reference 不能变成看板、泳道的手动状态要有 Manual 标记、全文件 Board 与原位看板的不一致。

## 现状核对（已对照 e4c6388 的代码）

| 项 | 现状 | 来源 |
|---|---|---|
| Auto 与 Next Level | 行为完全相同。只有 `none` 被区分，其余都是「有子任务的直属 Node 成泳道，叶子进 Direct tasks」。测试还写明 `objectBoard(…,'next')` 等于 Auto 的结果。 | `board/projection.ts:56`，`projection.test.ts:52-53` |
| 显示偏好 | 泳道模式、子任务展开、Reference 展开都在内存里，按看板 Node 的 ID 记。`reset()` 在换文件时清空。重开文件回到 Map。 | `mapview/localboards.ts` 的 `Preference`、`reset()` |
| 子任务 | 卡片里只显示下一层，逐层展开。子任务不能单独拖，不能单独设泳道。 | `localboards.ts` 的 `task()`、`press()` |
| Reference | 看板标题下、泳道标题下、卡片下各有一行折叠的「Reference (n)」，没有隐藏开关。 | `localboards.ts` 的 `references()` |
| 已有字段 | 可选字段只有 `formaTask.kind / manual / rank / done / hidden / week`。没有泳道标记，也没有看板本身的设置。未知字段原样保存，旧版不会丢。 | `board/model.ts`、`xmind.ts` |
| 粘贴 | 粘贴和复制会给每个 Node 生成新 ID。 | `paste.ts:81` |
| 历史 | `ViewHost.change` 记录整份 sheets 的快照，撤销替换 sheets，并立即保存。 | `viewhost.ts:230-249` |

## 评审遗留三项（0.4.8）

### 3. Reference Node 仍可 Turn into Kanban

Node 菜单对任何选中的单个 Node 都给「Turn into Kanban」，`localAction` 只检查有没有这个盒子，`objectBoard` 也不看范围自己是不是 Reference。结果：一个 Reference Node 能变成看板，里面的任务被当成卡片，和「Reference 不是任务、其下也不算」冲突。

提案：

- Reference Node 和 Reference 之下的 Node，菜单不显示 Turn into Kanban。快捷路径（命令、`LocalBoards.toggle`）也要拒绝，不能只靠菜单。
- 把一个 Node 设为 Reference 时，关闭它自己的看板，以及它之下已打开的看板（会话状态，不写文件，撤销不会重开）。
- 已经打开的父看板仍然跳过 Reference 子 Node，不变。

### 4. 泳道的手动状态没有 Manual 标记

泳道标题只有名字、Progress 和 Reference 行。泳道的 Node 在导图里可以设手动状态，但看板上既不显示状态，也没有「回到 Auto」。子任务行同理：圆点显示状态，没有 Manual 标记。

提案：

- 泳道标题增加状态圆点，位置在名字前，规则和卡片一致（`rolledStatus`）。泳道有手动状态时，在 Progress 旁显示和卡片一样的 Manual 标记，点它回到 Auto，一次撤销。
- 右键泳道标题出一个小菜单：Status（含 Auto）、Reference、Show as card（见下）。这样泳道也能在看板里设状态。
- 子任务行的 Manual 标记和圆点点击已由 PR 71（0.4.10）合并，本 PR 不重复做。

### 5. 全文件 Board 与原位看板的不一致

| # | 全文件 Board 现状 | 原位看板 | 提案 |
|---|---|---|---|
| a | 卡片菜单没有 Reference 项（`board/view.ts` 的 `menu()` 只用 Status、Priority） | 有 Reference 项 | 全文件 Board 加上同一个 `referenceItem`。设成 Reference 后卡片离开看板，可撤销。它在泳道直属时出现在泳道的 Reference 行里；在内层父 Node 下时，全文件 Board 不画内层父 Node，所以看板上看不到，导图里仍在。 |
| b | 「Move to」列出所有一层 Node，包括 Reference。选了它什么也不发生（`lanes()` 过滤了 Reference，`moveCard` 找不到目的地，返回 null） | 不涉及 | 菜单里只列真正的泳道。先写失败测试。 |
| c | Reference 行只出现在泳道标题下。看板整体和卡片下没有；而叶子卡片可以有 Reference 子 Node | 三处都有 | 两个看板共用同一个渲染函数。全文件加上卡片下和整板的 Reference 行。 |
| d | 泳道的状态和 Progress 用 `rolledStatus(area)` 与直属子任务，计入内层手动父 Node；而卡片按叶子收，不看内层父 Node 的手动状态。同一泳道可以显示「Done 1/1」，卡片却是两张 Backlog。 | 卡片就是直属子任务，数字与卡片一致 | 全文件泳道的 Progress 和状态按它显示的叶子卡片算；泳道自己的手动状态仍然生效。内层父 Node 的手动状态在这里不计。 |
| e | 泳道状态是文字「WIP」，没有 Manual 标记 | 见第 4 项 | 复用第 4 项的泳道标题。 |

两个看板的「什么算卡片」仍然不同，这是 [per-object 文档](kanban-per-object.md) 里保留的两种范围规则：全文件按叶子，原位按直属子任务。本 PR 不统一它，只让同一泳道的数字和画面对得上。

## 显示选项

### 存什么、存在哪里（提案）

一个看板有三类选项。它们都是**显示**，不是任务数据。

| 选项 | 取值 | 默认 | 存在 |
|---|---|---|---|
| Lanes | Auto / None | Auto | 看板 Node 的 `formaKanban.lanes` |
| 这个 Node 是看板 | 是 / 否 | 否 | 看板 Node 的 `formaKanban.open`（建议名） |
| Subtasks | Inside / Cards | Inside | 看板 Node 的 `formaKanban.subtasks` |
| Reference | Show / Hide | Show | 看板 Node 的 `formaKanban.reference` |
| 某个 Node 是泳道还是卡片 | lane / card / 按规则 | 按规则 | 该 Node 的 `formaTask.lane`（`true`、`false`，没有字段就是按规则） |

- `formaKanban` 是**看板 Node 自己**的可选字段，只写不是默认的值；全部是默认时整个字段删掉，所以没碰过的文件和今天一模一样。它不叫 `formaBoard`，因为 [旧设计](kanban.md) 把那个名字留给 sheet 级的全文件 Board 设置。
- 泳道标记放在**被提升的那个 Node** 上，不放在看板 Node 的 ID 列表里。原因：粘贴和复制会换 ID，ID 列表会断；Node 自己带标记，复制、移动、Duplicate 都跟着走。看板 Node 的设置同理跟着该 Node 走。
- `formaTask.lane` 只在它的父级是已展开的看板且 Lanes 不是 None 时才起作用，否则不动。不会在别处产生可见影响。
- 不存的：展开子任务、展开 Reference、泳道和卡片的拖动位置。它们仍只在会话里，因为每点一下就写文件会让保存和同步变得吵，而且撤销一次要回退一次点击。
- 「这个 Node 现在是看板」**要存**（决定 4），重开文件仍是看板，这改掉了 PR 2「重开回到 Map」的约定。Turn into Kanban 和 Turn into Mind Map 因此各是一次 `ViewHost.change`。已知风险：手机还画不了原位看板。5b 必须定下手机读到这个字段时怎么办（建议：手机忽略它，按普通导图画），并有测试。
- 读取时，值不认识或字段损坏，就当没有，不报错（和 `taskOf` 一样）。
- `forma.json` 版本保持 1。新字段只是新增；旧版保存时保留它们，要有一条旧版往返测试（像 PR 4 那样）。

### 一次切换算什么

提案：改任何一个显示选项，都是一次 `ViewHost.change`，即一步撤销，立即保存。

原因：历史是整份 sheets 的快照。如果切换不进历史，「撤销」一个更早的编辑会把显示选项悄悄回退到那时的值。作为一步撤销，顺序始终讲得通。代价是：为了看一下不同的显示，文件会被改动并保存，也会清掉重做栈。

### Lanes：Auto / None

Next Level 按钮删掉（决定 5），因为它和 Auto 的行为一样。剩两个值：

| 值 | 一个直属子 Node（非 Reference）什么时候是泳道 |
|---|---|
| Auto | 它有子任务（和今天一样）。平铺清单没有泳道。 |
| None | 永不。所有直属子 Node 都是卡片，子任务看 Subtasks 选项。泳道标记被忽略（保留在文件里，切回后再生效）。 |

代码里的 `'next'` 值和它的测试、smoke 步骤在 5b 一起删除。[kanban-per-object.md](kanban-per-object.md) 决定 4 里的「None / Next Level」随 5b 的 PR 改为「Auto / None」。

### 提升为泳道，改回卡片（决定 9）

- **Make lane**：卡片菜单项，对 Direct tasks 里的任务可用。它写 `formaTask.lane = true`。叶子变成一条没有卡片的泳道，它自己的状态圆点保留在泳道标题上；加了第一张卡后，它成为有子任务的 Node，自己的状态由子任务汇总（手动状态按 0.4.9 的规则清理）。
- **Show as card**：泳道标题右键菜单项，写 `formaTask.lane = false`。这个 Node 作为一张有子任务的卡片留在 Direct tasks，子任务在卡片里。再选一次 Make lane 回来。两个菜单项都只在结果和「按规则」不同时才写字段；相同时删除字段，不留多余的 `true` 或 `false`。
- 优先顺序：Lanes = None 最高，然后是 Node 自己的标记，最后是 Auto 的规则。
- 这条也让 PR 3 的限制变得合理：以前「有子任务的卡片不能拖进 Direct tasks，否则变成新泳道」。拖放仍保持不变（不改拖动语义），要放进 Direct tasks，用 Show as card。

### Subtasks：独立子卡（决定 8）

> **5c-1 已做（2026-12-14，#106 已合并）：** Display 面板有 Subtasks（Inside / Cards），存在 `formaKanban.subtasks`（只写 `cards`）。Cards 时所有层级的子任务各是一张卡，父卡不再列出它们；卡底显示 `↳ 父名`，悬停是完整路径；子卡可以换列（设自己的状态，父级自动汇总）和同格排序（只写 rank）。此时开着 Cards 的看板里，On cards 的 Subtasks 开关不显示。**5c-2（2026-12-14，#108）：** 子卡可以拖到别的行：整个分支（连同它自己的子任务）搬到那一行的 Node 下，取放下的那一列的状态，一步撤销。原来的父级按 0.4.9 的规则处理。带子任务的子卡和普通卡一样，不能放进 Direct tasks（会变成泳道）。

Subtasks = Cards 时：

- 每个子任务（所有层级，除 Reference）也成为一张卡，按自己的状态放进列，卡片底部显示父名（沿用 `Card.path`，完整路径放在 tooltip 里）。
- 父卡仍在原处，显示它汇总的状态和 `1/2` 进度，不再在卡里画子任务。
- 不改树，不写数据。统计不重复：Progress 永远是直属子任务的 done / 总数，不随切换变化；列头的数字是该列画出来的卡片数，所以会随切换变化（例子见下）。
- 排序：同一格里按 `rank`，没有 rank 的按深度优先的树序，所以子任务紧跟父卡的位置。不新增 rank 字段；同一个 Node 同时只在一块板的一个模式里画，没有争用。
- 拖动：子卡可以换列（设自己的状态，父级自动汇总）和同格排序。子卡也可以拖到别的行（决定 8）：它连同自己的分支移到那一行的 Node 之下（泳道的 Node，或 Direct tasks 行对应的看板 Node），和 PR 3 里父卡换行的规则相同，一步撤销。原来的父级按 0.4.9 的规则处理（失去全部子任务时保留当时显示的状态）。
- 选中、编辑、复制、删除对子卡和对卡片一样。

验收数据沿用 [kanban-per-object.md](kanban-per-object.md) 的 Research Project：Literature Review 泳道里，Inside 时 Backlog 有 Read papers，WIP 有 Search papers 1/2；Cards 时 Backlog 多出 PsycINFO（Search papers），Done 多出 Scopus（Search papers），列头的数字变为 2、1、1。拖 PsycINFO 到 Done 后 Search papers 自动完成。

## 简单示意

看板标题。Lanes 是两段按钮（Auto、None），其余选项放进一个 Display 面板，标题里不新增更多按钮。

```
┌──────────────────────────────────────────────────────────────────────┐
│ Research Project   [Auto|None]              [Display ▾]  [Mind Map]  │
│                                       ┌───────────────────────┐      │
│                                       │ Subtasks  (•) Inside  │      │
│                                       │           ( ) Cards   │      │
│                                       │ Reference (•) Show    │      │
│                                       │           ( ) Hide    │      │
│                                       └───────────────────────┘      │
│ ▸ Reference (1)                                                      │
├──────────────────┬──────────────────┬──────────────┬─────────────────┤
│                  │ ○ Backlog   1    │ ◐ WIP    1   │ ● Done     0    │
├──────────────────┼──────────────────┼──────────────┼─────────────────┤
│ ◐ Literature     │ Read papers      │ Search papers│                 │
│   Review   1/2   │                  │   1/2   ▸    │                 │
│   ▸ Reference(1) │ [+]              │ [+]          │ [+]             │
├──────────────────┼──────────────────┼──────────────┼─────────────────┤
│ ● Reports  Manual│ …                                                 │
│   0/2            │                                                   │
├──────────────────┼──────────────────┬──────────────┬─────────────────┤
│ Direct tasks     │ Contact Dr J     │              │                 │
└──────────────────┴──────────────────┴──────────────┴─────────────────┘
```

泳道标题右键：`Status ▸ Backlog / WIP / Done / Auto`、`Reference`、`Show as card`。卡片右键增加 `Make lane`（只在 Direct tasks 里的任务上）。泳道标题前的圆点和「Manual」是本 PR 新增的，其余沿用现有界面。

## 建议拆分

规则 5 要求一个关注点一个 PR。建议三步，顺序不要变（5b 的存储是 5c 的前提）：

| PR | 内容 | 验收（先写失败测试） | 建议模型 |
|---|---|---|---|
| 5a · 评审遗留 | 第 3、4、5 项：Reference 不能成看板；泳道状态和 Manual 标记、右键菜单；全文件 Board 的 Reference 项、Move to、Reference 行、泳道汇总。 | `reference.test.ts` 补：Reference 不可转换、设 Reference 关闭看板；全文件 `Move to` 不含 Reference；泳道数字与卡片一致；smoke 里泳道 Manual 回到 Auto。 | Sonnet high |
| 5b · 显示选项与存储 | `formaKanban`（含「是看板」）、`formaTask.lane`、删除 Next Level、Make lane / Show as card、Reference 隐藏、Display 面板。 | 读写测试（默认不写、损坏当没有、旧版往返保留、复制后跟随）；每次切换一步撤销、保存重开后还在；1× 和 1.5×、根在屏内外、切换前后视口误差小于 1 px。 | Opus high（文件约定） |
| 5c · 独立子卡 | Subtasks = Cards 及其拖动、排序。 | 验收数据表（上节）；列头数与 Progress；子卡换列后父级汇总；跨行拖动搬动分支并可撤销；撤销重做；`smoke/local-subtasks.mjs` 真实鼠标。 | Sonnet high |

每个 PR 单独发版，版本号在合并前重新核对（`main` 当前为 0.4.10，PR 71 已合并；PR 73 可能发 0.4.11，以合并时的最新 `main` 为准）。5a 开工前从最新 `main` 变基，不再需要等待。

边界：

- 只做桌面。手机竖屏的原位看板还没有，显示选项是文件数据，将来手机读取同一份，但本 PR 不做手机界面。按仓库规则这是已知缺口，已告知 Andrew。
- 全文件 Board 只在第 5 项里改动，不加显示选项（它的 sheet 级设置另议）。
- 不改布局引擎、ViewHost、编辑器或文件格式版本；如果发现必须改，暂停并说明。
- 与 PR 6（Note Box 往返）：如果它也要在看板 Node 上存东西，先和 `formaKanban` 对齐。

## 问题记录（已全部回答，结论见开头的表）

以下是提问时的原文和当时的建议，仅作记录。第 4、5、8 条的结论和建议不同。

1. **拆成 5a / 5b / 5c 三个 PR 吗？** 建议：拆，按这个顺序。理由：5a 是小修，可以快速发版；5b 动了文件约定，单独审；5c 依赖 5b。
2. **显示选项存在哪里？** 建议：看板 Node 的 `formaKanban`，泳道标记在被提升的 Node 的 `formaTask.lane`。备选：全部放在 sheet 级，用 ID 对应，粘贴或复制后会断，不推荐。
3. **改一个显示选项算一步撤销并保存文件吗？** 建议：算。备选：保存但不进历史，会让撤销更早的编辑时悄悄回退显示选项。
4. **「这个 Node 是看板」要不要存？** 建议：不存，重开仍回到 Map，只记住显示选项。理由：手机还画不了原位看板。
5. **Next Level 的含义。** 建议：有任何子 Node（含只有 Reference）就是泳道，叶子仍是卡片。备选：删掉这个按钮，只留 Auto 和 None。
6. **要不要「把单个 Node 提升为泳道 / 显示为卡片」，用 `formaTask.lane` 存？** 建议：要。提升后的叶子，它自己的状态保留在泳道标题上。备选：本轮不做，只靠 Lanes 三个值。
7. **独立子卡显示所有层级，还是只显示下一层？** 建议：所有层级，父名放卡片底部，完整路径放 tooltip。备选：只下一层，更简单，但深层任务不显示。
8. **独立子卡可以怎么拖？** 建议：可换列和同格排序，不可跨行（避免悄悄搬出父级）。列头数字是画出来的卡片数，Progress 不随切换变。备选：允许跨行并真的搬动，需要再确认。
9. **隐藏 Reference 的范围。** 建议：只对这块原位看板，隐藏标题、泳道和卡片下所有的「Reference (n)」行，导图上的 Ref 标记不受影响。全文件 Board 本 PR 不加这个开关。
10. **评审第 3 项：** Reference Node 菜单里不显示 Turn into Kanban（建议），设为 Reference 时关闭它和它之下的看板。备选：显示但置灰。
11. **评审第 4 项：** 泳道标题加状态圆点、Manual 标记、右键 Status / Reference / Show as card，全文件 Board 复用同一个标题。建议：全部做。
12. **评审第 5 项：** 全文件 Board 加 Reference 菜单项和整板、卡片下的 Reference 行，Move to 去掉 Reference，泳道数字按画出来的叶子卡片算。建议：三项都做。备选：泳道数字改成计入内层手动父 Node，需要改卡片的范围规则，不推荐。
13. **用词。** 建议：把 Lane 加进 glossary（看板里的一行）；新增文字只有 Display、Subtasks（Inside / Cards）、Reference（Show / Hide）、Make lane、Show as card。UI 不出现 topic、canvas、Category。
