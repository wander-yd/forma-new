# 流程图和 Mermaid

**状态（2026-12-26）：M1（把 Mermaid 画成图）、M2（改代码、复制、贴上）、M3（点着改的规则）、M4（电脑上点着做，New flowchart）、M5（手机上点着做）和 M6（分享链接和网页版看到图）做好了，六步全部做完。Andrew 选了 B：点着做，自动排好（第 7 节）。** 步骤在第 10 节：2026-12-26 他说六步全部做，按顺序，不用每步再问。

> 仓库里的这份是正本。相关：[connectors.md](connectors.md)（两样东西之间的线）、[drawing.md](drawing.md)（用笔画）、[picture-tools.md](picture-tools.md)（图片上方的按钮）、[note-editor.md](note-editor.md)、[embedded-markdown.md](embedded-markdown.md)。读的代码：`main` 2a74972（0.5.74）。图是真的 Forma 画面加上画上去的图和按钮，源文件在 `flowchart/source/`。

![今天和以后](flowchart/desktop.png)

## 1. 一句话

Mermaid 代码在 Forma 里直接变成图。流程图还可以点着做：点一步，按 Tab 加下一步，位置自动排好，存下来的仍然是 Mermaid 文字。

不做 draw.io 那种完整的画图软件：没有图形库、图层、对齐线。

## 2. 今天是怎样的（实际跑过）

| 地方 | 今天 |
|---|---|
| note box、Node 的笔记、space 里的 `.md` | ` ```mermaid ` 只显示成灰底的代码，不是图。同一段在 Obsidian 的笔记里是图 |
| 变成导图再变回来 | 一个字都不丢。但整个 note 只有这段代码时，Node 的标题变成 “```mermaid” |
| 从网页复制一段代码贴进来 | 变成普通代码，认不出是 Mermaid（`note/pasted.ts` 没有留下语言） |
| 分享给朋友的页面 | 一样是代码 |

自由连线（C1–C5）已经能连东西、写字、加箭头。用它做流程图还缺：菱形等形状、一按就加下一步、自动排整齐。

## 3. 看图

- note box、Node 的笔记（悬停的小窗、手机的笔记页）和 space 里的 `.md` 都一样，直接看到图。
- 画得出 Mermaid 的各种图：流程图、时序图、Gantt、饼图等等。颜色和字体跟着 Obsidian 的主题，深色也对。
- 图比 note box 宽时缩小到刚好放得下；把 note box 拉宽，图跟着变大，最大到原来的大小。
- 代码写错时显示代码，下面一行小字说第几行错。不会空白。
- 点一下图，上方出现一排按钮，和图片一样：**Code**（在图的下面打开代码，一边改一边看图）、**Full screen**、**Copy**（复制成图片）、**⋯**。
- 贴进来的 Mermaid 自动变成图；不想要就用贴上选项改回文字。

## 4. 点着做流程图（电脑）

![点着做](flowchart/edit.png)

| 做什么 | 会怎样 |
|---|---|
| 右键空白处 → **New flowchart** | 出现第一步，马上可以打字 |
| 点一步 | 选中它 |
| **Tab**，或 Next step | 加下一步，马上可以打字 |
| **Enter** | 从同一个上一步，再加一条路 |
| 双击，或按空格 | 改这一步的字。点线上的字也能改 |
| **Shape** | Step（方）、Decision（菱形）、Start / End（圆角） |
| 拖选中那一步下面的小圆点到另一步，或 Connect 再点对方 | 连一条线。放在空白处就新建一步 |
| 点线，按 Delete | 去掉这条线 |
| 选中一步，按 Delete | 去掉这一步。它前后各只有一步时，前后自动接起来 |
| ⋯ → Left to right / Top to bottom | 换方向 |

- 键和导图一样：Tab 是往下，Enter 是旁边再加一个。
- 从菱形拉出的头两条线自动写上 Yes 和 No，可以改。
- 每一步都是一个 Ctrl+Z。
- **位置是自动排的，不能自己拖。** 加一步时别的步骤可能会移开一点（试过：在菱形下加第三条路，旁边的往右移约 90 px）。

## 5. 手机（竖屏）

![手机](flowchart/phone.png)

- 在 space 和笔记页里看到的是同一张图。点图就全屏，两根手指放大。
- 全屏时点一步，下面的条是 Text、Next step、Shape、Connect、Delete，每个都至少 44 px。Connect 之后点对方。
- 新建：点空白处的菜单里也有 New flowchart。
- 流程图以外的图，手机上只看；改代码在 ⋮ → Code。

## 6. 和别的功能一起时

| 情况 | 会怎样 |
|---|---|
| Obsidian 里打开那个 `.md` | 是同一段 Mermaid，也看到图 |
| 自由连线、Boundary、复制、折起、撤销 | 整个 note box 当一样东西，和今天一样。线接到 note box，不接到里面的某一步 |
| Turn into map、Kanban | 图跟着它的 Node，在笔记里。整个 note 只有图时，标题写 Flowchart（或 Diagram），不再是 “```mermaid” |
| 搜索 | 步骤里的字今天就搜得到，照旧 |
| 缩得很小 | 图变成一块灰色，和图片一样不写字 |
| Pitch、分享给朋友 | 也是图 |
| 步骤要有状态、标签、时间 | 没有。要当任务的，用 Node |

## 7. Andrew 的选择

**2026-12-26，Andrew 选了 B：点着做，自动排好。** 三种都会先把 Mermaid 变成图。

| | 做法 | 好处 | 代价 |
|---|---|---|---|
| A | 只写代码 | 最快做好（M1、M2、M6） | 要会写 Mermaid，手机上难改 |
| **B（选了这个）** | 点着做，自动排好 | 不用写代码，手机也能做，Obsidian 里也是图，不改 `.forma` | 不能自己摆位置，步骤不是 Node |
| C | 用 Node 自己摆，加形状 | 每一步有状态、标签、时间、笔记 | 自己摆整齐，手机上难做，`.forma` 多一个字段 |

![C 的样子](flowchart/choice-nodes.png)

所以第 10 节的 M1–M6 都做，没有改动。A 和 C 不做。

## 8. 盲点检查

| 风险 | 查到什么 | 怎样处理 |
|---|---|---|
| **两台设备各加一步，编号撞在一起** | 试过：两边都叫 `n3` 时，合并 `.md` 后两步变成一步，另一步的字不见，而且没有提示 | 新的一步用随机编号（例如 `sk7f`）。试过：两步都在。`.forma` 里的 note 两边都改时，照今天的规则另存冲突副本 |
| **画图的程序要不要自己带** | Obsidian 1.15（2026-11）起不再带 Mermaid，改用自己做的 Pele：不用等、MIT、语法照 Mermaid 12.1。自己带全部要多 716 KB（Forma 现在 1,982 KB），只带流程图 147 KB | 用 Obsidian 里面的，插件不变大。只有朋友的页面和网页版要自己带，看到图才下载 |
| 旧的 Obsidian（1.15 以前） | 里面是旧的 Mermaid，做法不同，也认不出点了哪一步 | 照旧显示代码，加一行 “Update Obsidian to see this diagram” |
| Pele 更新后排法可能变 | 它只保证读得懂同样的代码，不保证排得一样 | 记在设备上的 note box 大小要连 Obsidian 的版本一起记 |
| 认出点了哪一步，靠图里的 `data-id` | 它的 API 说明没有写这一点，以后可能改 | 只在一个文件里读它；读不到就只能看，不能点着改 |
| 点着改时弄坏手写的代码 | 分组、颜色、注释等写法很多 | 只动有关的那几行，别的一字不改。写完马上再读一次，跟预期不同就不写，打开代码并说明 |
| 步骤的字里有 Mermaid 的符号 | 试过 17 种，包括引号、括号、`end`、`-->`、中文标点、换行 | 字一律放在引号里，`"` 和 `#` 换成代号：15 种原样画出来。`<b>` 和反引号会被当成格式吃掉，也要换成代号（M3） |
| 大图变慢 | 手机模拟（处理器慢 4 倍）：6 步 6 ms，30 步 11 ms，100 步 25 ms | 只有代码变了才重画；屏幕外的不画 |
| note 里的图要在 `foreignObject` 里 | Chromium 里画得对、点得到。iPhone 用的 WebKit 对里面的 `position` 和 `transform` 有老问题 | M1 就要有一项 WebKit 检查 |
| 第一次打开时先看到代码，再跳成图 | Obsidian 的画图程序要先载入 | 文件里有 Mermaid 时先载入再画 |
| **分享出去的副本带着看不见的字** | 代码里 `%%` 开头的注释和 `click` 的地址，画成图后看不见，但还在里面 | M6 送出前去掉 |
| 恶意的代码 | Pele 不运行脚本，会滤掉不安全的链接，超过 50,000 字就不画 | 图里的链接点了走 Forma 自己开链接的路 |

只在云端 Chromium 试过，没有在真手机和真的 Obsidian 里试。手机版 1.15.1 的更新说明写着包含电脑版 1.15.1 的全部功能，所以推断手机也有 Pele；M1 做完在手机上看一次就知道。

## 9. 别的 App 怎么做（REA，2026-12-26，只写读到的）

| App | 读到的 | 我们拿什么 |
|---|---|---|
| **Miro** | Mermaid 变成 Miro 自己的形状，流程图两边都能改：改图会改代码，改代码会重画。不能自由移动，因为是自动排的；改成自由摆之后就和代码断开（[说明](https://help.miro.com/hc/en-us/articles/7004628130962-Create-Mermaid-diagrams)） | 推荐的做法就是这种 |
| **draw.io** | 贴 Mermaid 默认变成能改的形状，可以再打开代码改。重新生成时颜色和字留着，位置和加上去的形状不留（[说明](https://www.drawio.com/docs/manual/mermaid/)）。鼠标经过形状出四个箭头，点一下就复制一个并连好（[说明](https://drawio.com/doc/faq/connect-shapes)） | 一按就有下一步。不学：两份内容各改各的 |
| **tldraw、Excalidraw** | 单向：代码变成形状，之后和代码无关。认不得的图变成一张图片（[tldraw](https://tldraw.dev/blog/turning-mermaid-code-into-shapes)、[Excalidraw](https://plus.excalidraw.com/docs/mermaid-to-excalidraw/how-it-works)） | 认不得的也要看得到图 |
| **Whimsical、FigJam** | Alt+方向键、Ctrl+Enter 加一个连好的形状（[Whimsical](https://whimsical.com/learn/get-started/flowcharts)、[FigJam](https://help.figma.com/hc/en-us/articles/1500004414382)）。Whimsical 选中几个可以自动排整齐 | 用键盘加。我们用导图已有的 Tab 和 Enter |
| **XMind** | 官方教程用浮动 topic、改形状、再拉 relationship，位置用对齐命令排（[教程](https://xmind.com/academy/create-flowchart-xmind)） | 这是 C；教程本身就要很多步 |
| **Mermaid Flow**（Obsidian 插件） | 拖着做流程图，写回 Mermaid；位置存在 `%%` 注释里，看不懂的写法原样留着（[插件页](https://community.obsidian.md/plugins/mermaid-flow)） | 看不懂的原样留着。以后想要自己摆位置，可以照它的办法 |
| **Advanced Canvas**（Obsidian 插件） | 给 Canvas 的卡片加流程图形状和直角的线（[源码页](https://github.com/Developer-Mike/obsidian-advanced-canvas)） | 只有 C 才用得到 |
| **Obsidian** | 1.15 起图跟着主题、缩到笔记的宽度、可以放大（[更新说明](https://obsidian.md/changelog/2026-11-02-desktop-v1.15.0/)）。以前用户一直抱怨图太大、被切掉（[论坛](https://forum.obsidian.md/t/let-the-user-decide-the-size-and-alignment-of-mermaid-diagrams/7019)） | 缩到刚好放得下 |
| 手机上做流程图 | 一位用户想在手机上做，说 Excalidraw 手机版的线不会吸到形状上（[论坛](https://forum.obsidian.md/t/flowchart-comparison-using-gui/106219)，只有一帖） | 手机上点，不拖 |

没有打开这些 App 实测。

## 10. 分步计划（2026-12-26 说了 go）

| 步 | 做什么 | 你看得到 | 模型 | 合并 |
|---|---|---|---|---|
| **M1** | 把 Mermaid 画成图：note box、笔记小窗和笔记页、`.md`；写错时的样子；只有图时的 Node 标题；全屏 | **看到图** | Sonnet 5.6 high | 自己合并 |
| **M2** | 图上的按钮：Code（边改边看）、Copy；贴上 Mermaid 自动变成图 | 能改代码 | Sonnet 5.6 high | 自己合并 |
| **M3** | 改代码的规则（只计算）：加、改字、换形状、连、删；随机测试 | 看不到 | Opus 5.6 high | 自己合并 |
| **M4** | 电脑上点着做，New flowchart | **不写代码也能做** | Opus 5.6 high | 自己合并 |
| **M5** | 手机上点着做 | 手机也能做 | Sonnet 5.6 high | 自己合并 |
| **M6** | 朋友的页面和网页版也看到图；送出前去掉注释和地址 | 朋友看到图 | Sonnet 5.6 high | 自己合并 |

顺序：M1 → M2 → M3 → M4 → M5，M6 在 M1 之后随时可以做。没有一步改 `.forma` 的格式或存档。M1 单独就有用：AI 写的 Mermaid 贴进来就看得懂。

## 11. 代码（内部细节，做的线程自己定）

- 画图从平台那一层拿：Obsidian 里先 `loadMermaid()`，再用 `window.pele`（官方文档写明新代码这样用）；网页版和朋友的页面用自己带的 `pele/lazy`，版本锁定。没有就显示代码。
- `render()` 不用等，也直接给出宽和高，所以量 note box 大小的地方不用改成要等的。关掉它自动换方向的功能（`autoDirection`），每台设备才会一样。
- `note/html.ts` 的 `case 'code'` 和编辑器的 `code_block`（`note/pm/schema.ts`）是画面上仅有的两处画代码的地方；编辑器照 `picture-view.ts` 做一个 NodeView。改动都是改那一段文字，所以撤销、保存、合并用现成的。
- M3 放在新的只计算的文件（例如 `note/flowtext.ts`）：一条关系写一行，两台设备合并时才各归各。

## Deviations（小的不清楚，我选了保守的）

- 只有流程图能点着改；别的图只看和改代码。
- 形状只给三种。代码里写的其他形状照画，不会被改掉。
- 图没有自己的大小设置，跟着 note box 的宽度：Mermaid 代码里没有地方写大小，写了 Obsidian 也看不懂。
- 步骤不能连到 space 上的 Node。要跳过去，把 note box 用自由连线接到 Node。
- 不做“流程图变成 Node”和反过来。想要再另外设计。

### M1 做的时候（2026-12-26）

- M1 已经带两个按钮 **Code** 和 **Full screen**（在编辑 note box 时点图出现）。没有 Code 就改不了图里的代码。M2 再加 Copy、⋯ 和贴上。
- 电脑上全屏：先进入编辑（note box 或悬停出现的 note 小窗），再点图。在 space 上点一下仍然是选中 note box。手机在笔记页里点图。
- 图里 `click` 写的链接暂时点不了（`links: false`），免得绕开 Forma 自己开链接的路。
- 图里的字是 13 px，和 note 的字一样大。
- 画图的程序第一次用到时才载入，打开文件时可能先闪一下代码。
- 把只有图的 note box **拖到 Node 上**，标题仍是第一行（和以前一样）；只有 Turn into map、Turn into Kanban 会写 Flowchart / Diagram。
- 缩得很小时，图照样缩小，没有变成灰块。
- 自动写的 Flowchart / Diagram 标题，只有在它单独一个、下面没有子 Node 时才不写进文字。旁边有别的 Node 或下面有子 Node 时会写出来，否则再读回来结构会乱。

### M2 做的时候（2026-12-26）

- 点一下图（编辑时）：**Code**、**Full screen**、**Copy**（复制成图片）、**⋯**（**Copy code**、**Delete**）。按钮在图的上方；上面没地方时放到下面，再没有才盖在图上。
- Copy 出来的图片带着屏幕上的颜色和底色：深色主题复制出来就是深色的。
- 贴上：没有 ``` 的 Mermaid 代码，第一行认得出来才变成图（`flowchart LR`、`sequenceDiagram` 等）。`gantt`、`pie`、`timeline` 这类平常的词，下面几行也要像那种图才算。认错比认漏麻烦，所以宁可漏。
- “改回文字”：在 note 里贴的，按一次撤销变回原来的文字（note 里没有贴上选项）；贴在 space 上的，用贴上选项的 **Paste as plain text**。
- 默认贴法设成别的（导图、分开几个 note）时，贴 Mermaid 到空白处仍然是一个带图的 note box；贴上选项还能换成导图。
- 贴在选中的 Node 下面（不是 note box）：照旧变成子 Node，不变成图。
- 网页代码框里只有 Mermaid 保留语言名；别的语言照旧不带。

### M3 做的时候（2026-12-26）

代码在 `src/note/flow/`，只计算：`scan.ts` 找出每一步、每条线写在哪几个字，`model.ts` 用画图程序的读法比较两段代码的意思，`edit.ts` 是每一种修改，`words.ts` 是字和代号互换。M4 从 `note/diagram.ts` 的 `flowOf(code)` 开始，每种修改给回新的代码，或一个不能改的原因（`same` 没有东西要改，`formatted` 和 `code` 要打开代码）。改完一定用画图程序再读一次，意思不是“原来的图加这一处修改”就不给。

- **字里有粗体、图标、公式的步骤不能直接打字改**，要打开代码：不然那些格式会不见。只有换行的可以改。
- 菱形的第二条线：第一条是 Yes 就写 No，是 No 就写 Yes，“是”对“否”；第一条是自己写的字（例如 Paid）或没有字，第二条不自动写。
- 按 Enter 而前面没有步骤（第一步）时，什么也不做。
- 已经连着的两步不再连第二条同方向的线；一步不能连到自己。手写的照留。
- 删掉一步、前后接起来时，线上的字留前面那条的；前面没有字才用后面那条的。两步本来就有同样的线时不再加。
- 看不见的线（`~~~`，只用来摆位置）不算线：不能点，也不影响 Yes / No、Enter 和删除后的接法。
- 删掉一步时，如果要接起来的那条线写在分组里、有自己的名字或颜色，而另一头在分组外，就不改，要打开代码（不然颜色会不见）。
- 在分组里的步骤按 Tab，新的一步也在那个分组里。分组本身不能点着改。
- 一行写了几条线（`A --> B & C`、`A --> B --> C`）时，删其中一条或改其中一条的字，这一行会拆成一条线一行。
- 一步写了几次而内容互相矛盾等很少见的写法，规则没把握时不改，要打开代码。
- 两台设备同时各加一步：两步都在。代码里有 `linkStyle`（指定第几条线的颜色）时，合并后那个颜色可能落在旁边一条线上。
- `window.pele` 有没有 `parse` 还没在真的 Obsidian 里看过；没有的话，图只能看，不能点着改。M4 先看这一点。

### M4 做的时候（2026-12-26）

代码：`src/note/flow/drawn.ts` 读画好的图（哪一步、哪条线在哪里；只有这里读 `data-id`），`src/note/pm/flow-view.ts` 是点、拖、打字和按键，`src/note/pm/code-view.ts` 是图上方的按钮和把修改写进笔记。New flowchart 在右键空白处的菜单里。

- **真的 Obsidian 里还没试过。** Obsidian 自己的说明写着图由 `window.pele` 画，`parse` 很可能在，但没有亲眼看到。没有的话，图照样看得到，只是不能点着改，New flowchart 会说要更新 Obsidian。
- 点图里没有步骤的地方，选中整张图，上面是 Code、Full screen、Copy、⋯。选中一步或一条线时，上面换成那一步或那条线的按钮；一步的 ⋯ 里也有 Code。
- 方向键不会从一步走到另一步，要用鼠标点。
- 按了 Connect 之后点空白处就是取消。把圆点拖到空白处才会加新的一步。
- 新的一步不打字、直接按 Esc，会留着，字是 New step。把一步的字全部删掉，会变回原来的字。
- 新的一步和它打的字，撤销一次一起拿掉。笔记开着时每个修改撤销一次；关上以后，整次编辑撤销一次，和平时的笔记一样。
- 删掉最后剩下的一步，整张图一起删掉。
- New flowchart 不打字也会留着一张只有一步的图，撤销可以拿掉。
- 规则不肯改的（例如字里有粗体），会打开代码，并说明原因。
- 点着改只给鼠标用。手机和平板（和主要用手指的触屏电脑）照旧，没有 New flowchart，等 M5。
- 图很高、上面的按钮会跑出画面时，按钮改放在选中的那一步旁边。

### M5 做的时候（2026-12-26）

代码：`src/mapview/flowscreen.ts` 是全屏的那一页；选中、记号、打字框和每一种修改用的是电脑那一套（`note/pm/flow-view.ts`、`note/flow/`）。

- 手机上在 space 点一下 note box 照旧打开笔记页；**在笔记页里点图**进全屏。
- 平板和主要用手指的触屏电脑：笔记照旧在原地打字，点图上的 **Full screen** 进同一个全屏页改流程图。
- 手指没有小圆点可拖，用 **Connect**。全屏里一根手指移动图，两根手指放大；因此没有“往下划关掉”，用 ✕。
- 打字时图放大到字看得清（至少 1.25 倍）。打字时下面只有 Done 和 Next step。
- 别的图（时序图等）全屏只看，下面一个 **Code** 按钮（不放进 ⋮，只有这一项）。
- **↶** 只撤销在这一页做的修改。New flowchart 建 note box 是一步撤销，第一步打的字是另一步。
- 别的设备同时改了这个 note 时，不盖过去，提示一行，图换成新的。
- 手机上点空白处出现的那排按钮里也有 New flowchart。
- 只在云端 Chromium 试过，没有在真手机和真的 Obsidian 里试。

### M6 做的时候（2026-12-26）

代码：`web/diagrams.ts`（网页版和朋友的页面载入画图程序）、`src/share/diagram.ts`（送出前清代码，只计算）。

- 画图程序带整套（和插件测试用的同一版 1.13.0，733 KB），不是只带流程图的 lazy 版：这样时序图等也画得出。只有画面上有图时才下载。
- 朋友看到的是图，不能改；手机上在笔记页里点图是全屏放大，没有改图的页面。
- 网页版本来就能改文件，所以现在也能点着做流程图（电脑和手机）。手机的返回键先关全屏的流程图，再关笔记页。
- 送出前去掉的是画面上看不到的东西：注释、`click` / `link` 这类点击地址、给读屏软件的 `accTitle` / `accDescr` 等。不按各种图的语法规则猜，而是用画图程序试：去掉一段后画出来和原来一模一样，才去掉（第二次审查发现按规则删会误删看得见的字）。没用到的设置行（例如没人用的 `classDef`）也会一起去掉。
- 很旧的 Obsidian（没有画图程序，你自己看到的也是代码）只去掉注释行和 `click` 行。
- 网页版没网时点 New flowchart，5 秒后提示还没载入，不会过很久才突然冒出一张图。
- 画不出来（代码写错）时朋友看到代码，和你看到的一样。
- 没有在真的手机上试过；分享服务器还没开通，所以朋友页面只在云端浏览器里试过。

