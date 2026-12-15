# Forma 往哪里走：架构路线、Markdown、导航栏、速度和同步（调研）

**状态（2026-12-16）：调研完成，第 10 节的 5 道选择题 Andrew 都选完了。** 5 道题：第 1 道（方向）Andrew 已选：插件为主，加网页版试验；第 2 道（标签名）已选：自动，也可以自己起名；第 3 道（Obsidian 搜索）已选：做搜索副本；第 4 道（导航栏）已选：先用 Notebook Navigator；第 5 道（同步）已选：补上检查，继续用 Syncthing。 没有改代码。选了的写进 [decisions.md](../decisions.md)；每一步动手前仍要各自的计划和 go。基于 `main` @ fcb42a2（0.4.66）。模型 Fable 5.2。

每条依据的写法：**实测** = 这次在云端机器上跑出来的；**读码** = 读 Forma 的源码直接看得出；**来源** = 打开了对方的文档或帖子；**推断** = 按代码或文章推理，没有跑过。

Andrew 的问题（a 到 h，加同步）和答案在哪一节：

| 问题 | 答案在 |
|---|---|
| a 自己的导航栏，像 Notebook Navigator；g 研究它还是 fork 它 | 第 6 节 |
| b 独立 App 同时还是 Obsidian 插件；c Electron；d 更好的架构；其他路线 | 第 3 节 |
| e Forma 空间当文件夹，Node/笔记框/看板当 Markdown，让 Obsidian 搜得到 | 第 4 节 |
| f 同一个文件开两个标签，名字能不能不一样 | 第 5 节 |
| h 文件管理器为什么快，Obsidian 为什么慢，独立 App 怎样做到快 | 第 7 节 |
| 同步：继续 Syncthing 还是 Forma 自带，用户不用设置 | 第 8 节 |
| 以前参考过的 App 有没有记在 GitHub，有没有必要 | 第 10 节，[README.md](README.md) |
| 要不要用 Fable 5.2 high 或 extra high 再审一遍、再重构 | 结论第 8 条 |

## 结论（先看这里）

1. **不用换路线。** 继续以 Obsidian 插件为主，同时保持“一个核心，多个外壳”。这件事的地基已经打完：把 Obsidian 包成一层接口的 7 个步骤（S1 到 S7）全部合并了，还碰 Obsidian 的文件只剩 7 个。下一步最便宜的试验是一个**网页版外壳**，不影响插件。
2. **“Obsidian 慢”主要慢在它启动时要读完整个 vault、再加载所有插件，不是慢在 Forma。** 所以在 Obsidian 里面给 Forma 做导航栏，不会让它变快，反而多一点启动时间。只有独立外壳才会快，因为它只读 Forma 需要的东西。
3. **不要 fork Notebook Navigator。** 它是 GPL 许可证（Forma 是 MIT），3.5 万行，用 React 写的，Forma 没有用 React。想要导航栏，要么直接装它，要么自己做一个小的、只列 Forma 空间和里面的分支。
4. **想让 Obsidian 搜得到 Forma 里的字：先做“搜索副本”**（每个空间旁边一份只读的 Markdown）。不要现在改 `.forma` 的文件格式，不要把每个 Node 拆成一个文件。
5. **标签名可以做，是一个小改动，和走哪条路线无关。**
6. **同步：Forma 已经自带了“合并”这一半。** “用户不用设置”缺的是另一半：把文件送到另一台设备。在 Obsidian 里，这一半只能由同步整个 vault 的工具做。建议不自建服务器，先补一个缺口，让 Forma 的合并不再只认 Syncthing。
7. **Syncthing 的 Android App 现在有来源风险**，见第 8 节。这是这次调研里最该马上知道的一件事。
8. **不需要再用 Fable extra high 审一遍。** 代码已经审过两次（12-14、12-15），大重构（R0 到 R10、S1 到 S7、N4 到 N7）都做完了。剩下的是产品选择，不是技术难题。以后每条路线真要动手时，再按 [模型表](../design/model-and-effort.md) 选模型。
9. **调研记录现在散在 15 个设计文档里，3 份大报告以前不在仓库。** 这次建了 `docs/research/`，以后每次调研往里加。

## 1. 现在的位置（沿用已有资料，没有重做）

| 项目 | 现在 | 依据 |
|---|---|---|
| 代码和 Obsidian 的关系 | 运行时碰 Obsidian 的文件只剩 7 个：`view.ts`（薄壳）、`obsidian/` 里 5 个、Daywheel 设置页。其余都不认识 Obsidian | 读码：`src/boundaries.test.ts` 的 `OBSIDIAN_RUNTIME` |
| 平台接口层 | S1 到 S7 全部合并。地图是 `MapScreen`（`src/mapscreen.ts`），拿到一个页面容器和一组“外壳给的能力”就能工作 | 读码；[progress.md](../progress.md) |
| 文件 | 一个空间 = 一个 `.forma` 文件（zip，里面是 JSON；笔记的文字是 Markdown）。图片和附件是 vault 里单独的文件 | 读码 |
| 保存和同步 | 每个文件内存里只有一份；保存前先看磁盘；别的设备改了就重读；两边都改了按 Node 合并；认得 Syncthing 的冲突副本 | [file-sync.md](../design/file-sync.md) |
| 搜索 | Forma 自己的搜索能搜“这个空间”或“所有 Forma 文件”。Obsidian 的搜索读不到 `.forma` 里面 | [search.md](../design/search.md) |
| 标签页名字 | 等于文件名（`view.ts` 的 `getDisplayText`） | 读码 |
| 手机 | 通过 Obsidian 手机版；发布靠 BRAT 读 GitHub release | [CLAUDE.md](../../CLAUDE.md) |
| 架构文档的方向 | “长期允许脱离 Obsidian 独立运行，但现阶段以 Obsidian Plugin 为主”；“不过早引入服务器及协作系统” | [architecture.md](../architecture.md) 第 1、9 节 |

以前的两份报告已收进仓库：[独立 App 评估](standalone-assessment.md)、[对照成熟项目的审查](mature-apps-review.md)。

## 2. 盲点检查：哪些想法可能不对

| 容易以为 | 实际查到的 | 依据 | 对选择的影响 |
|---|---|---|---|
| Obsidian 慢是因为它的文件列表做得差，Forma 自己做一个导航栏就快了 | 一份 Android 启动报告（总共 8.9 秒）：启动程序本身 1.3 秒，读 vault 文件 0.6 秒，恢复标签页 0.6 秒，自带插件 0.35 秒，**社区插件 6.1 秒**（其中 Notebook Navigator 自己占 0.9 秒）。慢的大头是“每次启动都要把所有东西装起来” | 来源：[Obsidian 论坛](https://forum.obsidian.md/t/android-1-318ms-of-plugin-startup-time-is-unattributed-other-and-2-8s-is-spent-before-any-plugin-loads/118720) | 在 Obsidian 里做导航栏改善的是“好不好找”，不是“快不快” |
| 文件越多，独立 App 也一样慢 | 文件管理器快，是因为它一次只读一个文件夹，而且只读名字。电脑上这一步不到 1 毫秒（第 7 节）。慢是“启动时把全部文件读一遍”这个做法造成的，可以不这样做 | 实测 | 独立外壳能做到快，但要按第 7 节的做法设计 |
| 把内容存成 Markdown，Obsidian 就能搜，没有坏处 | Obsidian 的搜索只读 `.md` 文件，这一点是对的。但把画布数据放进 `.md` 的插件都付了代价：Excalidraw 用户抱怨搜索结果里全是压缩数据的乱码命中；同步工具会按行合并 Markdown，可能把布局数据合坏 | 来源：[Obsidian 论坛](https://forum.obsidian.md/t/excalidraw-files-cause-unwanted-search-results/104482)；[Obsidian Sync 帮助](https://obsidian.md/help/sync/troubleshoot) | 第 4 节把“能搜到”和“改文件格式”分开，先做便宜的那个 |
| 一个 Node 一个文件最像 Obsidian，所以最好 | 文件越多，Obsidian 启动越慢（手机上每个文件 0.2 到 2.4 毫秒，坏的情况 50 毫秒）。Logseq 原来就是“文件夹里一堆 Markdown”，后来改成数据库，理由是多设备同步丢数据、大库慢 | 来源：[论坛 1](https://forum.obsidian.md/t/android-large-vault-slow-to-load-on-with-all-plugins-disabled/90828)、[论坛 2](https://forum.obsidian.md/t/android-16-vault-file-reading-suddenly-became-extremely-slow/117803)、[Logseq](https://discuss.logseq.com/t/why-the-database-version-and-how-its-going/26744) | 不建议走这条 |
| 自带同步 = 用户什么都不用设置 | 同步有两半：**合并**（两边都改了怎么办）和**传送**（把文件送到另一台设备）。Forma 已经自带合并。免设置的传送只有三种来源：一个有人负责的服务器加账号、系统自带的云（只有苹果的 iCloud 算）、两台设备扫码配对（就是 Syncthing 本身） | 读码；第 8 节 | “自带同步”的真正问题是：谁来运行那个服务器 |
| Syncthing 稳定，不用管 | 官方 Android App 2024 年 12 月停止。接手的 Syncthing-Fork 在 2026 年换了维护者，论坛上有人质疑交接是否可信；2.0.14 的两个版本弄坏过非英文的路径，三天后撤回 | 来源：[Syncthing 论坛](https://forum.syncthing.net/t/does-anyone-know-why-syncthing-fork-is-no-longer-available-on-github/25661?page=13) | 第 8 节：要有一条不依赖 Syncthing 的后路 |
| 网页版在手机上打不开本机文件夹（独立 App 评估里这样写） | Chrome 132（2025 年 1 月）起，Android 的 Chrome 也能让网页打开一个本机文件夹。iPhone 的 Safari 仍然不行 | 来源：[Chromium 发布讨论](https://groups.google.com/a/chromium.org/g/blink-dev/c/x3IcFv2jY6c/m/LUOy9WHHBQAJ) | 网页版外壳比上次评估时更值得试；要在 Andrew 的手机上先验证 |
| Fork 一个现成的导航栏最省事 | Notebook Navigator 是 GPL-3.0；作者说约 3.5 万行 TypeScript，用 React | 来源：[GitHub](https://github.com/johansan/notebook-navigator)、[论坛发布帖](https://forum.obsidian.md/t/notebook-navigator-is-now-available-meet-your-new-obsidian-interface/105704) | 第 6 节 |

## 3. 路线对比（b、c、d，以及其他路线）

先说清楚两件事：

- “一个核心，多个外壳”不是和下面各行并列的一条路线，而是一种安排：Forma 的核心只有一份，外面套不同的壳。**Obsidian 插件就是第一个壳，已经有了。** 下面的网页版、Tauri、Capacitor、Electron 是第二个壳的不同做法。
- 所有外壳都读写同一种 `.forma` 文件，放在同一个同步文件夹里。所以插件和独立版可以同时存在，同一个文件两边都能开。

| 路线 | 是什么 | 手机 | 怎么发布和更新 | 同步 | 启动速度 | 工作量（推断） | 最大的风险 |
|---|---|---|---|---|---|---|---|
| **A 加强插件**（现在的路，加导航栏、标签名、搜索副本） | 继续只做 Obsidian 插件 | 能用，通过 Obsidian 手机版 | BRAT，和现在一样 | 同步 vault 的工具 + Forma 的合并 | 受 Obsidian 启动限制，Forma 改不了 | 每项 1 到 2 个 PR | Obsidian 启动慢这件事永远解决不了 |
| **B 网页版外壳**（可以“安装到主屏幕”） | 一个网页，打开本机的 Forma 文件夹 | Android 的 Chrome 可以；iPhone 不行 | 一个网址（GitHub Pages 免费）。刷新就是新版，比 BRAT 还快 | 打开同一个同步文件夹，照旧 | 快：只加载 Forma | 2 到 4 个 PR | Android 上网页写文件不保证“要么全写完要么没写”；很大的文件夹曾被报告会卡；每次打开可能要重新点一次允许（没核实） |
| **C Tauri 2 外壳** | 用系统自带的网页引擎包成 App，壳用 Rust 写 | 支持 Android 和 iPhone，但开发者反馈差：调试难、写手机插件难、文档少 | 电脑：GitHub release 安装包，可自动更新。手机：APK 或商店 | 同上 | 快；电脑安装包约 10 MB | 电脑 3 到 5 个 PR；手机说不准 | 每个系统的网页引擎不一样（Mac 和 iPhone 是 WebKit），要多测；要写一点 Rust |
| **D Capacitor 外壳**（手机） | 把网页版包成手机 App。Obsidian 手机版和 Logseq 手机版都是这个做法 | Android 和 iPhone | Android：APK 放 GitHub release，用 Obtainium 这类 App 自动更新（相当于手机上的 BRAT），或上架商店。iPhone：每年 99 美元的开发者账号 | 同上 | 快，但读文件要过一道“桥”，要用原生代码一次列完目录 | 4 到 6 个 PR，加上架手续 | Google 的开发者登记新规（见下）；商店审核 |
| **E Electron 外壳**（电脑） | 自带一个 Chromium。Obsidian 电脑版就是 Electron | 没有 | GitHub release 安装包，可自动更新 | 同上 | 快，但比 Tauri 重 | 3 到 4 个 PR | 安装包 100 MB 以上；只有电脑，手机还要另一个壳 |
| **F Fork Notebook Navigator** | 只解决“导航栏”这一件事，不是完整路线 | 跟着 Obsidian | 另一个插件，另一套发布 | 不相关 | 不会更快 | 接手 3.5 万行别人的代码 | GPL 许可证；以后每次它更新都要自己合并。见第 6 节 |
| **G 把 `.forma` 改成 Markdown 文件** | 不是外壳，是换存储方式 | 不变 | 不变 | 更复杂（同步工具会自己合并 Markdown） | 不变 | 6 到 10 个 PR，每个都动文件格式 | 见第 4 节 |
| **H 用别的语言重写**（Flutter、React Native、原生） | 丢掉现在的代码重来 | 最好 | 商店 | 要重做 | 最快 | 等于从头再来 | 丢掉 2.8 万行代码和全部测试。仓库里的旧 Flutter 原型就是这条路，已经放弃 |
| **I 云端网页版**（数据在服务器，像 excalidraw.com） | 架构文档里的 Webboard（第 5、6 阶段） | 任何浏览器 | 一个网址 | 服务器负责，可以做到实时 | 快 | 最大：服务器、账号、权限 | 架构文档写了“不过早引入服务器” |

关于手机发布的两个事实：

- **Obtainium** 是一个 Android App，能直接从 GitHub release 安装和更新别的 App，不经过商店。来源：[Obtainium](https://github.com/ImranR98/Obtainium/releases)。
- **Google 的开发者登记**：2026 年 9 月 30 日起，在巴西、印尼、新加坡、泰国，认证过的 Android 手机只装“登记过的开发者”的 App；2027 年起扩大到全球，没给具体日期。有一种免费的“小范围分发”账号，不用证件，最多装 20 台设备，够自己用。来源：[Android 开发者博客，2026-06](https://android-developers.googleblog.com/2026/06/android-developer-verification.html)。

关于 Tauri 手机版的反馈来自 r/tauri 的一个帖子（“Tauri is unsuitable for mobile”），回帖里也有人成功上架了 Android。来源：[帖子镜像](https://reddit.zackpollard.pro/r/tauri/comments/1maezph/tauri_is_unsuitable_for_mobile)。

### 建议

**A + B：插件继续是每天用的主力，同时做一个网页版外壳当试验。**

- 现在的笔记、链接、同步都在 Obsidian 里，离开它每一样都要重做。留在插件里最稳。
- 网页版最便宜，而且能回答三个真问题：`MapScreen` 是不是真的离开了 Obsidian；不经过 Obsidian 打开一个空间到底有多快；Android 的 Chrome 打开手机上的同步文件夹好不好用。
- 网页版试完再决定手机上要不要正式的 App（D），电脑上要不要安装包（C 或 E）。现在不用选。
- 不建议 F、G、H。I 留到真的要多人协作的时候。

## 4. e：Forma 空间当文件夹，内容当 Markdown，让 Obsidian 搜得到

先说一个限制：**Obsidian 的搜索只读 `.md` 文件。** 别的扩展名它不读，插件也没有办法把自己的文件接进去。有插件作者向 Obsidian 提过这个要求，官方回复是要当作新的接口需求来提，至今没有。来源：[Obsidian 论坛](https://forum.obsidian.md/t/search-support-for-custom-views/68149)。所以想被 Obsidian 搜到，文字就必须出现在某个 `.md` 文件里。

这和架构文档有一处对不上，按规矩两边都列出来，由 Andrew 决定：

- [architecture.md](../architecture.md) 第 6 节：文字放 Markdown，布局放 JSON，“Markdown 内容可通过 Obsidian 原生搜索、链接及编辑”。
- 现在的做法：整个空间是一个 `.forma` zip 文件。笔记的文字确实是 Markdown（[decisions.md](../decisions.md) 2026-12-11），但包在 zip 里面，Obsidian 读不到。

五种做法：

| 做法 | Obsidian 能搜到吗 | 能在 Obsidian 里直接改吗 | 文件数量 | 同步的风险 | 工作量（推断） | 谁这样做 |
|---|---|---|---|---|---|---|
| **0 现在这样** | 不能。Forma 自己的搜索可以搜“这个空间”和“所有 Forma 文件” | 不能 | 1 个 | 已处理 | 0 | — |
| **1 搜索副本** | 能。搜到副本里的一行，点它跳回 Forma 里那个 Node | 不能。副本是只读的，改了下次保存会被盖掉 | 2 个 | 低。副本坏了重新生成就行 | 1 到 2 个 PR，不动文件格式 | Logseq 新版的 Markdown Mirror（可选，单向；双向的还没做完）；Attachments MD Indexer 插件（把 `.canvas` 变成一个文件夹里的 `.md`） |
| **2 整个空间存成一个 `.md` 文件** | 能，最完整：搜索、反向链接、标签、`[[空间#^编号]]` 都是 Obsidian 原生的 | 能，但 Forma 要读得懂别人随手改过的文字 | 1 个 | 高。同步工具会按行合并 Markdown，可能把布局数据合坏；搜索里出现数据乱码 | 6 到 10 个 PR：文件格式、保存、合并、文件名、导入导出全要改，每个 PR 都要合并卡 | Excalidraw 插件（`.excalidraw.md`）、Kanban 插件（`.md`） |
| **3 一个空间一个文件夹，每个 Node 或笔记框一个 `.md`** | 能，每个 Node 就是一条笔记 | 能 | 几百到几千个 | 最高。移动一个分支要改很多文件，同步到一半时文件夹是不完整的；文件越多 Obsidian 启动越慢 | 等于重写存储 | Logseq 旧版（后来放弃文件，改成数据库） |
| **4 混合：空间还是一个文件，但某个笔记框可以“就是 vault 里的一条笔记”** | 那条笔记能 | 能，它本来就是普通笔记 | 多几个 | 低 | 2 到 3 个 PR | Obsidian 自己的 Canvas（卡片可以是文字，也可以是一个文件）；架构文档第 5 节的早期想法 |

来源：[Logseq 更新说明，2026-05](https://discuss.logseq.com/t/whats-new-with-logseq-db-may-16th-2026/35020)、[Attachments MD Indexer](https://community.obsidian.md/plugins/attachments-md-indexer)、[Excalidraw 插件](https://github.com/zsviczian/obsidian-excalidraw-plugin/)、[Kanban 插件](https://github.com/mgmeyers/obsidian-kanban)、[JSON Canvas](https://jsoncanvas.org/spec/1.0/)。

### 建议：做法 1（搜索副本），以后需要时加做法 4

搜索副本大概的样子（细节等设计时定）：

- 每次保存 `某空间.forma`，Forma 顺手写一份 `某空间.md` 到一个专门的文件夹（例如 `Forma search copies/`）。放在一个文件夹里，是为了以后想把它们从搜索里排除时只写一条规则。Excalidraw 用户吃过“排除不掉”的苦。
- 里面是大纲：Node 标题一层一层缩进，笔记的文字跟在下面，每一行带一个跳回去的链接。Forma 的标签可以写成 Obsidian 认识的 `#标签`，这样 Obsidian 的标签面板也看得到。
- 回答“搜整个文件还是某个文件”：Obsidian 搜索本来就能用 `path:` 或 `file:` 限定到一个文件或一个文件夹，副本是普通 `.md`，直接能用。
- 跳回去的链接现在就能用：Forma 的视图已经认 `[[文件#^编号]]` 这种地址（`view.ts` 的 `setEphemeralState`）。读码。
- 做成设置里的一个开关，默认关。关掉并删掉那个文件夹，就完全回到现在。

它的缺点要说在前面：文件多一倍；Obsidian 搜索里同一句话可能出现在副本里（这正是目的）也让文件列表多出一批文件；有人误改副本，改动不会回到 Forma；没装 Forma 的设备改不了也更新不了副本。

做法 2 的好处是真的（原生搜索、反向链接、标签），但它要重写最不能出错的部分（文件格式和合并），而且两个参考插件都留下了已知的麻烦。建议现在不做；如果以后要做，搜索副本里“把空间写成 Markdown”的那段代码可以直接用上。

## 5. f：同一个文件开两个标签，名字不一样

现在：标签名 = 文件名，所以同一个空间开两个标签，两个名字一模一样（`view.ts` 第 81 行）。读码。

好消息：从 N4 起，同一个文件的两个标签共用一份文档，各自有自己的位置和缩放。所以“两个标签看同一个空间的两个地方”已经能用，只差名字。Forma 的标签名由 Forma 自己给，改它不需要 Obsidian 帮忙。Andrew 照片里的 Windows 任务视图显示的是窗口标题，Obsidian 用当前标签名拼窗口标题，所以弹出窗口的名字也会跟着变（推断，要在设备上确认）。

| 做法 | 你会看到 | 好处 | 代价 |
|---|---|---|---|
| **自动** | `Forma Todo · 工作`：文件名后面跟着这个标签正在看的那个主分支，画面移到别的分支，名字跟着变 | 不用动手 | 名字会变；两个标签看同一个分支时又一样了 |
| **手动** | 右键标签或用命令“Name this tab…”，自己起名，重启后还在 | 名字不变，想叫什么叫什么 | 每个标签要自己起一次 |
| **两者**（建议） | 默认自动；你起过名的标签用你的名字 | 两头都有 | 多一点点代码 |

工作量：1 个 PR，电脑和手机都有（手机的标签切换页也显示这个名字）。看得见的改动，要发版测试。

如果想更进一步，照片里“桌面”的意思是：把空间里的一个位置存成一个有名字的“视图”，以后随时用这个名字打开。那是下一步（“命名视图”），可以在标签名做完后再决定。

## 6. a 和 g：自己的导航栏，Notebook Navigator

Notebook Navigator 是什么：Obsidian 里的一个文件浏览插件，左边一栏是文件夹、标签、属性，右边一栏是文件列表，带预览图。

| 项目 | 查到的 | 依据 |
|---|---|---|
| 许可证 | GPL-3.0。意思是：用了它的代码的东西，发布时也必须用 GPL 并公开源码。Forma 是 MIT，不能把它的代码拷进 Forma；fork 出来的只能是另一个 GPL 插件 | 来源：[GitHub](https://github.com/johansan/notebook-navigator) |
| 大小和技术 | 作者说约 3.5 万行 TypeScript，用 React 画界面，用 TanStack Virtual 只画看得见的行 | 来源：[发布帖](https://forum.obsidian.md/t/notebook-navigator-is-now-available-meet-your-new-obsidian-interface/105704) |
| 为什么滚动快 | 两层缓存：一层存在浏览器的本地数据库（IndexedDB），一层在内存里；预览图也缓存。作者说 10 万条笔记仍然流畅（作者自己的说法，没有第三方测试） | 来源：同上、[文档目录](https://notebooknavigator.com/docs.html) |
| 启动代价 | 一份 Android 报告里它占 0.9 秒启动时间 | 来源：[论坛](https://forum.obsidian.md/t/android-1-318ms-of-plugin-startup-time-is-unattributed-other-and-2-8s-is-spent-before-any-plugin-loads/118720) |
| 给别的插件的接口 | 有（元数据、导航、事件）。能不能让别的插件提供自己的预览图，文档目录里没写，没核实 | 来源：[文档目录](https://notebooknavigator.com/docs.html) |

三种做法：

| 做法 | 得到什么 | 工作量 |
|---|---|---|
| **直接装 Notebook Navigator** | 更好的文件浏览，今天就有。但它看不到 `.forma` 里面 | 0 |
| **Forma 自己的小导航栏**（建议，如果想看到空间里面） | 侧边一栏：所有 Forma 空间，展开是主分支，再展开是 Node，点一下跳过去。OneNote 的“笔记本、分区、页”就是这个感觉。它用的是 Forma 已有的“所有 Forma 文件”搜索索引 | 先写设计（先像用户一样研究 Notebook Navigator 和 OneNote 的导航，写进 `docs/research/`），再 2 到 3 个 PR |
| **Fork Notebook Navigator** | 理论上什么都能改 | 接手 3.5 万行 React；GPL；它每次更新都要自己合并。不建议 |

研究它的做法（REA）是可以的，也应该做：学的是想法（只画看得见的行、两层缓存、冷启动和热启动分开），用自己的话写下来，不拷代码。

这里需要 Andrew 说清楚一件事：想要导航栏是为了**更快找到文件**（那直接装 Notebook Navigator 就行），还是为了**在空间里面跳来跳去**（那要 Forma 自己做）。

## 7. h：文件管理器为什么快，Obsidian 为什么慢，独立 App 怎样做到快

### 实测

在云端的 Linux 机器上造了 10 万个小笔记文件（共 395 MB），用 Node 22 量：

| 动作 | 用时 |
|---|---|
| 打开一个文件夹（里面 100 个文件） | 不到 1 毫秒 |
| 列出全部 10 万个文件的名字 | 约 100 毫秒 |
| 再读每个文件的大小和修改时间 | 约 140 毫秒 |
| 再把每个文件读进来，找里面的链接、标签、标题 | 约 650 到 700 毫秒 |

这是电脑级的硬盘。手机慢得多：Obsidian 论坛上的 Android 报告里，光是“读文件信息”每个文件就要 0.2 到 2.4 毫秒，一个坏的例子（Android 16）是每个文件约 50 毫秒，213 个文件读了 11 秒。来源见第 2 节的两个论坛链接。

### 为什么文件管理器快

1. **一次只读一个文件夹。** 你点开哪个，它读哪个。
2. **只读名字、大小、时间，不读内容。**
3. **只画屏幕上看得见的那几十行。**
4. **是系统自己的程序，读硬盘不用绕路。**
5. Everything 这类搜索工具更进一步：直接读硬盘的总目录表（NTFS 的 MFT），之后只跟着系统的“改动记录”更新。来源：[voidtools 论坛](https://voidtools.com/forum/viewtopic.php?p=50915)。这只在 Windows 上行，而且要管理员权限。

### 为什么 Obsidian 慢

它每次启动要做四件文件管理器不做的事：启动一整个浏览器引擎和它自己的程序；把 vault 里**每一个**文件的信息读一遍（为了链接、标签、搜索）；恢复上次的标签页；把每个插件装起来。上面那份 8.9 秒的报告里，插件占了 6.1 秒。手机上它读文件还要过一道“桥”（网页引擎和手机系统之间），所以每个文件都比电脑慢很多。

### Forma 独立外壳怎样做到快

| 做法 | 说明 |
|---|---|
| 先画上次打开的那个空间 | 启动时只读一个文件，别的都等画出来以后再说 |
| 文件夹点开才读 | 和文件管理器一样 |
| 只画看得见的行 | Notebook Navigator 也是这样做的 |
| 留一份小索引在本机 | 每个 Forma 文件记：名字、修改时间、里面的标题。下次启动先用这份，后台只重读修改时间变了的文件 |
| 在手机壳里用原生代码一次列完目录 | 不要一个文件过一次“桥” |
| 不读 Forma 不需要的文件的内容 | 别的文件只显示名字，点了交给系统去开 |

实话：做到“放很多文件也能马上浏览”是做得到的，上面每一条都是常规做法。但“当文件管理器用”有边界：列文件、进文件夹、打开，可以；搜所有文件的内容、给每种文件出预览图，每一样都是额外的工作，而且比不过系统自带的和 Everything。建议独立外壳只负责 Forma 文件、它们的附件和文件夹。

在 Obsidian 里面，Forma 能做的只有一件事：保证自己这个插件装得快。Obsidian 设置里的“社区插件”页有一个“调试启动时间”，会列出每个插件占了多久。**请 Andrew 在手机上截一张这个页面的图**，就知道 Forma 自己占多少、别的插件占多少，这比任何猜测都准。

## 8. 同步

### 先分清两半

| 一半 | 是什么 | Forma 现在 |
|---|---|---|
| **合并** | 手机和电脑都改了同一个空间，怎么合成一份 | **已经自带**（N5b）：按 Node 合并，同一处两边都改了用后改的，输的一边整份留成副本 |
| **传送** | 把文件从一台设备送到另一台 | 不管，交给同步 vault 的工具（现在是 Syncthing） |

“用户不用自己设置”说的是传送这一半。

### 一个关键限制

在 Obsidian 里，`.forma` 只是 vault 里的一种文件。vault 里别的笔记和附件本来就要同步。所以**不管 Forma 自己带不带同步，vault 都还是要有一个同步工具**，Forma 再带一套只会让两套工具互相打架（LiveSync 的说明里就明确写了不要和别的同步一起用）。结论：“Forma 自带传送”只对独立外壳有意义；对插件来说，该做的是让 Forma 的合并配得上任何一种 vault 同步。

### 各种办法

| 办法 | 你要设置什么 | 钱 | 文件放在哪 | 两边都改了会怎样 | 备注 |
|---|---|---|---|---|---|
| **Syncthing**（现在） | 每台设备装 App，配对一次 | 免费 | 只在你自己的设备上 | 留一份冲突副本，Forma 认得它并自动合并 | Android App 的来源有风险，见下 |
| **Obsidian Sync** | 登录就行 | Standard 每月 4 美元（按年付），1 GB，单个文件最大 5 MB；Plus 每月 8 美元，10 GB 起，单个文件 200 MB | Obsidian 的服务器，端到端加密 | `.forma` 不是 Markdown，按“后改的赢”，**不留冲突副本** | 最接近“不用设置”。但今天的 Forma 在这种情况下会直接换成赢的那份，见下面的缺口。大视频超过 5 MB 要 Plus |
| **网盘的同步文件夹**（OneDrive、Dropbox、Google Drive、iCloud） | 电脑上装客户端。Android 上这些网盘一般不会把一个文件夹一直同步到本机，要再装一个第三方同步 App | 免费额度 | 网盘公司 | 各家留自己起名的冲突副本，Forma 现在只认 Syncthing 的起名方式 | 手机上比 Syncthing 还麻烦（推断） |
| **Git** | 很多 | 免费 | 你的仓库 | `.forma` 是 zip，Git 合并不了 | 不建议 |
| **Forma 里登录自己的网盘** | 在 Forma 设置里登录一次 | 免费，用你自己的网盘额度 | 你自己的网盘 | Forma 自己上传下载，自己合并 | 只对独立外壳有意义。Remotely Save 插件和 Joplin 是这个做法。Remotely Save 自己写明：只在 App 开着时同步，没有后台同步 |
| **Forma 自己的服务器** | 注册一个 Forma 账号 | 存储很便宜（例：Cloudflare R2 每月 10 GB 免费，之后每 GB 约 0.0185 美元）。真正的成本是账号、安全、隐私责任、一直有人维护 | 我们的服务器 | 可以做到最好，包括实时 | 工作量最大。架构文档写了“不过早引入服务器” |
| **设备之间直接传**（把 Syncthing 装进 App，或用 WebRTC） | 扫码配对 | 免费 | 只在你的设备上 | 看怎么做 | 两台设备要同时在线，还是需要一个帮它们互相找到的小服务器。Obsidian 插件里装不了 Syncthing；独立 App 里装是大工程。不建议 |

来源：[Obsidian Sync 价格](https://obsidian.md/sync)、[Obsidian Sync 套餐限制](https://obsidian.md/help/sync/plans)、[Obsidian Sync 合并规则](https://obsidian.md/help/sync/troubleshoot)、[Remotely Save](https://www.github.com/remotely-save/remotely-save)、[Self-hosted LiveSync](https://github.com/vrtmrz/obsidian-livesync)、[Cloudflare R2 价格](https://developers.cloudflare.com/r2/pricing/)。

### Syncthing 的 Android App

- 官方的 Android App 在 2024 年 12 月停止。
- 大家改用的 Syncthing-Fork：原作者的 GitHub 仓库后来不见了，交给了另一位维护者；Syncthing 论坛的管理员说旧账号被删、又新建了一个，有用户表示不再信任这个 App。帖子在 2026 年 3 月关闭，没有定论。
- 它的 2.0.14.0 和 2.0.14.1 两个版本会弄坏设置里非英文的路径和名字，约三天后撤回。中文文件夹名正好会中招。
- Syncthing 本身（电脑上的）没有这些问题。

来源：[Syncthing 论坛](https://forum.syncthing.net/t/does-anyone-know-why-syncthing-fork-is-no-longer-available-on-github/25661?page=13)、[官方停止公告](https://forum.syncthing.net/t/discontinuing-syncthing-android/23002)。

这不是说现在必须换，而是说**应该有一条随时能换的后路**。

### 今天的一个缺口（读码发现）

Forma 的合并现在有两个入口：一是 Forma 开着、保存时发现磁盘上的文件变了；二是看到 Syncthing 的冲突副本。

如果换成“后改的赢、又不留副本”的同步（Obsidian Sync 对 `.forma` 就是这样）：手机和电脑各自离线改了同一个空间，各自保存。同步时输的那台设备上，文件被整份换成赢的那份。这时 Forma 没有未保存的改动，就直接显示新文件（`store/mapstore.ts` 的 `newer`）。输的那台设备上已经保存的改动从文件里消失了，只剩在本机留存的旧版本里。这条路径是读码确认的；在真的 Obsidian Sync 上会不会这样，是推断。

补法（建议）：Forma 每次保存都带一个编号，文件里记着最近的编号链。新文件进来时看一眼：**它的链里有没有这台设备最后一次保存的编号。** 没有，就说明它不是从我这份接着改的，应该拿本机留存的那份来合并，而不是直接换掉。这样 Forma 的合并就不再依赖 Syncthing 留副本，换成任何一种同步都安全。

### CRDT 要不要

CRDT 是一类数据结构，让多台设备各改各的，之后总能自动合成同一个结果。Figma、AFFiNE、Anytype 这类多人实时协作的产品用它或类似的技术。

Forma 现在不需要：一个人两台设备，文件到了再按 Node 合并已经够用，而且已经做完。换成 CRDT 等于换掉文档模型和文件格式，文件还会因为带着改动历史越变越大。等到真的做多人实时协作（架构文档第 6 阶段）再说。一篇给独立开发者的经验文章也是这个结论：先做简单的，只有说得出“哪个离线或多设备的时刻需要它”时再上。来源：[dev.to](https://dev.to/raxxostudios/local-first-architecture-for-solo-apps-when-crdts-help-and-when-they-hurt-4pj0)。

### 建议

1. 现在继续用 Syncthing，不自建服务器。
2. 补上面那个缺口。补完以后，想换 Obsidian Sync（最省事，每月 4 美元）随时可以换。
3. 等独立外壳真的要给别人用时，再做“登录自己的网盘”。自己的服务器排在最后。

## 9. 建议的顺序

每一步都要 Andrew 说 go 才开始。前四步互不依赖。

| 顺序 | 做什么 | 回答哪个问题 | 大小 | 模型 |
|---|---|---|---|---|
| 1 | 标签名（自动，加可以自己起名） | f | 1 个 PR，看得见，发版 | Sonnet 5.5 high |
| 2 | 合并不再依赖 Syncthing（保存编号检查） | 同步 | 1 个 PR，动保存，要合并卡 | Opus 5.5 high |
| 3 | 搜索副本（设置里的开关，默认关） | e | 1 到 2 个 PR | Sonnet 5.5 high |
| 4 | 网页版外壳试验 | b、c、d、h | 2 到 4 个 PR，不影响插件 | 先 Opus 5.5 high 写计划，再 Sonnet 5.5 high |
| 5 | Forma 导航栏：先研究和设计，再做 | a、g | 设计 1 个文档，之后 2 到 3 个 PR | 设计 Opus 5.5 high |

现在不做：改 `.forma` 文件格式、一个 Node 一个文件、fork Notebook Navigator、自己的服务器、CRDT、Electron 或 Tauri 或 Capacitor 的正式 App（等网页版试完再选）。

## 10. 需要 Andrew 选的（一道一道问）

1. **方向**：插件为主加网页版试验（建议），只做插件，还是现在就做正式的独立 App。**已选（2026-12-16）：插件为主，加网页版试验。**
2. **标签名**：自动，手动，还是两者（建议两者）。**已选（2026-12-16）：两者。**
3. **Obsidian 搜索**：要不要搜索副本（建议要，默认关），还是保持现状只用 Forma 自己的搜索。**已选（2026-12-16）：做搜索副本。**
4. **导航栏是为了什么**：更快找文件（直接装 Notebook Navigator），还是在空间里面跳（Forma 自己做）。**已选（2026-12-16）：先用 Notebook Navigator，Forma 自己的导航栏等网页版试验之后再看。**
5. **同步后路**：补缺口后继续 Syncthing（建议），还是补完就换 Obsidian Sync。**已选（2026-12-16）：补上检查，继续用 Syncthing。**

另外请 Andrew 做一件事（不是选择）：在手机 Obsidian 的“社区插件”设置里打开“调试启动时间”，截一张图。

## 11. 参考过的 App 和来源

这次看过的都已记进 [README.md](README.md) 的索引。

| App 或资料 | 看了什么 | 结论 |
|---|---|---|
| [Notebook Navigator](https://github.com/johansan/notebook-navigator) | 许可证、大小、缓存做法、启动代价 | 不 fork；学它的做法 |
| [Excalidraw 插件](https://github.com/zsviczian/obsidian-excalidraw-plugin/) | 把画布存成 `.md` 的做法和用户的抱怨 | 能被搜到，但搜索里有乱码命中 |
| [Kanban 插件](https://github.com/mgmeyers/obsidian-kanban) | 看板存成一个 `.md` | 同一类做法；Forma 的保存结构已经照它做了（N4） |
| Obsidian | 搜索读哪些文件、Sync 的合并规则和价格、手机启动时间报告、标签名 | 搜索只读 `.md`；Sync 对 `.forma` 是后改的赢 |
| [Logseq](https://discuss.logseq.com/t/whats-new-with-logseq-db-may-16th-2026/35020) | 从文件改成数据库后的近况 | 2026 年加了单向的 Markdown Mirror；同步还在小范围测试 |
| Anytype、Capacities | 数据放哪里、怎么同步 | Anytype 设备之间直接同步并加密，本机不是可读的文件；Capacities 数据在它的服务器 |
| [Remotely Save](https://www.github.com/remotely-save/remotely-save)、[LiveSync](https://github.com/vrtmrz/obsidian-livesync) | 插件自己做同步的两种做法 | 登录网盘可行；只在 App 开着时同步 |
| Syncthing | Android App 的现状 | 有来源风险，要有后路 |
| Tauri 2、Capacitor、Electron、网页版 | 手机支持、发布方式、已知问题 | 先网页版，手机正式版倾向 Capacitor |
| Everything（voidtools） | 为什么搜文件名那么快 | 读硬盘总目录表，只在 Windows 上行 |
| Google Android 开发者登记 | 不经商店装 App 的新规 | 自己用可申请免费的小范围分发账号 |

## 12. 没核实的和限制

- **Reddit 从这里打不开**（以前的调研也是）。这次只读到一个 r/tauri 帖子的镜像。Stack Overflow 上没找到和这些问题直接相关的帖子，所以没有引用。
- 页面是通过工具读的摘要，有些是几天到几周前的缓存副本。价格和日期动手前要再看一眼。
- 实测是在云端 Linux 机器上做的，不是 Andrew 的电脑和手机。手机上的数字来自 Obsidian 论坛的用户报告，不是官方数字。
- 没有在真的 Obsidian Sync、OneDrive、Dropbox 上试过 Forma。第 8 节的“缺口”是读码得出的。
- Android 的 Chrome 打开本机文件夹：功能已发布是来源确认的；在同步文件夹上好不好用、要不要每次重新允许，没有试。
- Notebook Navigator 没有读源码，只读了它的说明和文档目录。
- 各路线的工作量都是估计。
