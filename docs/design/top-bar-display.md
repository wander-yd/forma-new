# 顶栏跟着层走 + Display 面板（Hide Done、筛选）

**状态：已决定 2026-12-20。TB1（顶栏一行、层级行、没有 ↑）、HD1（藏的计算）、HD2（Display 面板、“✓ N”小标、角落提示）已经做了，见 decisions.md；HD3（筛选）也做了。** 主人定了：Hide Done 的规则（第 5 节）、第一层 = 文件最上面的东西、层级行跟着层走、路径从 ⌂ 开始不画上面的文件、电脑和手机都没有 ↑、筛选和 Hide Done 一样藏起来（第 9 节）。

**词：层级行**（英文 Level row，代码里还叫 tabs）= 路径后面那一排 Node 按钮。主人说叫“标签”会和 Tag（标签）、筛选搞混，所以这份文档和以后的界面都不叫它“标签”。“标签页”只指 Obsidian 的标签页（tab）。每一步做之前照常要 go（或主人给整串的 go）。

> 仓库里的这份是正本。相关：[path-bar.md](path-bar.md)（一条路径栏，PB1/PB2）、[outline-view.md](outline-view.md)（O1 分支按钮、只看一个分支）、[map-levels.md](map-levels.md)（门）、[page-tree.md](page-tree.md)（右边的页面列表）、[search.md](search.md) 和 [search-filters-research.md](search-filters-research.md)（搜索的状态 / 优先级 / 标签筛选）、[kanban-display-options.md](kanban-display-options.md)（看板自己的 Display）。

## 1. 主人说的（2026-12-20）

1. **层级行没跟着层走。** 进了 Bug-Archieved，上面那排按钮（All | sure modules | potential modules | Bug-Archieved | Agent communication）还是第一层的分支：“明明已经进下一层了却还在显示第一层的其他 node”。
2. **想要 Todoist 那样的 Display 面板**，放在这一栏的右边：最想要的是 **Hide Done**（很多 Done 的 Node，想暂时藏起来，不删），再加按状态 / 优先级 / 标签筛选，以后也许排序、分组。
3. **文件路径还要显示吗？** 右边的页面列表（PT）已经看得到文件在哪里（当前页加粗），Obsidian 自己的标题栏也显示文件夹路径（`1 Todo / Forma / Vibe Coding / Modules`）。左上角的路径是不是只显示这个文件里面的？
4. **↑ 按钮碍事**：Obsidian 左上角已经有返回（←）。

约束：decisions.md 2026-12-18 定了**只有一条路径栏，不要第二排**；同一天还写了“分支按钮（branch tabs）保持原样”。这次主人改的就是这一句，所以第 9 节要他选。

## 2. 现在的代码是怎样的（看过）

| 东西 | 在哪里 | 现在怎样 |
|---|---|---|
| 分支按钮（今天的层级行） | `mapview/branchtabs.ts` 画，`space/focus.ts` 的 `focusBar` 算 | **永远**是 All + 中心 Node 的主分支 + Floating；不管看到第几层，亮的是你所在的那个主分支。所以一进第二层，这一排就和你在的地方对不上——主人看到的就是这个 |
| 路径 | `space/pathbar.ts` 的 `pathSteps` | 门上面的文件（`kind: 'file'`）、中心 Node、Floating、再往下的 Node。电脑上和分支按钮挤在同一行（按钮在左，路径在右）；手机上按钮一行、路径一行（`fn-ftabs-phone` 换行） |
| › 下拉 | `dropItems` / `mapview/pathmenu.ts` | 每段后面列“这里面有什么”：中心 Node 后面是主分支和 Floating，Node 后面是子 Node，超过 10 项有筛选框 |
| ↑ / Alt+↑ | `levelUp`、`space/where.ts` | 只上一层；在文件最上面再按，回到从门进来的文件。手机长按 ↑ 列出往上每一层（含文件） |
| 只看一个分支 | `focusView` | 给排版一棵**裁过的副本**，文件不变。Hide Done 会用同一种做法 |
| Fold 的数字 | `layout.ts` 的 `hiddenChildren`、`fold.ts` 的 `foldCount` | 折起来的 Node 旁边有个数字。“N hidden”的小标照这个画 |
| 状态 | `board/model.ts`：Backlog / WIP / Done；`mapview/badge.ts` 画勾 | Done 有绿勾 |
| 筛选 | `search/chips.ts`、`search/match.ts` 的 `SearchFilter` | 搜索框已经能按标签、优先级、状态（含“不是”）筛。Display 的筛选用同一套判断，不再写一份 |
| 看板的 Display | in-place board 自己的面板（显示哪些字段、Compact） | 只管卡片怎么画。新的 Display 是**这个 Forma space 的**；看板里面的卡不受 Hide Done 影响（看板有 Done 那一列） |

## 3. 别的 App 怎么做（REA）

| App | 读到的 | 来源 |
|---|---|---|
| Todoist | 右上角 “Display” 按钮，按钮上显示开了几个选项（“Display: 1”）；面板里 Layout、Completed tasks 开关、Sort（Grouping、Sorting、Direction）、Filter（Assignee、Created、Priority、Label）、最下面 Reset all | 主人的截图（2026-12-20） |
| Dynalist | 文档右上角一个眼睛图标打开“视图筛选”，里面 Hide 就是“这个文档永远隐藏勾掉的项目”；设置里还有一个全局的默认（Show checked items），文档的设置盖过全局的 | [Hide checked items](https://help.dynalist.io/article/82-hide-checked-items)。勾掉的父项下面还有没勾的子项时怎样，官方没写 |
| Workflowy | 菜单栏里的勾号按钮，点一下藏起 / 显示完成的项目，“so they do not clutter your current view” | [Todos](https://community.workflowy.com/t/todos/1665)。父项完成、子项没完成怎样，没写 |
| XMind | 按标记、标签、任务筛选：“the remainder of the mind map becomes hidden”（剩下的都藏起来）；入口在 Navigation Panel（Ctrl+F）或右键标记 “Highlight Relevant Topics” | [Topic Filtering](https://xmind.com/user-guide/topic-filtering-new)。藏起来是淡掉还是拿掉，页面没说清楚 |
| MindManager | 社区里有人要“Find All + Show with Fade Non-Matching Topics”，说明它有“淡掉不符合的”这一种 | [MindManager 社区](https://community.mindmanager.com/topic/1302/vote/add/1)（只看到标题，没读到正文） |
| 文件管理器、VS Code、Notion（12-18 已查） | 路径一行；“这一层里有什么”在段旁边的下拉里；Notion 2026-04 起停在一段上列出同一层 | [path-bar.md](path-bar.md) 第 2 节 |

**“父 Node 是 Done、下面还有没做完的”**：上面几家的文档都没写。Forma 自己定（第 5 节规则 3）：留着、变灰，不然那条没做完的路就断了。

## 4. 推荐：一行顶栏

**电脑，一行，从左到右：**

`⌂ › 这个文件里面的路径（最后一段带 ▾） │ 层级行：这一层里面的 Node …… │ ☰ Display`

![电脑：顶栏跟着层走](top-bar-display/desktop-bar.png)

### 用你的文件走一遍

**Modules 页**（页上只有一个 Node “Modules”）：

1. 打开 Modules：栏里是 `⌂ │ Modules │ … Display`。层级行只有一个按钮 Modules。
2. 点 Modules：栏变成 `⌂ › Modules │ READ ME · Forma Space · Onenote · Mindmap · Daywheel · Kanban · +5 │ Display`，图只显示 Modules 这一枝。
3. 点 Kanban：栏变成 `⌂ › Modules › Kanban ▾ │ sprint view · add a search function · … │ Display`。点 “Kanban ▾” 列出同一层的 READ ME、Forma Space…，点一个就换过去。
4. 点 Display，开 Hide Done：Done 的 Node 藏起来，其他靠拢；左下角 “6 Done hidden · Show”，点 Show 全部回来。
5. 回去：点路径里的 “Modules” 回上一层，点 ⌂ 回整页；电脑上 Alt+↑ 也一样。

**Bug-Archieved 页**：打开时层级行是 sync bug、paste bug、notebox only one turn…；点 sync bug，层级行换成 phone、laptop，路径 `⌂ › sync bug`。

规则（1-4 主人 2026-12-20 定的）：

1. **路径只从这个文件开始**：Obsidian 顶上已经显示文件路径，右边的页面列表也看得到，所以门上面的文件**不再占段**。第一段是 **⌂**（这个文件的整页；文件名不再写一次），后面是点进去的 Node。
2. **没有 ↑ 按钮**（电脑和手机都没有）：点路径的段往上走（点 ⌂ 回整页）。电脑上 Alt+↑ 照旧只上一层，在文件最上面再按就回到从门进来的文件；回门那边也可以用 Obsidian 左上角的 ←（门在同一个标签页里打开文件，← 就回去）。手机上用 Obsidian 自己的返回。
3. **第一层 = 这个文件最上面的东西**：页上每个 Node（Modules 这一页现在只有一个 Node “Modules”，层级行就只有它；以后再加浮动 Node，它们排在同一层）；思维导图是中心 Node 和每个浮动的 Node。笔记框、看板、Sprint 框也是最上面的东西，按钮前面一个小图标；图片和文件不做按钮，在 ⌂ 的 › 清单里。所以思维导图的路径不再有 “Floating” 这一段：浮动的东西和中心 Node 同一层。
4. **层级行 = 你现在这一层里面有什么**：点 Modules，层级行换成它的下一层（READ ME、Forma Space、Onenote…），路径变成 `⌂ › Modules`；点 sync bug，换成 phone、laptop。点一个按钮 = 进那一层（路径多一段）。和 › 下拉列的是同一份（`dropItems`），只是摊开。没有 “All” 按钮：⌂ 就是整页。
5. **最后一段带 ▾**：列出“同一层还有什么”，当前的打勾（手机 PB2 已有的 `sameLevel`）。所以换到旁边的 Node 不用先上去再下来。前面每段后面的 › 照旧列“里面有什么”。在整页（只有 ⌂）时没有 ▾。
6. **层级行放不下**：放得下的照常显示，最后一个是 “+N”，点开就是 › 那份清单（有筛选框）。不换第二行。
7. **没有子 Node 的一层**（叶子）：层级行空着，栏里只剩路径和 Display。
8. **什么时候有这一栏**：文件里有东西就有（第一层至少一个按钮）。Display 开着选项时也一直显示，免得选项开着却看不到开关。
9. **Display 按钮**在最右边。开着几个选项，按钮上就显示数字（Todoist 的做法）。
10. **关掉分支按钮的命令**（今天有）留着：关掉以后层级行不画，路径和 Display 照旧。

**手机竖屏，一行 44 px：** `⌂（44 px，左边不动） │ 路径（左右划，最后一段永远看得见，带 ▾） │ ☰ Display（44 px，右边不动）`。

![手机：一行、点最后一段、Display](top-bar-display/phone.png)

- **层级行不放在这一行**（手机放不下两样会滑的东西）。点最后一段拉出清单：“里面有什么”（就是电脑上的层级行）和“同一层还有什么”——就是今天 PB2 的清单。所以今天手机上的**第二排按钮取消**，只剩一行，地图多出 44 px。
- 点 ☰：Display 从下面拉出来，48 px 一行；开着选项时按钮上一个小点。
- 没有 ↑：今天长按 ↑ 列出往上每一层的清单也不要了；点路径的段就是往上。⌂ 留在左边不随路径滑走，所以随时能回整页（示意图里手机的 ↑ 位置换成 ⌂）。
- 图标用 Obsidian 自带的 `sliders-horizontal`（示意图里画成 ☰），不和 Obsidian 的菜单键搞混。

## 5. Display 面板：Hide Done

![电脑：Modules › Kanban，Hide Done 前后](top-bar-display/desktop-display.png)

面板里（从上到下）：**Hide Done** 开关；**Filter**：Status、Priority、Tag；**Reset all**。右上角小字 “this tab only”。

Hide Done 的规则（**主人 2026-12-20 确认了 1-7**：Done 的父 Node 下面还有没做完的就留着变灰，只藏 Done 的叶子和整枝 Done 的分支；藏掉后其他 Node 靠拢；角落显示“N Done hidden”，点一下恢复；搜索跳到藏着的 Node 会显示它；只管这个标签页，不写进文件）：

1. **Done 的叶子**藏起来。
2. **整个分支都 Done**（这个 Node 和下面全部）：连分支一起藏。
3. **Done 但下面还有没做完的**：留着、变灰（字和框淡一半），下面没做完的照常显示，Done 的照规则 1、2 藏。理由：不然那条没做完的路就断了。
4. **藏起来的地方合拢**，像 Fold 一样，旁边的 Node 靠过来。做法和“只看一个分支”一样：给排版一棵裁过的副本（`focusView` 那种），**文件一点不变**。
5. **角落一个提示 “N Done hidden · Show”**（地图左下角，N = 一共藏了几个）：点 Show = 这个标签页的 Hide Done 关掉，全部恢复（主人确认的）。另外**父 Node 旁边一个小标 “✓ N”**（像 Fold 的数字），告诉你哪里藏了东西；点它只把这一处摊开（这个标签页里记住，关掉 Hide Done 再开就重新藏）。
6. **只管这个标签页，不写进文件**，和“只看一个分支”记在同一个地方（`space/where.ts`、标签页的状态）。重开 Obsidian 还在，另一个标签页、另一台设备不受影响，Syncthing 也不会因为切一下就传文件。
7. **搜索、链接跳到一个藏着的 Node**：它露出来（和它上面的路），小标数字减一，直到离开这个标签页或再切一次 Hide Done。
8. **选中的 Node 被藏了**（比如刚把它设成 Done）：它先不藏，等选中移到别处才藏，免得一点 Done 它就不见。藏的时候底部提示 “1 Done Node hidden · Show”。
9. **复制、剪切、拖动、删除一个分支**：藏着的 Node 也在里面（和折起来的子 Node 一样），提示里说“含 N 个藏着的”。
10. **看板、Sprint 框、笔记框不受影响**：看板有自己的 Done 列和自己的 Display；Sprint 框照旧。浮动的 Done Node 照规则藏。
11. **大纲面板（O2）和小地图（O6）**：跟着这个标签页藏（它们画的就是这个标签页看到的）；大纲里藏着的地方也有 “✓ N hidden” 一行。
12. **层级行和 › 清单**：藏着的 Node 不出现在层级行里；› 清单里照旧列出，灰色，点了就露出来并进去。

**2026-12-23 改（主人 go）：** Hide Done 和筛选现在按**文件**记在本机（不写进文件），重新打开文件还在，改名、移动跟着走；两个开着的标签页仍各看各的。上面第 6 条和 §10 第一条里的“只记在标签页”以此为准。面板右上角的字改成 “this device only”。

## 6. Display 面板：筛选

1. **Status**（Backlog / WIP / Done，可多选）、**Priority**（!1 !2 !3 / 没有，可多选）、**Tag**（列出用过的标签，可搜，可多选）。手机上每一项点进去是一页 48 px 的勾选清单。
2. 和搜索框的筛选**同一套判断**（`SearchFilter`、`search/match.ts`）：几个标签 = 都要有；同一类几个值 = 有其中一个就算。“不是”（如 -Done）先不放进面板，Hide Done 已经是最常用的那个“不是”。
3. **不符合的 Node 怎么显示**（主人 2026-12-20 选的）：和 Hide Done 一样，藏起来、合拢；符合的 Node 上面的路留着、变灰；角落的提示和 “✓ N” 小标照旧。
4. Display 上的数字 = 开着的项目数（Hide Done 算 1，每类筛选各算 1）。**Reset all** 全关。
5. 和 Hide Done 一样只管这个标签页、不写进文件。

![电脑：Modules 页只看 !1](top-bar-display/desktop-filter.png)

**先不做：** Sort 和 Grouping。思维导图的顺序是手排的，排了就是改文件，和“只是看”不合；看板已经有自己的分组。以后要的话放在大纲面板里做。Layout（List / Board / Calendar）也不放：Forma 的看板是图上的一个东西，日历是 Daywheel。

## 7. 和已定的事有没有冲突

| 已定的 | 这次 | 怎么合 |
|---|---|---|
| 12-18：只有一条路径栏，不要第二排 | 层级行和路径合成**一行**；手机上原来的第二行取消 | 合得上，比今天还少一行 |
| 12-18：分支按钮保持原样 | 层级行改成“这一层里面” | 主人 2026-12-20 改的就是这句 |
| 12-18：路径从门上面的文件开始；↑ 按钮；手机长按 ↑ | 文件不再占段；没有 ↑ 按钮（主人 2026-12-20） | Alt+↑ 的规则（只上一层，文件最上面再回上一个文件）不变；点路径的段往上 |
| 12-16 O1：Ctrl+; 只看一个分支 | 不变 | 路径和层级行照它画 |
| 搜索筛选（T3） | 共用判断 | 不重复写 |
| 看板 Display（12-14） | 同一个词，不同的东西 | 看板的管卡片；顶栏的管这个 Forma space。词表加一行说明 |

## 8. 步骤（每一步要 go，或主人给整串的 go）

都不碰保存、同步和 `.forma` 格式，所以 CI 绿、审查没问题就自己合并；看得到的改动由批量发版带出去。

| 步骤 | 做什么 | 模型 |
|---|---|---|
| TB1 | 顶栏一行（电脑 + 手机）：层级行 = 这一层里面，去掉 All，最后一段 ▾ 列同一层，“+N”；路径不画门上面的文件，第一段 ⌂，不再有 Floating 这一段，第一层 = 文件最上面的东西；去掉 ↑ 按钮（电脑和手机，长按清单也去掉；Alt+↑ 照旧）；手机取消第二行，⌂ 在左边不动；界面上这一排的提示和说明用 Level，不叫 tab 或“标签”。单元测试（`focus` / `pathbar` 算层级行和路径）+ smoke（点层级行进一层、▾、↑、手机只有一行） | Sonnet 5.5 high |
| HD1 | Hide Done 的计算和排版：哪些藏、哪些变灰、每处藏几个、裁过的树交给排版，和增量重画（I2-I4 的钥匙）合得上；只算，不加按钮。单元测试为主 | Opus 5.5 high（碰排版和增量重画） |
| HD2 | Display 按钮和面板（电脑弹出、手机底部拉出），Hide Done 开关，“✓ N hidden”小标和点开，选中时不藏，搜索跳过去露出，大纲跟着。smoke 用真鼠标和真触摸 | Sonnet 5.5 high |
| HD3 | 筛选 Status / Priority / Tag，Reset all，按钮上的数字；用搜索的判断 | Sonnet 5.5 high |

TB1 和 HD1 互不依赖，可以同时做；HD2 等 HD1；HD3 等 HD2。

## 9. 主人的选择（2026-12-20）

1. **进到一个分支以后，层级行显示什么？** 主人 2026-12-20 定了：**这一层里面的 Node**，点一个就再进一层，路径说明在哪里；文件路径交给 Obsidian 顶上，这一栏不画上面的文件。还要把这一排改个名字（不叫“标签”）：叫**层级行**。
2. **要不要 ↑ 按钮？** 主人 2026-12-20 选了：**电脑和手机都不要**。往上靠点路径的段（⌂ 回整页）；电脑 Alt+↑ 照旧；回门那边用 Obsidian 的 ←。
3. **筛选时，不符合的 Node 怎样？** 主人 2026-12-20 选了：**藏起来、合拢**，和 Hide Done 一样。

三个问题都答完了；Hide Done 的规则也已定（第 5 节）。

## 10. 偏离和小决定（没问主人，取了保守的做法）

- Hide Done 和筛选**只记在标签页**，不写进文件（Dynalist 能按文档存）：写进文件会让 Syncthing 每切一下就传文件，手机和电脑也会互相改来改去。以后要“这个文件默认 Hide Done”再加。
- 选中的 Node 设成 Done 以后**先不藏**，选中离开才藏（Todoist 是马上消失再给 Undo）：免得手上正在做的东西突然不见。
- “不是”筛选（-Done、-#tag）先不放进面板；搜索框里照旧有。
- 第一层的按钮里放笔记框、看板、Sprint 框（带小图标），不放图片和文件（它们在 ⌂ 的 › 清单里）：图片多了会把这一行挤满。
- 手机的 ⌂ 不随路径滑走（今天 ↑ 的位置）：主人去掉了 ↑，但路径滑开以后还要有一个随时回整页的地方。
- 主人确认的是“角落显示 N 个 Done 已隐藏，点一下恢复”。父 Node 旁边的 “✓ N” 小标是这份设计加的（主人说“你这里说的也不错”），两样都做：角落的恢复全部，小标只摊开那一处。

## 11. HD1 as built (2026-12-20)

- `src/space/hide.ts` `hideView`: every Node gets a say of its own (Hide Done: Done hides, other tasks stay; a filter: fits stays, does not fit hides; both: stays only when neither hides it). A Node that hides with nothing below it that stays goes with its branch; one with something below that stays is kept, greyed. Reference material and a picture or file hung on a Node follow the Node above; note boxes, boards and Sprint boxes are not touched and keep the way to them. Filters use the search's own check (`fitsFilter` in `search/match.ts`).
- `src/space/display.ts` `SpaceDisplay`: the options of one tab, the Nodes a jump showed (until the options change), the spots opened by "✓ N", and the key a click's draw compares (I4). The tab saves the options as `formaDisplay` (view.ts), never the file.
- The drawing (`space/render.ts` `layout`) lays out the pruned copy and sets `Box.dim` (opacity 0.5) and `Box.hiddenHere` (the "✓ N" count, drawn by HD2). Kept in sight whatever the options say: the selection (rule 8), the branch looked at alone.
- `drop.ts`: a slot among the shown children is turned into a slot among the file's children, so a drop between shown Nodes lands between them in the file.
- HD2 reads `MapScreen.look`, `setLook`, `hiddenCount` and `SpaceDisplay.open(id)`. Deviations: [decisions.md](../decisions.md), 2026-12-20 HD1.

## 12. HD2 as built (2026-12-20)

- The Display button (`mapview/branchtabs.ts`) opens `mapview/displaypanel.ts`: a popover under the button (a phone: a sheet from the bottom, rows of 48 px) with "this tab only", the Hide Done switch (it says how many it hid), and Reset all. The button shows a number for the options on (a dot on a phone) and `aria-expanded` while open. An option that is on keeps the bar in sight (`tabsOff() && !display.on`).
- `space/hidemark.ts` works out the "✓ N" mark (under the box at its outer end, from 40 % zoom, a finger's 44 px of room where no box is) and the hint's words; `space/render.ts` draws the mark in the Node's own group (its key holds it, so a kept draw equals a full one); `space/gestures.ts` turns a tap on it into `MapScreen.showHidden(id)` (`SpaceDisplay.open`).
- `mapview/hiddenhint.ts` is the corner hint at the bottom left; a click turns every option off.
- The level row leaves out hidden Nodes. Not built: the outline's "✓ N hidden" line, the "›" lists greyed for hidden Nodes, the bottom notice for a selected Node. Deviations: [decisions.md](../decisions.md), 2026-12-20 HD2.

## 13. HD3 as built (2026-12-20)

- The Display panel has a **Filter** group under Hide Done: three rows, Status, Priority and Tag (`mapview/displaypanel.ts`). A row says what is chosen ("All", "WIP, Done", "!1, !2 +1", "#home") and opens, under it, a list of ticks (a phone: rows of 48 px); one list is open at a time and all are shut when the panel closes. Status lists Backlog, WIP, Done; Priority !1, !2, !3, None; Tag the file's own tags, most used first with how many Nodes have each (a chosen tag the file no longer has stays listed, count 0, so it can be turned off).
- `space/lookedit.ts` works out what a tick does to the options (a field with nothing chosen leaves no key, so nothing extra is saved with the tab), the words on a row and the tags offered. The check is the search's (`fitsFilter`, through `hideView` from HD1); several statuses or priorities: any of them, several tags: all of them, different filters: all of them.
- The button counts each filter kind as 1 (with Hide Done, up to 4); Reset all and the corner hint's Show turn every option off. The hint says "N hidden" once a filter is on ("N Done hidden" only for Hide Done alone).
- Deviations: [decisions.md](../decisions.md), 2026-12-20 HD3.
