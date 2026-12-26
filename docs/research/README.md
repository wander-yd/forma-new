# 调研索引：研究过哪些 App，结论在哪里

**状态：一直在用。** 每次研究别的 App 怎么做（REA），先看这一页，做完加一行。目的：同一个 App 不要查第二遍。

## 怎么用

1. **动手查之前**：在下面两张表里找题目和 App。已经有了就先读那份文档，只查还缺的部分。
2. **查完之后**：
   - 一个功能的小调研：继续写在那个功能的设计文档里（`docs/design/`），然后在“按题目”表里加一行。
   - 跨功能的大调研（架构、同步、整体对比）：在这个文件夹里新建一个文件，再加一行。
   - “按 App”表里，给每个看过的 App 补上新文档的名字。
3. **写法**：用自己的话写结论，带来源链接和日期，说明哪些是读到的、哪些是推断。不放反编译的代码、安装包、别的 App 的截图（[CLAUDE.md](../../CLAUDE.md) 第 11 条）。
4. 查不到的也写下来（例如“Reddit 从这里打不开”），下一个人就不用再试。

## 按题目

| 题目 | 日期 | 看了哪些 | 一句话结论 | 文档 |
|---|---|---|---|---|
| 看 EPUB 和 Word：現成的插件、程式庫、手機和電腦接著讀 | 2026-12-26 | Obsidian 插件 Book Reader（讀了原始碼）、Leaf Reader、Omni Book Reader、Tome Reader、Office Reader、Office Viewer、Word Viewer（只看插件頁）；foliate-js、epub.js、docx-preview、mammoth（跑過或打包過）；Reading Log、Liseur（讀了程式） | 沒有一個插件認得手機 Reading app 的進度；Book Reader 會把 PDF 也接過去；Reading Log 不用改就讀得到 Forma 寫的同格式檔案；docx-preview 最像 Word，但分頁不一樣；書裡的 script 放進 iframe 會跑到外面 | [read-books](../design/read-books.md) |
| 書裡畫重點：怎麼存、怎麼在另一台找回來 | 2026-12-26 | Liseur（手機 Reading app 的底子）、Leaf Reader、Reading 專案和 KOReader 交換重點的程式（讀了）；Book Reader（只看說明） | 手機存「字、前後的字、在章裡的哪裡」，KOReader 存「哪一段第幾個字」；用字找，1,000 段對 998 段；CSS Custom Highlight 畫了頁不會動 | [read-highlights](../design/read-highlights.md) |
| 做成自己的 app：外壳、安装、签名、更新、费用；两个程序同时存一个文件 | 2026-12-26 | Tauri 2、Electron、Capacitor（没有细读）、装在桌面的网页版；微软（签名、Smart App Control）、Android（开发者验证、所有文件）；Obsidian（Android、URI） | Tauri 一套外壳管 Windows 和 Android，费用 0；没有签名的 app 会被 Smart App Control 挡住；Android 2027 年起查开发者身份；两个程序开同一个文件，现在的保存会悄悄丢改动（模拟） | [standalone-app](../design/standalone-app.md) |
| 文件列表：手机上一次选几个、搬走，哪些文件看得到 | 2026-12-26 | Obsidian（设置、文件类型帮助页，三帖论坛）、Explorer Multi-Select 和 Notebook Navigator（插件页，没有试）、Syncthing（问答、冲突）、Tauri opener（说明） | Obsidian 手机版没有多选，插件 Explorer Multi-Select 有（只在它自己的 Files 列表里）；Obsidian 默认只列认识的类型，点开头的打开设置也不显示 | [standalone-app](../design/standalone-app.md) 第 13 节 |
| Obsidian 的 properties、tag 和 Bases 能不能在别的程序里用 | 2026-12-26 | Obsidian（Properties、Bases 的写法、函数、Views 帮助页）、obaq、mdbasequery（只读说明） | `.base` 是公开写明的 YAML 加 68 个函数，资料在笔记的 properties 里，别的程序能读同一份；引擎没有公开；两个公开的程序都还新，拿来对答案 | [standalone-app](../design/standalone-app.md) 第 8 节 |
| 流程图和 Mermaid：代码变成图、点着改、手机上怎么做 | 2026-12-26 | Miro、draw.io、tldraw、Excalidraw、Whimsical、FigJam、XMind（教程）、Mermaid Flow 和 Advanced Canvas（Obsidian 插件）、Obsidian 1.15（Pele，npm 包实际跑过） | 只有 Miro 和 Mermaid Flow 让图和代码一直是同一份；别家变成形状后就和代码断开。Obsidian 1.15 起用 Pele 画，插件可以直接用 | [../design/flowchart.md](../design/flowchart.md) |
| 几个人同时编辑一张图：谁的改动算、撤销、同一段字、没有账号的朋友 | 2026-12-26 | Figma（作者的文章）、Excalidraw（官方博客，早期）、tldraw sync（文档）、Liveblocks（撤销的文章）、Miro（访客帮助页）、XMind（分享说明）、OneNote（微软问答）；Obsidian 插件 Relay、Peerdraft、Live Share（插件页）；Cloudflare Durable Objects（价格、限制、WebSocket） | Figma 按每样东西的每一项算，后到的赢，同一段字不合并；撤销只撤自己的；OneNote 同一段字同时改会出冲突页；Peerdraft 的朋友用浏览器改、不用账号；XMind 没写两个人改同一个 topic 会怎样 | [../design/edit-together.md](../design/edit-together.md) 第 3 节 |
| 界面和操作第二次检查：选中东西时的工具栏、几种视图的头部、缩放数字、手机上新建 | 2026-12-25 | OneNote（Format a table、缩放的帮助页）、Notion（Views, filters, sorts & groups；Workspaces on mobile）、XMind（Zoom 说明；手机版只找到 2018 年的官方博客） | OneNote 点进表格就多出表格的标签页；Notion 每种视图顶上是同一排控件和一个设置菜单；XMind 和 OneNote 都显示缩放百分比；Notion 手机底栏一直有新建。没查到：XMind 现在手机工具栏的官方说明、Notion 空白页提示的官方说明 | [../design/ui-ux-review-2.md](../design/ui-ux-review-2.md) 第 5 节 |
| 打字认出时间（“明天下午 3 点”），Today、Upcoming、存下来的筛选 | 2026-12-24 | Todoist（认日子、日期写法、Today、Upcoming、Filters 五页帮助）；chrono-node（在本地跑过中文和英文） | Todoist 自动认，有底色，点一下变回字；Today 把过期的单独一段；chrono-node 的中文会把“两点心”“一点都不难”认成几点，也没有“整个星期” | [../design/todoist-style.md](../design/todoist-style.md) |
| 优先级和 Sprint 的关系，Someday（以后再说）放哪里 | 2026-12-24 | Todoist（优先级帮助页）、Linear（cycle 帮助页）、Things 3（Today、Anytime、Upcoming、Someday 帮助页） | 三家都不把优先级当成 Sprint：Todoist 只排序，Linear 自动加进来的看“开始做了没有”；Things 的 Someday 单独一张清单，不混进平常的 | [priority-as-time](../design/priority-as-time.md) 第 3 节 |
| 把图一段一段全屏放出来（Pitch、幻灯片） | 2026-12-24 | XMind（Pitch Mode 说明、三帖用户请求）、SimpleMind（slideshow 问答）、iThoughts（说明）、Obsidian Advanced Canvas（README）；WebKit、Android、web.dev 关于全屏和屏幕不关 | XMind 从图直接变成一步一步，不用另外做；用户抱怨不能换次序、样子变了、动画慢；iPhone 网页不能真的全屏 | [pitch-mode](../design/pitch-mode.md) 第 6、7 节 |
| 手机上盖一层全屏画面：返回键、全屏、侧栏手势 | 2026-12-26 | Obsidian 1.16.2（读了发布包里的脚本）、Capacitor（`BridgeWebChromeClient.java`） | Android 返回键交给最后开的那个 `Modal`、菜单之类；手势不理带 `data-ignore-swipe` 的元素；Capacitor 一进网页全屏就退出 | [pitch-mode](../design/pitch-mode.md) 第 11 节 |
| 用笔画画：笔迹跟不跟着东西走、手写笔和手指怎么分、延迟 | 2026-12-24 | OneNote（微软论坛、更新说明、帮助）、Excalidraw（公开源码 `App.tsx`）、Excalidraw 的 Obsidian 插件（两个 issue、论坛）、tldraw（文档）、Miro（一帖）、XMind（Draw to Map 说明） | OneNote 的笔迹固定在页面上，字一动就对不上，2024 年起画在图片上的才跟着图片；Excalidraw 第一次碰到笔就换成笔模式，手指不再画；它的 Obsidian 插件在三星平板上，悬着的笔会被当成手指；XMind 在导图上直接画：没查到 | [../design/drawing.md](../design/drawing.md) |
| 用链接分享给别人看、一起编辑、服务器和月费 | 2026-12-24 | Excalidraw（官方博客、社区帖子）、Obsidian Share Note 插件（文档）、tldraw sync（文档）、Relay 插件（插件页）、Obsidian Publish（价格）；Cloudflare、Vercel、Supabase、Hetzner 的价格 | Excalidraw 免费链接是那一刻的副本，加密，钥匙在 `#` 后面；Share Note 更新后链接不变、能删除，但附件不加密；tldraw 由服务器保管正本，所以不能加密内容；Cloudflare 免费版不用填卡就能存 5 GB，也能当以后的房间 | [../design/share-link.md](../design/share-link.md) |
| 自由连线：从一样东西拉一条线到另一样 | 2026-12-24 | XMind（Relationship 新旧说明、两帖用户请求）、Excalidraw（公开源码 `binding.ts`、直角箭头文章）、Obsidian Canvas（帮助、论坛）、Miro（一帖）、iThoughts（说明） | 选一个再点另一个，或从边上拖过去；XMind 折起后线全部不见，用户要它接到看得见的上级；Canvas 的线固定在一边，搬动后穿过卡片；Miro 鼠标经过就出圆点，常误拉；直角绕路最难做 | [../design/connectors.md](../design/connectors.md) |
| 在 space 里看 PDF、原地翻页 | 2026-12-24 | Obsidian（`loadPdfJs` 文档、论坛）、Obsidian Canvas（论坛）、Miro（社区帖子）、OneNote（支持文档）、Heptabase（帮助页） | Obsidian 把 PDF.js 正式开放给插件；Miro 一份 PDF 原地翻页、各翻各的，拆成一页一页会变慢；OneNote 把每一页排成一张图；手机上同时画很多 PDF 会让 Obsidian 关掉 | [../design/read-pdf.md](../design/read-pdf.md) |
| 点图出现按钮、裁剪 | 2026-12-24 | OneNote（Windows 预览版的裁剪，只读到报道）、Google Docs（帮助页） | 都是选中图、按 Crop、拖把手，Enter 或点外面完成；原图留着，可以还原 | [picture-tools](../design/picture-tools.md) 第 2 节 |
| 框住几样东西（boundary、summary、分组框） | 2026-12-23 | XMind（Boundary、Summary、Zone 的说明，用户帖子）、Obsidian Canvas（帮助、论坛、JSON Canvas 格式）、FigJam（Section）、iThoughts（boundary 和 group）、Miro（frame，只读到一帖） | 大家都分两种：树里的框贴着 Node 走，自由的框有自己的大小、按位置算在里面；XMind 的 Zone 能折起，Canvas 不能、一直有人要；XMind 排序后框会框错，因为记的是第几个；遇到折起、筛选时怎样，没有一家写 | [../design/boundary-summary.md](../design/boundary-summary.md) |
| 同一份任务，几个样子（view）：什么共用，删一张会怎样 | 2026-12-23 | Notion（linked database）、Coda（connected view）、Trello（mirror card）、Miro（synced copy），都是帮助页 | 内容共用，筛选各自的；Trello 的镜子上不能删；原来的没了，副本留着并写一句话 | [add-view](../design/add-view.md) |
| 时间层级（年、季、月、周、天）、模糊的日期、Gantt 怎么拖 | 2026-12-23 | Linear（更新记录）、NotePlan（帮助、用户请求）、Klaar（Obsidian 插件，论坛）、Sunsama（需求墙）、Todoist 和 Things 3（帮助：开始日和截止日）、XMind（Gantt 两份说明） | Linear 的日期可以只到月、季、年；NotePlan 把周的任务显示在每一天上方；过期的大家都不自动搬；XMind 的 Gantt 拖中间改日期、拖一头改长短；模糊的日期在 Gantt 上怎么画，没有一家写 | [../design/planner-levels.md](../design/planner-levels.md) 第 12 节 |
| 画布上的一段文字变成独立的 `.md`，就地改，显示属性；看板写成 Markdown | 2026-12-23 | Obsidian Canvas（帮助页、论坛）、Kanban 插件（社区页、源码 `list.ts`）、Obsidian Tasks（状态）、Excalidraw 插件（README）、Obsidian 插件指南和 1.12 更新说明；Heptabase、AFFiNE 没读到转换的页面 | Canvas 一步变成文件，但没写怎么变回去；属性要默认折起；Kanban 插件整份重写会丢掉别的段落；写 `.md` 用 `Vault.process`，写完读回核对 | [../design/embedded-markdown.md](../design/embedded-markdown.md) |
| 顶栏跟着层走、Display 面板、隐藏已完成和筛选 | 2026-12-20 | Todoist（Display 面板，主人截图）、Dynalist（Hide checked items）、Workflowy（勾号按钮）、XMind（Topic Filtering）、MindManager（淡掉不符合的，只看到标题） | 大家把“隐藏已完成”做成一个开关，Dynalist 能按文档存；XMind 筛选时其余的藏起来，MindManager 有淡掉的做法；父项完成而子项没完成时怎样，没有一家写，Forma 定为留着变灰 | [../design/top-bar-display.md](../design/top-bar-display.md) |
| 页面列表：子页嵌套、手动排序（OneNote 右边那一栏） | 2026-12-19 | OneNote（Create a subpage、Organize your notes）、Notion（侧栏、子页）、Notebook Navigator 3.6.2（读源码：文件夹笔记、手动排序、菜单 API） | OneNote 的子页是页上的层次，不是容器，升级降级不改位置；Notion 是真容器，删上级子页一起进 Trash；Notebook Navigator 的文件夹笔记和手动排序只给 Markdown，`.forma` 拿不到，所以 Forma 自己做列表，层次和顺序存在每页文件里 | [../design/page-tree.md](../design/page-tree.md) |
| 一个视图里显示几个文件的任务，改了写回原文件（Sprint、看板读门后面的文件） | 2026-12-19 | Obsidian Tasks（贡献者文档、源码 `File.ts`、issue #1016）、Dataview（官方 Query Types、论坛两帖）、MindManager（Map Roll-up 社区问答和提议）、Jira（Atlassian 知识库、社区）；Logseq 查询里直接改：没查到 | 写回大家都做，难在找到原来那一个：Tasks、Dataview 按文字和行号找，文字一变就找不到；查询里点的勾不能撤销（Tasks #1016）；MindManager 的 roll-up 是复制，不写回、刷新丢改动；Jira 一个 Sprint 跨几个项目是常态。Forma 按 id 写回，不复制 | [../design/master-behind-doors.md](../design/master-behind-doors.md) 第 3 节 |
| 跨两个文件的操作（把内容搬到另一个文件）怎么撤销 | 2026-12-19 | VS Code（维护者的测试计划和 issue）、Obsidian（Note composer 帮助页；论坛上的文件移动撤销请求）、Dynalist（官方论坛回答）、MindManager（官方博客：Send To New Linked Map）、XMind（New Sheet from Topic、Merge Xmind Files）、Logseq（issue）；Notion、Roam、Workflowy 没查到一手资料 | 用文件的工具没有一家把"搬到另一个文件"做成可靠的撤销（Dynalist 明说太复杂，撤销后变两份）；VS Code 只在所有文件都开着而且没再变过时才跨文件撤销，否则放弃；Forma 的搬动不进撤销，用明确的"搬回来"（主人 12-19 选定） | [2026-12-19-review.md](2026-12-19-review.md) 第 3 节 |
| 层次的路径栏：一行路径、下拉、往上一层、手机上怎么放 | 2026-12-18 | Windows 文件管理器、Finder（Path Bar、Apple 设计指南）、VS Code（breadcrumbs）、Notion（同一层下拉）、Workflowy、Notebook Navigator、iPhone 长按返回；XMind、Logseq、Heptabase 用已有的 | 大家都是一行路径、点段就去、一个固定的“往上”；“这一层里有什么”放在段旁边的下拉里，没有一家做第二排标签；手机用长按返回出清单 | [../design/path-bar.md](../design/path-bar.md) |
| 大图的层次和跳转，一样东西不维护两份（进入一层、门、镜像） | 2026-12-18 | Workflowy（放大、路径、Mirror）、Logseq（block embed 和 reference）、Roam、Obsidian（嵌入）、Notion（Synced block）、XMind（Drill Down）、MindManager（Send To New Linked Map、Map Roll-up）、Heptabase（子白板、同一张卡在几个白板） | 层之间走大家都是"进入一项 + 路径"；一份内容放几处分两派：门或链接（以文件为单位的 MindManager、XMind）和活的副本（一个数据库的 Workflowy、Logseq、Notion）；MindManager 没有内置副本，Roll-up 会重复计算 | [../design/map-levels.md](../design/map-levels.md) |
| 门和链接能不能合并、一份内容几处出现时算哪一处 | 2026-12-23 | Tana（owner 和 reference）、Notion（Link to page 和 @）、Workflowy（Mirror）、OneNote（Loop 组件） | Tana 每个 Node 一个 owner，别处是 reference；Notion 整块链接像子页、句中提及像超链接；Forma 两扇门今天就只算一次 | [../design/map-levels.md](../design/map-levels.md) 第 12 节 |
| 页面式 Forma space：左上角标题 = 文件名，没有中心 Node | 2026-12-18 | OneNote（支持文档）、Obsidian（inline title、社区插件页） | OneNote 每页左上标题 + 建立日期时间，无标题叫 Untitled page；Obsidian 标题就是文件名 | [../design/page-space.md](../design/page-space.md) |
| 撤销和保存怎么不复制整份文档 | 2026-12-17 | Excalidraw（`store.d.ts` 的接口和注释）、tldraw（文档：History、Persistence）、TanStack Query（`replaceEqualDeep`）、Obsidian（`requestSave` 延后 2 秒）；Immer 没读到一手文档 | 没有一家每改一下就把整份文档转成文字：要么按记录存差，要么留一份快照、只克隆变了的部分、没变的沿用旧对象 | [../design/undo-save-shared.md](../design/undo-save-shared.md) 第 4 节 |
| 改一下只重画改了的部分（增量重画） | 2026-12-17 | tldraw（文档：性能、signals）、simple-mind-map（更新记录、API）、tidy-tree（源码 `partial_layout`）、Excalidraw（`ShapeCache` 接口）；XMind、MindNode、OneNote 只看行为 | 大家按 id 留着元素，只更新钥匙或依赖变了的；树排版只重算从改动处到根的那条链；Excalidraw 的缓存怎么失效接口里没写 | [../design/incremental-redraw.md](../design/incremental-redraw.md) |
| 界面和操作全面检查：看全图的键、快捷键在哪里查、Esc 结束打字、选中直接打字 | 2026-12-16 | Obsidian Canvas（官方说明）、XMind（官方说明）、Miro（官方快捷键表）；其余用已有的调研 | Canvas 用 Shift+1 看全图、Shift+2 看选中的，Miro 用 Alt+1、Alt+2；两者都有一张能查的快捷键表；Canvas 按 Esc 是结束编辑；XMind 点一下 topic 再打字就替换标题。XMind 按 Esc 是保留还是丢掉，官方说明没写 | [../design/ui-ux-review.md](../design/ui-ux-review.md) 第 4 节 |
| 只在自己的界面里生效的快捷键 | 2026-12-23 | Excalidraw 插件（设置里的 Hotkey overrides）、VS Code（快捷键的 when 条件） | 在自己的界面里听自己的键，别处还是原来的；Forma 做成 Settings 里的 Keys in Forma，撞键时写出撞到谁 | [../decisions.md](../decisions.md)（Keys in Forma） |
| 换语言或框架、Rust + GPUI、AI 改写库、个人代码库 | 2026-12-16 | GPUI（Zed）、GPUI Kit、gpui-mobile、Zed、Discord、tldraw、simple-mind-map、MiniJinja 的 Go 版、RepoMod-Bench | 不换语言：实测慢在“改一下就全部重画”，不在 TypeScript；GPUI 官方没有手机，也没有富文本编辑器和画布组件；AI 改写只适合有测试的纯计算库 | [language-and-gpui.md](language-and-gpui.md) |
| 缩得很小时的画法（细节层次）、量标题的速度 | 2026-12-16 | Obsidian Canvas（论坛）、tldraw（文档）；XMind 没查到可靠资料 | Obsidian Canvas 缩小到一定程度就不显示卡片内容，有阈值设置；tldraw 按缩放减少细节（去阴影、虚线变实线）；Forma 的大图慢在每次重量全部标题 | [../design/big-map-open.md](../design/big-map-open.md) |
| 大图只画屏幕上的部分（剔除） | 2026-12-16 | tldraw（文档）、Obsidian Canvas（已有记录） | tldraw 只画和屏幕重叠的形状，选中的和正在编辑的永远画，屏幕移动时一点一点更新；在屏幕边上反复建拆元素会卡，所以要留余量 | [../design/draw-visible.md](../design/draw-visible.md) |
| Node 标题打字时能做什么（对照笔记框） | 2026-12-16 | XMind、OneNote | XMind 2023 起一个 topic 里的部分文字可以有不同样式，Ctrl+K 加链接；OneNote 所有文字同一个编辑器 | [../design/node-title-editing.md](../design/node-title-editing.md) |
| 很高的分支：大纲、只看一个分支、分栏、小地图 | 2026-12-16 | XMind、MindNode、MindManager、Ayoa、MindMup、Miro、Workflowy、Logseq、OneNote、Obsidian Canvas | 大家靠“只看一部分 + 同步大纲 + 跳转”，不靠把图摊开；只有 XMind（一个分支换结构）和 Workflowy（Board）真的改排法 | [../design/outline-view.md](../design/outline-view.md) |
| 网页版能做什么：打开本机文件夹、允许能不能一直有效、文件变了的通知、Android 上写入是否完整 | 2026-12-16 | Chrome（电脑和 Android）、Safari、Android 文件夹选择器 | Android 的 Chrome 能开文件夹但写入不保证完整，没有变化通知；装成 App 后允许一直有效（电脑上确认，Android 待测）；iPhone 不行 | [../design/web-shell.md](../design/web-shell.md) |
| 架构路线、Markdown 存储、导航栏、启动速度、同步 | 2026-12-16 | Notebook Navigator、Excalidraw 插件、Kanban 插件、Obsidian、Logseq、Anytype、Remotely Save、LiveSync、Syncthing、Tauri、Capacitor、Electron、Everything | 插件为主，加一个网页版外壳试验；不 fork Notebook Navigator；先做搜索副本，不改文件格式；补一个缺口让合并不依赖 Syncthing | [architecture-routes.md](architecture-routes.md) |
| Forma 能不能脱离 Obsidian | 2026-12-15 | Tauri 2、Capacitor、Electron、网页版 | 约 85% 的代码和 Obsidian 无关；先包一层平台接口（S1 到 S7，已做完），再做外壳 | [standalone-assessment.md](standalone-assessment.md) |
| 代码结构对照成熟项目 | 2026-12-15 | Excalidraw 插件、obsidian-kanban、tldraw（读了源码）；Excalidraw、AFFiNE、JSON Canvas、Logseq、AppFlowy、simple-mind-map、Figma、Confluence 白板（读了文章） | 模块拆得够好，最大的差距在“文件、内存、多个窗口”（已由 N4、N5、N5b 修好） | [mature-apps-review.md](mature-apps-review.md) |
| 安全保存和同步 | 2026-12-15 | obsidian-kanban、Excalidraw 插件、Syncthing | 每个文件一份文档；认自己的写入靠比内容，不靠定时器 | [../design/file-sync.md](../design/file-sync.md) 第 2 节 |
| 看板的卡片界面 | 2026-12-14 | Jira、Linear、Trello、ClickUp、GitHub Projects、Notion、Obsidian Kanban 插件 | 卡片显示哪些信息可选、紧凑模式、标题最多两行 | [kanban-ui-research.md](kanban-ui-research.md)，决定在 [../design/kanban-card-display.md](../design/kanban-card-display.md) |
| 看板的列和拖动 | 2026-12-10 | Obsidian Bases、Obsidian Kanban 插件、Trello、Tana、Workflowy | 列来自一个字段，拖动就是改这个字段；看板是大纲的另一种看法 | [../design/kanban.md](../design/kanban.md) |
| 分支拖到卡片上、子任务换上级 | 2026-12-15 | Jira、Trello、Notion、ClickUp | 拖到卡上变子任务要有明显亮起的目标和撤销 | [../design/kanban-branch-to-card.md](../design/kanban-branch-to-card.md) |
| Sprint | 2026-12-14 | Linear、Jira、Notion、Plane、ClickUp、GitHub Projects、Todoist、Sunsama、Obsidian Sprint 插件 | 一次一个 Sprint；没做完的怎么办由用户选 | [../sprint-findings.md](../sprint-findings.md)，决定在 [../design/sprint-view.md](../design/sprint-view.md) |
| Sprint 里的泳道 | 2026-12-15 | Jira、Linear | 见文档 | [../design/sprint-lanes.md](../design/sprint-lanes.md) |
| 标签 | 2026-12-15 | XMind、Obsidian、Todoist、Workflowy、Trello、Notion | 打字时提示用过的标签；点标签就筛选；自动配色 | [../design/tags.md](../design/tags.md) |
| 打字设标签和优先级、悬停按键 | 2026-12-15 | Todoist、TickTick、Things 3、Obsidian Tasks、Linear、Trello | `@` 是标签，`!1` 是优先级，`#` 留给分支 | [../design/typing-tags-priority.md](../design/typing-tags-priority.md) |
| 看板里打字找卡 | 2026-12-23 | Linear、Trello、GitHub Projects | 在原地过滤，只留符合的卡；清空就全部回来 | [../design/search.md](../design/search.md) |
| 搜索里的筛选 | 2026-12-15 | Todoist、TickTick、Things 3、Linear、GitHub Projects、Obsidian 搜索、Obsidian Tasks、Notion | 符号变成筛选条，不做完整的查询语言 | [../design/search-filters-research.md](../design/search-filters-research.md) |
| 笔记框和 Node 之间的链接 | 2026-12-15 | OneNote、Obsidian、Logseq、Roam、Tana、Scrapbox、Heptabase、Miro | 像 OneNote：Ctrl+K 和 Copy link；地址用 Obsidian 的 `[[#^编号]]` 写法 | [../design/internal-links.md](../design/internal-links.md) |
| 手机上的整体体验 | 2026-12-10 | XMind Android、MindNode、Workflowy、Todoist、Notion | 手机不硬看整张画布：大纲、聚焦分支、快速记录 | [../design/phone-experience.md](../design/phone-experience.md) |
| 手机上看和改笔记 | 2026-12-14 | OneNote Android、Obsidian Canvas 手机版、AFFiNE、Milanote、Heptabase、Apple Notes、Notion | 半屏的笔记页，先看后改；不在小画布上原地改 | [../design/phone-notes.md](../design/phone-notes.md) |
| Node 上的笔记标记和悬停预览 | 2026-12-15 | XMind、MindManager、Obsidian、Notion | 标题后一个小图标，悬停有延迟的预览窗 | [../design/note-preview.md](../design/note-preview.md) |
| 文件名跟着中心 Node | 2026-12-15 | Obsidian、XMind、Notion、OneNote、Apple Notes、Syncthing | 标题确认后才改名，用 Obsidian 自己的改名 | [../design/file-name-follows-root.md](../design/file-name-follows-root.md) |
| 图片裁剪 | 2026-12-15 | Canva、Obsidian Canvas、tldraw | 边是裁剪，角是改大小（Canva 的做法） | [../design/free-attachments.md](../design/free-attachments.md) |
| 附件 | 2026-12-11 | OneNote、Obsidian | 见文档 | [../design/attachments.md](../design/attachments.md) |
| 顶部格式栏、高亮颜色 | 2026-12-15 | OneNote、Notion、Excalidraw、tldraw、Miro | 像 OneNote 的 Home 功能区，一直显示 | [../design/top-toolbar.md](../design/top-toolbar.md)、[../design/highlight-colours.md](../design/highlight-colours.md) |

## 按 App

想知道“这个 App 我们看过什么”，从这里找。

| App | 看过的方面 | 文档 |
|---|---|---|
| Obsidian Canvas、Kanban、Tasks、Excalidraw 插件（和 `.md` 有关的部分） | 文字卡变成文件、卡片上的属性、看板的 Markdown 写法、`[/]` 状态、嵌入 `.md` 的大小、写笔记的接口 | [../design/embedded-markdown.md](../design/embedded-markdown.md) |
| Obsidian 的 EPUB 和 Word 插件（Book Reader、Leaf Reader、Omni Book Reader、Tome Reader、Office Reader、Office Viewer、Word Viewer） | 支援的格式、手機、進度存在哪裡、接管哪些檔案 | [../design/read-books.md](../design/read-books.md) |
| Obsidian Tasks、Dataview 插件 | 查询结果里打勾写回原文件、按文字找行、不能撤销 | [../design/master-behind-doors.md](../design/master-behind-doors.md) |
| Dynalist | 跨文档搬动的撤销（每个文档自己的撤销，不撤另一个文档）；隐藏勾掉的项目（按文档或全局） | [2026-12-19-review.md](2026-12-19-review.md)、[../design/top-bar-display.md](../design/top-bar-display.md) |
| VS Code | 跨文件撤销的条件（文件都开着、没再变过，否则只撤当前文件）；路径栏在 path-bar | [2026-12-19-review.md](2026-12-19-review.md) |
| XMind | 标签、笔记标记、文件名、手机大纲、框选和多选、Show Branch Only、Outliner、一个分支换结构、topic 里的部分文字格式和 Ctrl+K 链接、选中 topic 后直接打字、Drill Down、Boundary、Summary、Zone、缩放控件在右下角并显示百分比、手机版右上角的插入和样式 | tags、note-preview、file-name-follows-root、phone-experience、outline-view、node-title-editing（都在 `../design/`）；拆安装包的笔记没有公开，不在仓库里、ui-ux-review、map-levels、planner-levels、boundary-summary、ui-ux-review-2 |
| OneNote | 链接、手机笔记、附件、格式栏、高亮、分区标签、所有文字同一个编辑器、子页和页面顺序、选中表格时多出的 Table 标签页、View 里的缩放 | internal-links、phone-notes、attachments、top-toolbar、highlight-colours、outline-view、node-title-editing、page-tree、map-levels、picture-tools、read-pdf、ui-ux-review-2 |
| Obsidian（本体） | 搜索读哪些文件、Sync 规则和价格、手机启动时间、标签名、Canvas（含没有小地图）、Bases 看板、链接写法、标签、Canvas 的缩放键和快捷键帮助、嵌入 `![[...]]` | [architecture-routes.md](architecture-routes.md)、kanban、internal-links、tags、search-filters-research、phone-notes、outline-view、ui-ux-review、map-levels |
| Obsidian Kanban 插件 | 存储（一个 `.md`）、每个文件一份状态、卡片界面 | [mature-apps-review.md](mature-apps-review.md)、file-sync、kanban、[kanban-ui-research.md](kanban-ui-research.md) |
| Excalidraw 插件 | 保存和外部改动、`.excalidraw.md` 的利弊 | [mature-apps-review.md](mature-apps-review.md)、file-sync、[architecture-routes.md](architecture-routes.md) |
| Notebook Navigator | 许可证、大小、缓存、启动代价、没有路径栏（树 + 清单，手机一次一栏）；文件夹笔记和手动排序只给 `.md`、菜单 API、文件夹颜色 API | [architecture-routes.md](architecture-routes.md)、path-bar、page-tree |
| Explorer Multi-Select（Obsidian 插件） | 手机长按选几个、Move；没有试过 | [../design/standalone-app.md](../design/standalone-app.md) |
| Chrome（电脑和 Android）、Android 文件夹选择器 | 网页打开本机文件夹、允许、变化通知、写入是否完整、哪些文件夹选不到 | [../design/web-shell.md](../design/web-shell.md) |
| Tauri、Electron | 外壳、自动更新、大小、Android | [../design/standalone-app.md](../design/standalone-app.md) |
| Obsidian Bases、obaq、mdbasequery | `.base` 的写法、函数、在 Obsidian 外面算 | [../design/standalone-app.md](../design/standalone-app.md) |
| tldraw | 代码分层、裁剪、工具栏、只画看得见的形状、只重画改了的形状、撤销存记录的差 | [mature-apps-review.md](mature-apps-review.md)、free-attachments、top-toolbar、[language-and-gpui.md](language-and-gpui.md)、[../design/draw-visible.md](../design/draw-visible.md)、[../design/incremental-redraw.md](../design/incremental-redraw.md)、[../design/undo-save-shared.md](../design/undo-save-shared.md)、[../design/share-link.md](../design/share-link.md)（同步） |
| Excalidraw（本体） | 形状缓存；Store 留快照、只克隆变了的元素、撤销存差；箭头怎样接在形状上 | [../design/connectors.md](../design/connectors.md)、[../design/incremental-redraw.md](../design/incremental-redraw.md)、[../design/undo-save-shared.md](../design/undo-save-shared.md)、[../design/share-link.md](../design/share-link.md)（分享链接、一起编辑） |
| Share Note、Relay（Obsidian 插件） | 分享一篇笔记的链接、更新和删除；几个人一起编辑、价格 | [../design/share-link.md](../design/share-link.md)、[../design/edit-together.md](../design/edit-together.md) |
| Peerdraft、Live Share（Obsidian 插件）、Liveblocks | 朋友用浏览器一起编辑、角色；多人的撤销 | [../design/edit-together.md](../design/edit-together.md) |
| GPUI、GPUI Kit（Rust 界面框架和组件库） | 平台（电脑、网页、手机）、组件清单、稳定性、公布的速度数字 | [language-and-gpui.md](language-and-gpui.md) |
| Zed、Discord | 谁在用 GPUI、手机怎么办、启动和内存的数字 | [language-and-gpui.md](language-and-gpui.md) |
| Logseq | 为什么从文件改成数据库、Markdown Mirror、块引用、长页面的折叠和路径、block embed 和 reference 的区别 | [mature-apps-review.md](mature-apps-review.md)、[architecture-routes.md](architecture-routes.md)、internal-links、outline-view、map-levels |
| Roam | block embed、ref、别名 | internal-links、map-levels |
| AFFiNE、Figma、AppFlowy、JSON Canvas | 文档模型和文件格式 | [mature-apps-review.md](mature-apps-review.md) |
| Heptabase | 手机白板、反向链接、子白板、同一张卡在几个白板 | phone-notes、internal-links、map-levels、read-pdf |
| Obsidian Canvas（PDF） | 在画布里看 PDF 的问题：字糊、手机上会关掉 | read-pdf |
| Obsidian Canvas（group）、FigJam（Section）、iThoughts | 框住几样东西，搬、改大小、折起、删 | boundary-summary |
| XMind（Relationship）、Obsidian Canvas（连线）、iThoughts（relationship）、Miro（连线的圆点） | 从一样拉线到另一样，写字，改接，折起时怎样 | connectors |
| XMind（Pitch Mode）、SimpleMind、iThoughts（放映）、Advanced Canvas 插件 | 一段一段放映：次序、按键、一项一项、遥控笔 | pitch-mode |
| OneNote（笔迹）、Excalidraw 和它的 Obsidian 插件（手写笔）、tldraw（笔模式）、Miro（只用手写笔画）、XMind（Draw to Map） | 笔迹跟着图片走、手指和笔怎么分、手掌、延迟 | drawing |
| Miro、draw.io、tldraw、Excalidraw（Mermaid）、Whimsical、FigJam（流程图）、Pele | Mermaid 变成形状、改了能不能写回代码、一按加下一步 | flowchart |
| Google Calendar（私人地址、登录规则）、Full Calendar Remastered、Day Planner、ICS（Obsidian 插件） | 怎样读约会、多久更新、秘密放哪里、手机登录 | [../design/google-calendar.md](../design/google-calendar.md) |
| Linear（日期精度）、NotePlan、Klaar | 时间层级，任务排到周、月、季、年 | planner-levels |
| Notion（linked database）、Coda、Trello（mirror card）、Miro（synced copy） | 同一份内容的第二个样子 | add-view |
| Tana | 链接、Node 的 owner 和 reference | internal-links、map-levels |
| Todoist | 快速添加的符号、筛选、标签、Display 面板、认日子、Today、Upcoming | typing-tags-priority、search-filters-research、tags、phone-experience、sprint-findings、top-bar-display、planner-levels、todoist-style |
| Linear、Jira | Sprint、泳道、快捷键、卡片、一个 Sprint 跨几个项目（Jira）、看板里打字过滤（Linear） | search、sprint-findings、sprint-lanes、typing-tags-priority、kanban-card-display、master-behind-doors |
| Notion | Sprint、看板、筛选、标签、手机、Synced block、路径上的同一层下拉、侧栏子页、每种数据库视图同一排顶部控件、手机底栏的新建按钮 | sprint-findings、kanban-card-display、search-filters-research、tags、phone-notes、map-levels、path-bar、page-tree、ui-ux-review-2 |
| Trello | 看板、标签、悬停按键、看板里打字过滤 | search、kanban、tags、typing-tags-priority、kanban-branch-to-card |
| Workflowy、MindNode | 聚焦分支、标签、MindNode 的 Focus Mode 和并排大纲、Workflowy 的 Board、Workflowy 的放大和 Mirror、Workflowy 的路径 | phone-experience、tags、outline-view、map-levels、path-bar |
| MindManager、Ayoa、MindMup、Miro | 大纲和地图并排、自动聚焦、一层一层折叠、MindManager 的 Send To New Linked Map 和 Map Roll-up（只复制、不写回） | outline-view、map-levels、master-behind-doors |
| Miro | 快捷键：看全图、看选中的、快捷键表；PDF 原地翻页 | ui-ux-review、read-pdf |
| Syncthing | 怎么换文件、冲突副本、Android App 的现状 | file-sync、[architecture-routes.md](architecture-routes.md) |
| Tauri、Capacitor、Electron、网页版 | 外壳对比 | [standalone-assessment.md](standalone-assessment.md)、[architecture-routes.md](architecture-routes.md) |
| Windows 文件管理器、macOS Finder、VS Code、iPhone 返回键 | 路径栏、段旁边的下拉、往上一层、路径太长怎么收、长按返回 | path-bar |

## 还不在仓库里的

| 资料 | 在哪 | 为什么不在 |
|---|---|---|
| XMind 安装包的拆解笔记 | 没有公开 | 含反编译内容，不能放进公开仓库 |
| 主看板和 Sprint 方案评审、搜索计划、卡片上级的方案 | 项目文件（`kanban-sprint/`、`search/`、`card-parent/`） | 是计划，不是对别的 App 的调研；结论已经写进各自的设计文档 |
| 2026-12-14 的三份代码审查 | 项目文件（`code-review/`） | 审的是 Forma 自己的代码；结论已经落到重构步骤里 |
