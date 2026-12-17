> 收进仓库：2026-12-16。原来是项目文件 `code-review/2026-12-15-mature-apps-review.md`。写完以后的进展：发现 1、2（保存和同步）已由 N4、N5、N5b 修好，见 [../design/file-sync.md](../design/file-sync.md)。原文里的图只在 Claude artifact 里，这里只留了图的说明。下面是原文，没有改。

# Forma 代码结构对照成熟项目的审查

Dec 15, 2026 · @Andrew Low

只读审查，`main` @ f02566d（重构 R0–R10 和修复 F1–F4 之后）。没有改代码，没有开 PR。模型 Fable 5.2。

原文（带图）：https://claude.ai/artifact/3Hn5Lat3Rs3XTMSH42myRA

## 结论

1. **模块怎么拆已经够好，最大的差距在“文件、内存、多个窗口”这条线。** Forma 打开文件时读一次，之后不再看磁盘，每次改动把整份文件写回去。同步或另一个标签页改了文件，Forma 不知道，下一次改动会用旧内容盖掉它。Excalidraw 插件和 obsidian-kanban 都专门处理了这件事。Forma 自己的 Daywheel 也处理了，导图没有。
2. **`view.ts` 1,251 行不是问题，不用再追 600 行。** Excalidraw 插件的视图文件 8,509 行，tldraw 的 `Editor.ts` 12,084 行。它们的做法和 Forma 已经做的一样：一个中心类，加一组各管一件事的小模块。
3. **没有 lint 是最便宜的缺口。** 我把 Obsidian 官方的 lint 规则在 Forma 上跑了一遍：找到 1 个真 bug、1 个会让旧 iPhone 装不上插件的写法、1 个写错的最低版本号、约 80 处在弹出窗口里不安全的写法。
4. **`CALC` 手写名单可以改成自动算出来**，规则不变，不再靠人记得加。
5. **流程上有 3 个便宜的改进**：PR 模板、把 56 KB 的进度页拆小、把常用流程写成仓库里的技能文件。成熟项目都有现成的样子可以照着做。

每条依据的写法：**运行确认** = 我在这里跑出来了；**读码确认** = 读 Forma 或对方的源码直接看得出；**来源确认** = 打开了对方的文档或文章；**推断** = 按代码或文章推理，没有跑过，动手前要先写测试验证。

## Forma 现状

源码 169 个文件、约 2.6 万行（不含测试），路径都相对 `obsidian-plugin/`。下面的数字都是这次在 `main` 上量的。

| 项目 | 现在 | 依据 |
| --- | --- | --- |
| 最大的文件 | `view.ts` 1,251 行；第二大 `planner/app.ts` 750、`space/gestures.ts` 723、`mapview/localboards.ts` 697 | 运行确认 |
| 画面层 | `space/` 16 个文件 2,960 行，10 个测试文件；三种空间对象走同一张登记表 | 读码确认 |
| 纯计算文件 | `boundaries.test.ts` 里手写的 `CALC` 名单，36 个文件 | 读码确认 |
| import 环 | 运行时 0 个；只有 3 个“只引用类型”的环，都绕着 `viewhost.ts` | 运行确认（dependency-cruiser，184 个模块，1 秒） |
| 读文件 | 只在 `onLoadFile` 读一次（`view.ts:923`）；监听的 vault 事件只管图片（`view.ts:442-445`） | 读码确认 |
| 写文件 | 每次改动把整份文档打成 zip 写回（`view.ts:1238`），不等待、不比较磁盘上的内容 | 读码确认 |
| 状态归谁 | 每个标签页自己一份文档（每个视图一个 `ViewHost`） | 读码确认 |
| 撤销 | 每一步存整份文档的 JSON，最多 100 步（`edit.ts:265`） | 读码确认 |
| 画图 | 每次改动清空再整张重画（`space/render.ts:133`）；笔记有缓存，屏幕外的笔记不画 | 读码确认 |
| lint | 没有。CI 跑类型检查、单元测试、smoke、构建 | 读码确认 |
| smoke | 真鼠标和触摸，但只在 Chromium 上，Obsidian 是假的 | 读码确认 |
| 进度页 | `docs/progress.md` 56 KB，每个线程开工要读，每个 PR 要改 | 运行确认 |

撤销和保存的开销，我用合成的导图量了一下（这台云端机器，手机会慢几倍）：

| 导图大小 | 文档 JSON | 每次改动的撤销记账 | 打包写文件 | 100 步撤销最多占内存 |
| --- | --: | --: | --: | --: |
| 500 个 Node | 95 KB | 0.6 ms | 2.8 ms | 约 19 MB |
| 2,000 个 Node | 372 KB | 2.4 ms | 9.9 ms | 约 73 MB |
| 5,000 个 Node | 930 KB | 5.9 ms | 15.6 ms | 约 182 MB |

每四个 Node 带一条 300 字的笔记。内存按每个字 2 字节算（中文就是这样），是上限。时间是运行确认，手机上的内存压力是推断。

## 成熟项目怎么组织代码

读了源码的 3 个（克隆下来逐个文件看的）：

| 项目 | 代码怎么分 | 和 Forma 最相关的一点 | 依据 |
| --- | --- | --- | --- |
| [Excalidraw 插件](https://github.com/zsviczian/obsidian-excalidraw-plugin)（Obsidian 里最大的画布插件） | `core/main.ts` 管启动；`ExcalidrawView.ts` 8,509 行是中心；`core/managers/` 32 个、`view/managers/` 22 个小管理器各管一件事 | 单是“保存和外部改动”就拆成好几个管理器，配一份 3,029 行的设计文档，分 12 个检查点重构 | 读码确认 |
| [obsidian-kanban](https://github.com/mgmeyers/obsidian-kanban) | `KanbanView` 501 行只是外壳；`StateManager` 每个文件一份，所有打开它的视图共用 | 同一个文件开几个标签页，看到的是同一份状态；每个弹出窗口单独挂载 | 读码确认 |
| [tldraw](https://github.com/tldraw/tldraw) | 按包分层：`state`（响应式）、`store`（数据和迁移）、`tlschema`（记录类型）、`editor`（无界面）、`tldraw`（形状、工具、界面） | `Editor.ts` 12,084 行是中心，旁边 15 个 manager；每种形状一个 `ShapeUtil`，几何、画法、交互、导出都在里面 | 读码确认 |

读了文档或官方文章的（没读源码）：

| 项目 | 做法 | 依据 |
| --- | --- | --- |
| [Excalidraw 本体](https://github.com/excalidraw/excalidraw/pull/7348) | 撤销从整份快照改成属性级的差异（Store、Delta、History 三块） | 来源确认 |
| [AFFiNE / BlockSuite](https://blocksuite.io/blog/document-centric) | 文档和编辑器分开：一份块树，页面编辑器和白板编辑器都挂在它上面；[白板上的笔记只是带坐标的块](https://blocksuite.io/components/editors/edgeless-data-structure) | 来源确认 |
| [JSON Canvas](https://jsoncanvas.org/spec/1.0/)（Obsidian 自己的画布格式） | 一个文本 JSON，两个扁平数组 `nodes` 和 `edges`，靠 id 互相指 | 来源确认 |
| [Logseq](https://discuss.logseq.com/t/why-the-database-version-and-how-its-going/26744) | 从 Markdown 文件改成数据库，理由是：文件上做协作太难、多设备同步丢数据、大库慢、撤销不可靠 | 来源确认 |
| [AppFlowy](https://docs.appflowy.io/docs/documentation/software-contributions/architecture/frontend/database-view) | 一份数据库（行和字段），表格、看板、日历只是不同的看法，可以互相切换 | 来源确认 |
| [simple-mind-map](https://wanglin2.github.io/mind-map-docs/en/start/introduction.html) | 核心库加插件；500 个节点以内流畅，1,000 个以上明显卡，所以加了“只画看得见的节点” | 来源确认 |
| [Figma](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/) | 文档是一棵对象树，每个对象一组属性；冲突按属性解决；[自动保存只存改动，同一个文件开多个标签页也当成要合并的情况](https://www.figma.com/blog/behind-the-feature-autosave/) | 来源确认 |
| [Confluence 白板](https://www.atlassian.com/blog/atlassian-engineering/rendering-like-butter-a-confluence-whiteboards-story) | 5 万个元素要流畅，所以用 WebGL，按 2048 px 的格子只画看得见的 | 来源确认 |
| [Canva](https://canva.dev/blog/engineering/realtime-mouse-pointers) | 公开的文章讲的是多人光标的服务器，和 Forma 关系不大 | 来源确认 |
| Miro、XMind、OneNote、Heptabase | 没找到讲内部结构的官方文章。XMind 的行为已经在 `docs/xmind-findings.md` 里研究过 | 没有来源 |

## 架构和系统设计：六点对比

| 点 | Forma 现在 | 成熟项目 | 值不值得改 |
| --- | --- | --- | --- |
| 1. 文件格式 | `.forma` 是 zip，里面是 JSON | JSON Canvas、Excalidraw 插件、obsidian-kanban 都用文本（JSON 或 Markdown） | **现在不改。** 文本的好处是能比较差异、能被搜索到。但 Obsidian Sync 对画布这类文件也是“后改的赢”，换格式救不了同步。记为以后的产品决定 |
| 2. 状态归谁 | 每个标签页一份文档 | obsidian-kanban 每个文件一份；BlockSuite 文档独立于编辑器；Figma 把多标签页当成要处理的情况 | **改。** 每个文件一份文档，所有视图共用 |
| 3. 保存和同步 | 每次改动整份写回；不知道文件被别人改过 | Excalidraw 插件：认出“这是我自己写的”，别人的改动合进来或重读；Forma 的 Daywheel 已经会“别的设备改过就不写” | **改，排第一。** 见发现 1 |
| 4. 撤销 | 每步存整份文档，100 步 | tldraw 和 Excalidraw 都改成只存差异，原因是多人协作 | **结构不改。** Forma 是单人用，整份快照最不容易漏字段。只需要给总大小加个上限 |
| 5. 画大的空间 | 每次改动整张重画；笔记有缓存和屏幕外不画 | tldraw 屏幕外的形状不画；simple-mind-map 过 1,000 个节点就要这样做 | **先量再说。** 现在只有“200 条笔记”的计时测试，加一个 2,000 个 Node 的，超了再优化 |
| 6. 加一种新对象 | 画图、指针、拖放已经只问登记表；菜单、命令、按键还写在 `view.ts` 里 | tldraw 一种形状的所有东西都在它自己的 `ShapeUtil` 里 | **补上。** 自由图片（PR 165）是第 4 种对象，正好是时候 |

第 1 点里 Obsidian Sync 的规则来自[官方帮助](https://obsidian.md/help/sync/troubleshoot)：Markdown 会合并，设置 JSON 会合并，“其他所有文件，包括画布”用后改的赢。

## 排名发现

| 排名 | 严重度 | 发现 | 你会看到什么 | 依据 |
| --: | --- | --- | --- | --- |
| 1 | 高 | **打开着的导图不知道文件被改过，会用旧内容盖掉新内容。** 文件只在打开时读一次；之后每次改动整份写回 | 电脑上一直开着主导图。手机上快速记了一条，同步到电脑，电脑画面不变。你在电脑上随便改一下，手机记的那条就没了 | Forma 这边读码确认。“后改的赢”来源确认。两台设备上的实际结果是推断，我没法在这里跑真的 Obsidian |
| 2 | 高 | **同一个文件开两个标签页是两份互不知道的文档。** 后保存的盖掉先保存的 | 分屏看同一张导图的两个地方，在左边改完再到右边改，左边的改动丢了 | 读码确认 |
| 3 | 中 | **没有 lint。** Obsidian 官方规则能直接查出真问题，见下表 | 现在看不到，等它变成 bug 才看到 | 运行确认 |
| 4 | 中 | **3 处把标签页直接当成 Forma 视图用，没检查它是不是还没加载。** Obsidian 1.7.2 起，后台标签页先是占位，点到才加载（`main.ts:50`、`main.ts:54`、`obsidian/capture.ts:49`） | Daywheel 开在后台标签页、重启后还没点过时，改 Daywheel 设置可能报错。快速记录可能多开一个主导图标签页 | 强转是读码确认，报错是推断 |
| 5 | 中 | **`CALC` 名单是手写的。** 新写一个纯计算文件，忘了加进名单，它就不受保护，也没有测试提醒 | 看不到，直到某个计算文件悄悄用了页面代码 | 读码确认 |
| 6 | 中 | **iPhone 和 iPad 的浏览器引擎没有任何自动测试。** smoke 只跑 Chromium。笔记画在 SVG 的 `foreignObject` 里，这在苹果的引擎上有一个 2009 年报的、到 2026 年 11 月还开着的 bug。Forma 的笔记样式遵守了避开它的规则，但没有测试守着这条规则 | 某次改样式后，iPhone 上笔记的字画到别的地方，桌面完全正常 | 规则已遵守是读码确认，bug 状态来源确认 |
| 7 | 中低 | **对象自己的菜单、命令、按键还写在 `view.ts` 里。** 画图、指针、拖放已经不认种类，这三样还认 | 每加一种对象，改 `view.ts` 的线程互相冲突 | 读码确认 |
| 8 | 中低 | **撤销存 100 份整份文档。** 2,000 个 Node 时上限约 73 MB | 导图很大时手机上 Obsidian 可能被系统重启 | 大小是运行确认，手机上的后果是推断 |
| 9 | 低 | **弹出窗口里不安全的写法约 80 处**（用了主窗口的 `document`、`instanceof`、定时器） | 只有把 Forma 拖成独立窗口才会碰到：按键或点击偶尔不起作用 | 数量是运行确认，后果是推断 |
| 10 | 低 | **小的死代码**：`src/indent.ts` 只被自己的测试用；45 个导出没人用；`prosemirror-transform` 没被直接引用 | 看不到 | 运行确认（knip、dependency-cruiser） |

发现 1 和 2 是同一个根，一起修。现在和建议的样子：

*Diagram: 每个文件一份文档，磁盘上的改动先经过它 (保存和同步 · 现在和建议)*

左边：两个标签页各写各的，磁盘上的改动没有路回到标签页。右边：中间加一个每个文件一份的文档仓，标签页都改它，文件变了由它决定重读还是忽略（自己刚写的就忽略）。

Obsidian 官方 lint 规则（`eslint-plugin-obsidianmd` 0.6.0）在 Forma 上的结果：

| 规则 | 数量 | 意思 | 建议 |
| --- | --: | --- | --- |
| `no-dupe-else-if` | 1 | `note/markers.ts:24` 本来要认“不换行空格”（Word 和 OneNote 复制出来的缩进），实际写成了普通空格，这一行永远走不到。我跑了一下：两个不换行空格的缩进算出来是 0 | 修，先写失败测试。对粘贴的实际影响是推断 |
| `regex-lookbehind` | 1 | `note/syntax/table.ts:15` 用了 iOS 16.4 以前不认的正则写法，那些系统上整个插件加载失败 | 修，一行 |
| `no-unsupported-api` | 14 | `manifest.json` 写最低 Obsidian 1.4.0，代码用了 1.5.7 才有的接口 | 把最低版本改对 |
| `no-floating-promises` | 2 | `main.ts:211`、`obsidian/capture.ts:64` 的异步操作出错时没人接 | 修 |
| `prefer-active-doc`、`prefer-instanceof`、`prefer-window-timers` | 61、10、8 | 弹出窗口里不安全 | 看你用不用弹出窗口 |
| `no-inner-html` | 4 | Daywheel 设置里直接拼 HTML | 低 |
| 各种 `no-unsafe-*` | 561 | 类型写得松，不是 bug | 不开这些规则 |

没有报的（好消息）：没有在 `onunload` 里关标签页，没有用手机上没有的 Node 或 Electron 接口。

## 常见的坑，逐条对照 Forma

| 坑 | 谁说的 | Forma 现在 | 依据 |
| --- | --- | --- | --- |
| 打开着的文件被同步或别的程序改了 | [Excalidraw 插件的保存设计文档](https://github.com/zsviczian/obsidian-excalidraw-plugin/blob/a5c98c10cba15d8c022b40444df03b0aa4107917/docs/Excalidraw%20Plugin%20File%20Persistence%20Lifecycle%20Design.md)第 17 节；[Obsidian Sync 帮助](https://obsidian.md/help/sync/troubleshoot) | **没处理**（发现 1） | 读码确认 |
| 同一个文件开在多个视图 | 同上第 23 节；[obsidian-kanban 的 `stateManagers`](https://github.com/mgmeyers/obsidian-kanban/blob/5134c05ad9a7861f551cd15d57cf50db8394901a/src/main.ts) | **没处理**（发现 2） | 读码确认 |
| 自己保存的那一下，被当成“别人改了文件”又重读一遍 | 同上第 16 节 | 现在没有监听，所以没有这个问题。修发现 1 时必须一起做，不然每次保存画面都会跳 | 来源确认 |
| 后台标签页还没加载就被当成视图用 | [Obsidian 的 deferred views 说明](https://mintlify.com/obsidianmd/obsidian-api/guides/deferred-views)（1.7.2 起） | **3 处**（发现 4） | 读码确认 |
| 弹出窗口：每个窗口有自己的 `document` | [Obsidian 弹出窗口指南](https://docs.obsidian.md/plugins/guides/pop-out-windows) | 约 80 处不安全写法（发现 9）；另有 68 处已经用了元素自己的窗口，是对的 | 运行确认 |
| iOS 16.4 以前不认某种正则写法 | [Obsidian 手机开发说明](https://docs.obsidian.md/Plugins/Getting+started/Mobile+development) | **1 处** | 运行确认 |
| 手机上没有 Node 和 Electron 接口 | 同上 | 没用到 | 运行确认 |
| 卸载插件时要清干净，不要关标签页 | [Obsidian 插件准则](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines) | 没有关标签页；样式会移除。151 个事件监听有没有都清掉，我没有逐个核对 | 部分运行确认 |
| SVG `foreignObject` 里的 HTML 在苹果引擎上画错位置 | [WebKit bug 23113](https://bugs.webkit.org/show_bug.cgi?id=23113)：2009 年报的，状态还是 NEW，2026 年还有人补测试用例。触发条件是里面的 HTML 用了 `position`、`transform`、`opacity` | 笔记样式避开了这三样，代码里写了原因。看板和 Sprint 框也画在 `foreignObject` 里并且没有避开（看板三样都用了，Sprint 框用了其中两样），但它们只在桌面画，桌面是 Chromium，不受影响。**没有测试守着这条规则** | 读码确认 |
| 撤销存整份快照，内存和速度随文档变大 | [tldraw 改成记差异](https://github.com/tldraw/tldraw/pull/3364)；[Excalidraw 改成属性级差异](https://github.com/excalidraw/excalidraw/pull/7348) | 整份快照，100 步（发现 8）。它们改是为了多人协作，Forma 不需要跟 | 运行确认 |
| 文本文件越做越难：协作、id、性能 | [Logseq 说明为什么改数据库](https://discuss.logseq.com/t/why-the-database-version-and-how-its-going/26744) | Forma 每个 Node 有稳定 id，数据在一棵树里，没有这个问题 | 读码确认 |
| 测试只在假的环境里跑 | [Excalidraw 插件在真的 Obsidian 里跑 357 个用例](https://github.com/zsviczian/obsidian-excalidraw-plugin/blob/a5c98c10cba15d8c022b40444df03b0aa4107917/docs/OBSIDIAN_RUNTIME_TESTING.md) | smoke 用假的 Obsidian。生命周期、弹出窗口、未加载的标签页、vault 事件都测不到，只有你的设备在测 | 读码确认 |

Reddit 和 Stack Overflow 上我没有找到比上面这些官方文档和源码更具体的内容，所以没有引用。论坛上关于同步丢数据的帖子很多，但讲的都是 Obsidian 自己的 Markdown 文件，不是插件的自定义文件。

## 下一轮建议：9 个小 PR

这是建议，没有开始。每个都要你说 go。规矩和之前一样：bug 先写失败的测试，CI 全绿，`/code-review`，看得见的改动出合并卡片，只搬代码的自己合并。

| 顺序 | 步 | 内容 | 对应 | 模型 / effort | 你看得到？ |
| --: | --- | --- | --- | --- | --- |
| 1 | N1 | **加 lint 到 CI。** 只开 Obsidian 官方规则里会查出真问题的那几条。顺手修看不见的：iOS 不认的正则、写错的最低版本号、2 处没接住的异步 | 发现 3 | Sonnet 5.5 medium | 否，自己合并 |
| 2 | N2 | **一批小 bug，每个先写失败测试：** 不换行空格的缩进；3 处把未加载的标签页当视图用 | 发现 3、4 | Sonnet 5.5 medium | 是，合并卡片 |
| 3 | N3 | **文档仓的设计（只写文档）。** 每个文件一份文档；怎么认出“这次文件变化是我自己写的”；正在打字时文件变了怎么办；两个标签页各自的选中和画面位置保留。里面有一件事要你选：电脑和手机都改了同一张导图时听谁的 | 发现 1、2 | Opus 5.5 high | 否 |
| 4 | N4 | **文档仓第一步：每个文件一份文档，所有标签页共用。** 先写“两个标签页”的失败测试 | 发现 2 | Opus 5.5 high | 是，合并卡片 |
| 5 | N5 | **文档仓第二步：文件被外面改了就重读，自己写的不重读，保存前先比较磁盘。** 先写失败测试。合并前请你在两台设备上试一次 | 发现 1 | Opus 5.5 high；合并前可加一次 Fable 5.2 medium 只读审查 | 是，合并卡片 |
| 6 | N6 | **`CALC` 名单自动算。** 规则不变。测试自己找出所有“不碰页面、不碰 Obsidian”的文件，存成一个生成的名单文件（和 `test-floor.json` 一个路子），名单里的文件以后碰了页面就报错 | 发现 5 | Sonnet 5.5 medium | 否，自己合并 |
| 7 | N7 | **空间对象带上自己的菜单、命令、按键。** 给 `SpaceObject` 加三个接口，把 `view.ts` 里按种类分支的右键菜单和 Sprint 命令搬到各自的对象。用已提交的 `smoke/record.mjs` 对比前后。等自由图片 F1（PR 165）合并后再做 | 发现 7 | Opus 5.5 high | 否，自己合并 |
| 8 | N8 | **手机测试补两样。** 一条测试：画在 `foreignObject` 里的笔记样式不准用 `position`、`transform`、`opacity`。CI 里把手机的 smoke 部分在 Playwright 的 WebKit 上再跑一遍 | 发现 6 | Sonnet 5.5 high | 否，自己合并 |
| 9 | N9 | **流程（只动文档和 CI）：** PR 模板；`progress.md` 拆成“现在”和“历史”；3 个仓库技能文件。见下一节 | 省事的做法 | Sonnet 5.5 medium | 否，自己合并 |

**先后和并行：**

1. N1 然后 N2，最便宜，先做。N3（设计）可以同时开始。
2. N4 然后 N5，必须按顺序。它们和 N7 都改 `view.ts` 和 `viewhost.ts`，同一时间只让一个线程动这两个文件。
3. N6、N8、N9 和别的都不冲突，随时可以做。

**N8 的限制：** Playwright 的 WebKit 和 iPhone 上的不完全一样，能抓到一部分苹果引擎的问题，代替不了你在真机上试。CI 会慢一些，慢多少要跑了才知道。

**以后再说（不急）：** 给撤销加总大小上限；加一个 2,000 个 Node 的计时测试，超了再考虑“只画看得见的”。

**不建议做：**

- 为了 600 行继续拆 `view.ts`。成熟项目的中心文件比它大 7 到 10 倍。
- 现在换文件格式。收益小，而且救不了同步。
- 把撤销改成记差异。那是多人协作才需要的。
- 在真的 Obsidian 里跑自动测试。Excalidraw 插件做了，花的力气很大，Forma 现在不值。
- 全面支持弹出窗口，除非你会把 Forma 拖成独立窗口用。

**要你回答的两件事（都是你怎么用）：**

- [ ] 手机和电脑之间你用什么同步？（Obsidian Sync、iCloud、Syncthing 或别的。这决定 N5 怎么测，也决定发现 1 对你有多急）
- [ ] 你会把 Forma 拖成独立窗口用吗？（会的话，发现 9 要排进来）

## 让 AI 写的 PR 更省事的做法

这些是从 tldraw 和 Excalidraw 插件的仓库里读到的。两个项目现在都大量用 AI 写代码，仓库里留着它们给 AI 定的规矩。下面按“省多少事”排序。

| # | 做法 | 谁在用 | 对 Forma 有什么用 | 放在哪一步 |
| --: | --- | --- | --- | --- |
| 1 | **官方 lint 进 CI。** 机器每次都查同一批规则，不用靠审查的模型记得 | Excalidraw 插件（`eslint.config.mts` 用 `obsidianmd` 的推荐规则） | 我在 Forma 上跑了一遍，查出 1 个真 bug 和 4 类隐患（见发现 3）。这是最便宜的一步 | N1 |
| 2 | **PR 模板。** 固定三栏：改动类型、怎么测的、发版说明 | tldraw（`.github/pull_request_template.md`） | 每个 PR 长得一样，你和审查的模型都知道去哪一栏看。“发版说明”一栏可以直接给发版线程用 | N9 |
| 3 | **合并卡片上加一行“最可能坏的地方，在哪里试”。** | Excalidraw 插件（每个重构小步结束都要写按风险排的手动测试建议） | 你测的时候不用猜该点哪里 | N9（写进 `CLAUDE.md`） |
| 4 | **进度页拆短。** `docs/progress.md` 现在 56 KB，每个线程开工都要读一遍 | Excalidraw 插件的重构计划开头是一张进度表，细节在后面 | 拆成一页“现在”（开着的工作，每项一行）和一页“历史”。每个线程都省读取量 | N9 |
| 5 | **仓库技能文件。** 把重复的流程写成技能：按模板开 PR、盯 PR 到合并、发版前检查 | tldraw（`skills/` 里 26 个，包括 `write-pr`、`shepherd-pr`、`clean-copy`、`pr-walkthrough`） | 现在这些流程写在 `CLAUDE.md` 和每个线程的开场话里。写成技能后线程只在用到时才读 | N9 |
| 6 | **带编号的规则文件 + 对着编号写测试。** 先写“这个模块必须做到的事”，每条一个编号，测试名带编号 | tldraw（`packages/state/SPEC.md`、`packages/store/SPEC.md`，技能 `spec-driven-tests`） | 适合文档仓（N3 到 N5）：规则先定下来，测试和代码都对着它，以后改的人一眼知道哪条规则被谁守着 | N3 试一次 |
| 7 | **只有计划的草稿 PR。** 计划写在草稿 PR 里，你同意后同一个 PR 才加代码 | Excalidraw 插件（`docs/agent-workflows/`） | 和你“先给计划，等 go”的规矩是一回事。好处是计划和代码在同一个地方，以后查得到。现在这样在聊天里给计划也可以，不急着换 | 可选 |
| 8 | **Obsidian 插件规则技能。** 一个现成的技能包，把官方 lint 的规则讲给模型听 | 社区（gapmiss/obsidian-plugin-skill，自称 36 条规则） | 模型写的时候就少犯，不用等 lint 报错。**我只读了它的说明，没有装上试** | 可选，N1 之后 |
| 9 | **合并前先让你试。** 给 PR 发一个测试版，你用 BRAT 装，没问题再合并 | Excalidraw 插件有 `manifest-beta.json` | 看得见的大改动（比如 N4、N5）可以先试再合。**BRAT 现在怎么装测试版我没有核实** | 需要先查，N5 之前 |

**Forma 已经做对的（不用改）：**

- 一个总规则文件。`AGENTS.md` 只有 9 行，指向 `CLAUDE.md`。tldraw 反过来，`CLAUDE.md` 指向 `AGENTS.md`，效果一样。
- 重构前后用录制脚本对比画面（`smoke/record.mjs` 已提交）。成熟项目里没看到比这更好的办法。
- 测试自动发现，加上数量底线（`test-floor.json`）。
- 边界测试（`boundaries.test.ts`）。tldraw 用分包做到同样的事，Forma 用测试，够用。
- 小步重构，每步一个 PR。Excalidraw 插件的规矩几乎一样（它叫 Incremental Refactoring Protocol）。

**两个可以偶尔跑的检查（不进 CI）：**

- dependency-cruiser：查循环引用。今天的结果是 0 个运行时循环，3 个只在类型上的循环，都绕着 `viewhost.ts`。
- knip：查没人用的代码。今天的结果是 1 个没用到的依赖（`prosemirror-transform`）、45 个没人用的导出、0 个没人用的文件。可以交给一个 Haiku 线程清理。

## 来源，以及哪些核实过

**怎么读“核实”：**

- **读代码确认**：我打开了那个文件，看到了那一行。
- **跑过确认**：我运行了一个检查，看到了结果。
- **推断**：从代码或别人的文章推出来的，没有在真设备上试。

这次没有做的：没有在真的 Obsidian 里开 Forma，没有做两台设备的同步测试，没有在 iPhone 或 WebKit 上试。所以“发现 1”的后果（手机改的内容被电脑盖掉）是从代码推断的，代码本身是读过确认的。

### 读了源码的项目（克隆到本地读，记下了版本）

| 项目 | 版本 | 读了什么 |
| --- | --- | --- |
| [obsidian-excalidraw-plugin](https://github.com/zsviczian/obsidian-excalidraw-plugin) | `a5c98c1` | `ExcalidrawView.ts`、两组 managers、`AGENTS.md`、`CODING_STANDARDS.md`、`RefactorPlan.md`、文件保存生命周期设计文档、`eslint.config.mts`、`docs/agent-workflows/` |
| [obsidian-kanban](https://github.com/mgmeyers/obsidian-kanban) | `5134c05` | `KanbanView.ts`、`StateManager`、`main.ts` 里每个文件一个状态、每个窗口单独挂载 |
| [tldraw](https://github.com/tldraw/tldraw) | `4ef85f2` | `Editor.ts`、15 个 managers、`HistoryManager`、`ShapeUtil`、只画看得见的形状那一段、`AGENTS.md`、PR 模板、`skills/`、两个 `SPEC.md` |
| Forma `main` | `f02566d` | 上面各节引用的文件和行号 |

### Obsidian 官方

- [弹出窗口指南](https://docs.obsidian.md/plugins/guides/pop-out-windows)
- [插件规范](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines)
- [手机开发](https://docs.obsidian.md/Plugins/Getting+started/Mobile+development)
- [延迟加载的视图](https://mintlify.com/obsidianmd/obsidian-api/guides/deferred-views)（API 文档的镜像）
- [Obsidian Sync 冲突规则](https://obsidian.md/help/sync/troubleshoot)：Markdown 会合并，其他文件“最后修改的赢”
- [JSON Canvas 介绍](https://obsidian.md/blog/json-canvas/) 和 [规范 1.0](https://jsoncanvas.org/spec/1.0/)
- [官方 lint 插件 eslint-plugin-obsidianmd](https://github.com/obsidianmd/eslint-plugin)（我用的是 0.6.0）

### 白板和画布应用（只读了公开文章，没有源码，都算推断）

- Figma：[多人协作是怎么做的](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)、[自动保存](https://www.figma.com/blog/behind-the-feature-autosave/)
- Atlassian：[Confluence 白板的渲染](https://www.atlassian.com/blog/atlassian-engineering/rendering-like-butter-a-confluence-whiteboards-story)
- Canva：[实时鼠标指针](https://www.canva.dev/blog/engineering/realtime-mouse-pointers/)（只讲了协作通道，没有讲白板结构）
- Miro、XMind、OneNote、Heptabase：没有找到讲内部结构的可靠文章，报告里没有引用它们。

### 其他开源项目（读了文档或 PR，没有通读源码）

- Excalidraw：[撤销改成记差异的 PR 7348](https://github.com/excalidraw/excalidraw/pull/7348)
- tldraw：[PR 3364](https://github.com/tldraw/tldraw/pull/3364)
- BlockSuite（AFFiNE）：[以文档为中心](https://blocksuite.io/blog/document-centric)、[白板的数据结构](https://blocksuite.io/components/editors/edgeless-data-structure)
- Logseq：[为什么做数据库版](https://discuss.logseq.com/t/why-the-database-version-and-how-its-going/26744)
- AppFlowy：官方文档里 Database view 一节（一份数据，多个视图）
- simple-mind-map：[介绍](https://wanglin2.github.io/mind-map-docs/en/start/introduction.html)

### 坑和工具

- [WebKit bug 23113](https://bugs.webkit.org/show_bug.cgi?id=23113)：`foreignObject` 里的 `position`、`transform`、`opacity` 在苹果的引擎上会画错位置，至今没修
- [论坛：adapter.write 之后缓存被截断](https://forum.obsidian.md/t/vault-cache-truncation-after-adapter-write/113139)（没有结论，只作旁证）
- [gapmiss/obsidian-plugin-skill](https://github.com/gapmiss/obsidian-plugin-skill)（只读了说明）
- [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) 和 [knip](https://knip.dev)
- Reddit 和 Stack Overflow：搜过，没有找到比官方文档更具体的内容。

### 我自己跑的检查

| 检查 | 结果 |
| --- | --- |
| 官方 lint（169 个文件） | 结果在“发现 3”的表里 |
| 不换行空格缩进（`note/markers.ts:24`） | 两个不换行空格算出缩进 0，两个普通空格算出 2。跑过确认是 bug。对真实粘贴的影响是推断 |
| dependency-cruiser | 0 个运行时循环，3 个类型循环 |
| knip | 1 个没用到的依赖，45 个没人用的导出 |
| 撤销和保存计时（造出来的导图，云端机器） | 500 个 Node：记一步 0.6 毫秒，压缩 2.8 毫秒；2,000 个：2.4 和 9.9 毫秒；5,000 个：5.9 和 15.6 毫秒。手机会慢几倍，没有测 |
| 没有跑的 | 类型检查、单元测试、smoke（上一次审查跑过，这次没有改代码） |
