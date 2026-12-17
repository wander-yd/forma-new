# 网页版试验（W0 计划）

**状态：计划，2026-12-16。W1 已合并，W2 已做（PR 开着，等合并卡；还要 Andrew 在手机上做清单），W3 没做。** Andrew 已经对整个试验说了 go（2026-12-16，“go all”），W1 到 W3 按顺序由协调者开线程，每一步开始时报一行（名字、模型、effort）。方向来自 [decisions.md](../decisions.md) 2026-12-16 那一行：插件为主，网页版当第二个外壳来试。调研在 [research/architecture-routes.md](../research/architecture-routes.md) 第 3、7 节。基于 `main` @ 772c205（0.4.72）。模型 Opus 5.5。

每条依据的写法和调研文档一样：**读码** = 看 Forma 自己的代码；**来源** = 官方文档或讨论，带链接；**推断** = 我的判断，没有跑过；**实测** = 这次在云端机器上跑出来的。

## 1. 目标：回答一个问题

**不经过 Obsidian，在 Andrew 的 Android 手机上打开一个 Forma 空间，能快多少？**

现在的数字（来源：[Obsidian 论坛的一份 Android 启动报告](https://forum.obsidian.md/t/android-1-318ms-of-plugin-startup-time-is-unattributed-other-and-2-8s-is-spent-before-any-plugin-loads/118720)，不是 Andrew 的手机）：Obsidian 手机版启动一共 8.9 秒，其中社区插件 6.1 秒。慢在 Obsidian 每次都要读完整个 vault、再装所有插件，Forma 自己改不了（调研第 2、7 节）。

网页版只装 Forma 一个东西，只读要打开的那一个文件，所以**应该**快很多。这次试验就是去量，量完再决定要不要做正式的手机 App（Capacitor）或电脑安装包（Tauri、Electron）。这个决定不在本试验里做。

顺带回答三个问题：

1. `MapScreen`（地图本身，`src/mapscreen.ts`）是不是真的离开了 Obsidian 也能用。
2. Android 的 Chrome 打开手机上 Syncthing 同步的文件夹，好不好用（每次要不要重新允许，读写稳不稳）。
3. 同一个 `.forma` 文件，插件和网页版轮流打开、编辑、同步，会不会出问题。

## 2. 现在已经有什么（读码）

| 部分 | 现在 | 网页版要做什么 |
|---|---|---|
| 地图 | `MapScreen` 拿到一个页面容器和一个 `ScreenShell`（外壳给的能力）就能工作，里面没有 Obsidian | 网页版写自己的 `ScreenShell`，和 `src/view.ts` 一样，约 100 行 |
| 外壳要给的东西 | `ScreenShell`：文件读写（`Files`）、vault（列文件、图片地址、新附件放哪、文件变了通知）、链接、提示、图标、手机或电脑、菜单、底部留空、主题变了、回到前台、按键 | 每一样用浏览器的东西做一遍，见第 6 节 |
| 文件 | `core/files.ts` 的 `Files`：读写文字和字节、修改时间、列文件夹、改名、删到回收站（后三个可以不给） | 用浏览器的文件夹访问（File System Access）实现一个 `Files` |
| 一个文件一份文档、保存、合并 | `store/registry.ts` 的 `MapStores`，不认识 Obsidian；本机留存的版本在 IndexedDB（`src/obsidian/versions.ts`，这个文件名在 obsidian 文件夹里，但不用 Obsidian） | 直接用，不改 |
| 对话框 | 自己的（`ui/dialogs.ts`），不用 Obsidian | 直接用 |
| 右键菜单 | 现在靠 Obsidian 的 `Menu` 画（`view.ts`）。仓库里没有自己画菜单的代码 | **要新做一个小菜单**（带子菜单、手机上能点），这是 W1 里最大的新东西 |
| 图标 | Obsidian 的 `setIcon`（Lucide 图标） | 只打包用到的那些 Lucide 图标（ISC 许可证，可以用） |
| 颜色 | S7 以后，`styles.css` 用 Forma 自己的 `--forma-*` 颜色名，Obsidian 外面有亮色和暗色的后备值 | 直接用 |
| 冒烟测试 | `smoke/map.ts` 已经把真的地图放进一个普通网页（假的 Obsidian），`smoke/app.ts` 证明 Daywheel 也能在普通网页里跑 | 网页版有自己的冒烟测试（第 6 节 W1） |
| 打包后的大小 | 插件 `main.js` 约 0.98 MB，压缩传输约 0.32 MB（实测，0.4.72，含 Daywheel） | 网页版不带 Daywheel，会小一点 |

还碰 Obsidian 的文件只剩 7 个（`src/boundaries.test.ts` 的 `OBSIDIAN_RUNTIME`）。网页版一个都不用。

## 3. 不做什么

- **插件不改。** 网页版是新加的一个文件夹（`obsidian-plugin/web/`），插件的 `main.js` 不包含它。加一条边界测试：`src/` 里任何文件都不能引用 `web/`，`web/` 不能引用 `obsidian`。
- **不发版，不改版本号。** BRAT 照旧。网页版放在一个网址上，合并到 `main` 就自动更新那个网址，和插件的发布无关。
- **不改 `.forma` 文件格式。**
- **iPhone 和 iPad 不做。** Safari 不能打开本机文件夹（来源：[caniuse](https://caniuse.com/mdn-api_window_showdirectorypicker)，到 iOS 27.3 仍不支持）。
- **不做 Daywheel、快速记录（quick capture）、设置页。**
- **不打开、不编辑 Obsidian 的 `.md` 笔记。** 指向 `.md` 笔记的链接点了只提示“请在 Obsidian 里打开”。别的 `.md` 笔记链到 Forma 的反向链接（backlinks）没有，因为那份索引是 Obsidian 的。
- **不跟着中心 Node 自动改文件名**（`.forma` 文件名跟随，FN1）。网页版里关掉，等插件那边改。
- **不做自己的同步、服务器、账号。** 同步照旧交给 Syncthing。
- **不做导航栏。** 只有一个最简单的文件列表（文件夹和 `.forma` 文件）。自己的导航栏等试验后再看（decisions.md 2026-12-16）。
- **不做 Capacitor、Tauri、Electron。** 等试验的数字出来再选。
- **不拿来天天用。** 这是试验版，页面角上写着“试验版”和版本号。

## 4. 怎样算成功

### 量什么

| 量什么 | 怎么量 |
|---|---|
| **冷启动**：Chrome 没开着（从最近任务里划掉），点主屏幕图标，到地图画出来、可以点 | 两种一起：网页版自己记（从页面开始加载到地图第一次画完，`performance.now()`，记在本机最近 20 次，页面上有一个“计时”面板可以看）；加上屏幕录像数帧，因为页面自己量不到“点图标到页面开始加载”那一段 |
| **热启动**：App 在后台，切回来 | 同上 |
| **对比**：同一台手机，同一个文件，Obsidian 打开要多久 | 屏幕录像数帧，从点 Obsidian 图标到这个空间画出来。再加 Obsidian“社区插件”设置里“调试启动时间”的截图（调研时已经请 Andrew 截过） |
| **每种 5 次，取中间值** | 第一次常常特别慢（缓存），中间值不受一两次偶然影响 |
| 打开文件夹、列出 Forma 文件要多久 | 网页版自己记 |
| 编辑、保存、同步到电脑、电脑上用插件打开，内容对不对 | 按 W2 的清单手动做，每一项打勾 |

### 门槛（建议，Andrew 可以改）

| 结果 | 条件 |
|---|---|
| **成功** | 冷启动中间值 ≤ 3 秒，**并且**不到 Obsidian 同一个文件的一半；热启动 ≤ 1 秒；W2 的读写清单全部通过，没有丢内容；重启手机后文件夹的允许最多要点一下 |
| **部分成功** | 快了，但读写清单有一项不过（例如保存不稳）。说明“快”是真的，网页的文件访问不够好，正式 App 要用 Capacitor 自己读写 |
| **不成功** | 冷启动没有比 Obsidian 快一半。说明慢的不只是 Obsidian，要回头看 Forma 自己（重画，language-and-gpui.md 的 V1 到 V3） |

这个对比只说明“离开 Obsidian 能省多少”，不说明 Forma 自己的代码变快了。打开以后的速度（改一下要重画多久）两边一样，那是另一件事（V1 到 V3）。

## 5. 盲点检查：可能出错的地方

先列出来，每一步动手前看一遍。“对策”写的是这一步要做的事。

| # | 可能以为 | 实际查到的 | 依据 | 对策 |
|---|---|---|---|---|
| 1 | Android Chrome 能打开手机上任何文件夹 | Android 11 起，系统的文件夹选择器不让选：内部存储的最上层、`Download` 文件夹本身、`Android/data` 和 `Android/obb`。如果 vault 放在 Obsidian 的“App 内部存储”（在 `Android/data` 里），Chrome 打不开 | 来源：[Android 11 存储说明](https://developer.android.com/about/versions/11/privacy/storage) | W2 第一件事：在 Andrew 手机上确认 vault 在哪里、选得到。选不到就停下来报告，这本身就是一个结果 |
| 2 | 网页写文件和 Obsidian 一样稳 | Android 上网页写文件**不保证“要么全写完要么没写”**，改名也不是一步完成。写到一半 Chrome 被关掉，文件可能只有一半，Syncthing 还可能把这半个文件送到电脑 | 来源：[Chromium 讨论](https://groups.google.com/a/chromium.org/g/blink-dev/c/x3IcFv2jY6c/m/LUOy9WHHBQAJ) | 写完立刻读回来比一下。但写到一半被关掉时，读回来根本不会发生，所以还要：**打开文件时**先检查它能不能读（zip 完整、内容能解析），读不了就不打开，提示并提供“用本机留存的上一版恢复”（本机版本在 IndexedDB，已有）。Syncthing 可能已经把半个文件送到电脑，插件打开时也会报读不了；恢复后好的那份再送过去。W2 清单第 5 项正是测这个情况。**试验期间只开一个测试文件夹**（见第 8 节） |
| 3 | 允许一次以后一直有效 | 电脑上：装到桌面或主屏幕的网页 App，允许过就一直有效；没安装的网页每次来要再点“每次访问都允许”。Android 上是不是一样，文档没写 | 来源：[Chrome 博客](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api) | W2、W3 在手机上试：重启 Chrome、重启手机后要点几下。记进结果 |
| 4 | 别的设备改了文件，网页版会知道 | 电脑上的 Chrome 有“文件夹变了就通知”（FileSystemObserver）；Android 的 Chrome 没有 | 来源：[caniuse](https://caniuse.com/mdn-api_filesystemobserver) | 回到前台（`onFront`，已有）和页面可见时每几秒看一次：打开的文件的修改时间，**还有它所在文件夹里新出现的 Syncthing 冲突副本**（`.sync-conflict-`）。冲突副本只有经过 `MapStores.changedOutside` 才会被合并（读码：`store/registry.ts`），只看原文件的修改时间会漏掉它。电脑上有通知就用通知。合并完的副本要能删（`Files.trash`），否则会一直留在文件夹里 |
| 5 | 列出整个 vault 很快 | 手机上网页读文件要过系统的一道“桥”，每个文件都比电脑慢；有人报告很大的文件夹让 Chrome 卡住 | 来源：同 #2 的讨论；调研第 7 节 | 启动时不扫整个 vault：直接打开上次的文件（记住它在文件夹里的路径）；文件列表点开哪个文件夹才读哪个；“所有 Forma 文件”搜索在后台慢慢读；跳过 `.obsidian`、`.stversions`、`.trash`、`.git`。**但** `Vault.list()` 和 `Vault.get()` 是同步的，以为所有文件都已经知道（读码：`vault/linkfiles.ts` 的链接和 `[[` 提示、`vault/pictures.ts` 找图片、`MapScreen.openForma` 先 `vault.get`）。所以要先填一份小名单：打开的文件所在的文件夹，加上这个文件里链接和图片指向的路径（逐个直接去看在不在），后台列完再补全 |
| 6 | 新图片放哪里无所谓 | 插件把新图片放在 Obsidian 设置的“附件文件夹”。网页版放错地方，Obsidian 里会显得乱 | 读码：`attachmentPath` | 只读 `.obsidian/app.json` 里的附件文件夹设置；读不到就放在 `.forma` 旁边。**永远不写 `.obsidian` 里的任何东西** |
| 7 | 同一个文件在两边看起来一样 | 文件里存的是手动拉过的宽度（`customWidth`）和自由放置的位置；笔记框和 Node 的高度、换行是每次打开时按字体量出来的，不存（读码：`layout.ts` 的 `Measure`、`MeasureNote`）。所以字体不同时，同一个文件在网页版和 Obsidian 里**看起来**会不一样（换行、高度、挤在一起的地方），而按量出来的大小放新东西时，位置也会跟着差一点 | 读码；推断 | 用和 Obsidian 一样的字体设置。插件的冒烟测试页用的是假 Obsidian，不是 Obsidian 真的字体，所以“两个测试页量得一样”证明不了什么。改为：W1 冒烟测试打开一个真的插件保存过的 `.forma` 样本，不改内容保存一次，文件内容不能变（没有因为量法不同而写进别的东西）；W2 清单加一项：手机网页版改过的空间，电脑 Obsidian 打开，看起来对不对 |
| 8 | 按键都一样 | 浏览器标签页里 Ctrl+W、Ctrl+T、Ctrl+N 网页拿不到；读剪贴板（菜单里的“粘贴”）Chrome 会弹一次允许；Ctrl+V 本身不弹 | 推断，W1 列出实际哪些不同 | 列进 W1 的报告；安装成 App 后再看一遍 |
| 9 | 手机网页和 Obsidian 手机版一样 | Android 的返回手势会直接离开网页；地址栏会伸缩；键盘弹出时可见区域变小 | 推断 | W2：打开笔记页（半屏）时加一条返回记录，返回先关笔记页；用 `visualViewport` 算键盘 |
| 10 | 浏览器存的东西不会丢 | 手机空间不够时 Chrome 可以清掉网页存的数据（记住的文件夹、本机版本） | 来源：浏览器存储的一般规则（推断适用） | 启动时请求“持久存储”（`navigator.storage.persist()`）；丢了最多是要重新选文件夹，文件本身在 vault 里不受影响 |
| 11 | 两边同时开同一个文件会打架 | 插件已经会处理“磁盘上的文件变了”（保存前先看磁盘，两边都改了按 Node 合并） | 读码：`store/mapstore.ts` | W1、W2 各测一次：电脑上 Obsidian 和网页版同时开同一个文件，轮流改 |
| 12 | 网址公开，别人能看到我的文件 | 网页版的代码本来就公开（仓库是公开的）。文件只在你自己的设备上读写，不上传，不加统计 | 读码；设计 | 页面不连任何服务器，只从网址下载代码。写进页面的“关于” |
| 13 | 更新了代码，手机上马上是新的 | 为了离线和快，W3 会把代码存在手机上（service worker）。可能还在用旧版 | 推断 | 页面角上显示版本号；有新版时下次打开换上，并提示一行 |
| 14 | 现有的检查规则直接能用 | `lint` 的 Obsidian 规则对所有 `.ts` 生效，有几条在网页版里没意义 | 读码：`lint/eslint.config.mjs` | W1 给 `web/` 加一段规则设置，只关掉不相关的，不关测试 |
| 15 | 手机或电脑看屏幕大小就知道 | Obsidian 告诉 Forma 是不是手机。网页要自己判断 | 推断 | 用“主要是触摸”（`pointer: coarse`）加屏幕宽度，不看浏览器名字 |
| 16 | Chrome 在后台随时会关掉网页，没保存的就丢了 | 对 | 推断 | 页面切到后台（`visibilitychange`、`pagehide`）时立刻把排队的保存做完 |

## 6. 步骤

三步，按顺序做。每一步都是一个 PR，都有自己的冒烟测试，CI 全绿、`/code-review` 没有未处理的问题再合并。插件不变，所以不发版、不改版本号。

### W1：电脑上的 Chrome 打开、编辑、保存一个 `.forma`

**模型：Sonnet 5.5 high。** 合并：要合并卡（见第 8 节偏离 2）。

做什么：

1. `obsidian-plugin/web/`：`index.html`、`shell.ts`（网页版的 `ScreenShell`）、`files.ts`（用浏览器文件夹访问实现 `Files`，见第 3 项）、`vault.ts`（列文件、图片地址、新附件位置）、`menu.ts`（自己画的菜单，带子菜单，鼠标和触摸都能用，44 px 触摸区）、`icons.ts`（用到的 Lucide 图标）。
2. 打开方式：一个“打开文件夹”按钮，选 vault（或一个测试文件夹），左边一个简单的列表（文件夹和 `.forma` 文件），点一个就打开。记住这个文件夹（存在本机的 IndexedDB），下次打开直接回到上次的文件。
3. 图片地址：`Vault.url` 是同步的（读码：`core/platform.ts`），网页读文件是异步的。做法：打开文件时先把这个空间用到的图片读成本机地址（blob URL）；新加的图片保存后马上登记。图片多的空间要量一下这一步多久。
   `Vault.list()`、`Vault.get()` 也是同步的：打开文件前先填好小名单（盲点 #5）。
   `Files`：读、写、修改时间、列文件夹，加上 `trash`（网页没有回收站，就删掉；只用在合并完的冲突副本上）。不做改名。
   打开文件前先检查能不能读，读不了提供用本机版本恢复（盲点 #2）。
4. 打包：`web/build.mjs` 输出到 `build/web/`（不提交）。
5. **发布到网址：** 加一个 GitHub Pages 的工作流，合并到 `main` 时把 `build/web/` 发布到 `https://wander-yd.github.io/forma-new/`。这样 Andrew 不用自己编译就能在电脑上试（见第 8 节偏离 1）。这个工作流和插件的发布工作流分开，不碰版本号。
   **要先打开 GitHub Pages**：这个仓库现在没开（`has_pages: false`），工作流自己的权限开不了。W1 线程先试着用 API 打开（Source 选 GitHub Actions）；不行就在合并卡上写一步请 Andrew 做：仓库 Settings > Pages > Source 选 GitHub Actions。没开之前，发布那一步会失败，网址打不开。
6. 让 CI 真的检查 `web/`（读码：现在的类型检查只看 `src/` 和 `main.ts`，`tsconfig.json`；单元测试只找 `src/**/*.test.ts`，`test-entry.mjs`；边界测试只走 `src/`；`smoke/run-all.mjs` 是一张固定的单子）：
   - `tsconfig.json` 加上 `web/**/*.ts`（或者 CI 多跑一个只管 `web/` 的类型检查）；
   - 单元测试的查找加上 `web/**/*.test.ts`；边界测试也走 `web/`；
   - `smoke/run-all.mjs` 加上 `web.mjs`；
   - `npm run build` 之外也跑一次网页版的打包，打包失败 CI 就失败。
7. 测试：
   - 边界测试：`src/` 不能引用 `web/`；`web/` 不能引用 `obsidian` 和 `src/obsidian/` 里碰 Obsidian 的文件。
   - 单元测试：`web/files.ts` 用一个假的文件夹对象测读、写、列、修改时间。
   - 冒烟测试 `smoke/web.mjs`：Playwright 点不了系统的文件夹选择器，所以测试用浏览器自带的私有文件夹（OPFS，`navigator.storage.getDirectory()`），它给的是**同一种**文件夹对象。测：打开、加 Node、打字、保存、重新加载后内容还在、右键菜单、一个手机大小的页面用触摸点一遍；点一个链接，指向还没列过的文件夹里的文件（盲点 #5）；放一个冲突副本进去，打开的空间把它合并、副本被删掉（盲点 #4）；一个只写了一半的文件，打开时提示并能恢复（盲点 #2）。
   - 不乱写测试：打开一个真的插件保存过的 `.forma` 样本，不改内容保存一次，文件内容不能变（盲点 #7）。

Andrew 看到的：电脑上打开那个网址，点“打开文件夹”，选一个测试文件夹，打开一个空间，改一下，Obsidian 里打开同一个文件能看到改动。

完成标准：上面的测试都过；报告列出网页版里和插件不一样的地方（按键、菜单、缺的功能）。

### W2：手机上打开文件夹，Android 上验证，量时间

**模型：Sonnet 5.5 high。** 合并：要合并卡（同 W1）。

做什么：

1. 手机上能用：判断手机（盲点 #15）、返回手势先关笔记页（#9）、键盘和地址栏（#9）、页面到后台时把保存做完（#16）、回到前台和每几秒看修改时间（#4）、电脑上用文件夹变化通知（#4）。
2. 大文件夹：文件列表点开才读；“所有 Forma 文件”在后台读；跳过隐藏文件夹（#5）。
3. 写完读回来比一下；不一样就停下来提示，不再写（#2）。
4. 读 `.obsidian/app.json` 的附件文件夹，只读（#6）。
5. 计时：页面自己记冷启动、热启动、打开文件夹、列文件的时间，“计时”面板能看、能复制成文字（第 4 节）。
6. 冒烟测试：手机大小的页面、触摸、后台时保存、读回比较。

**Andrew 在手机上做的清单**（线程把它写成一个短页面，一项一项打勾）：

1. 用 Android 的 Chrome 打开网址，点“打开文件夹”，选测试文件夹。记下：选得到吗？vault 在手机的哪里？
2. 打开一个空间，加一个 Node，打几个字，等 Syncthing 送到电脑，电脑上用插件打开，内容对吗？
3. 电脑上用插件改同一个空间，送回手机，网页版看到改动了吗？
4. 两边同时离线各改一处，再联网，两处都在吗？（这时 Syncthing 会在手机上留一个冲突副本：网页版开着这个空间时，应该自动合并，副本被删掉。）
5. 正在保存时把 Chrome 从最近任务里划掉，再打开，文件好好的吗？如果坏了，网页版有没有提示并能用上一版恢复？电脑上插件打开的是哪一份？
6. 手机网页版改过的空间，电脑 Obsidian 打开，看起来对不对（换行、笔记框大小、位置）？
7. 重启 Chrome、重启手机后，要点几下才能回到文件？
8. 计时：冷启动、热启动各 5 次，Obsidian 同一个文件冷启动 5 次（屏幕录像），把“计时”面板的文字和录像发回来。

完成标准：清单 1 到 8 有结果（不一定都通过，不通过也是结果）；线程把数字写进这个文档的第 9 节。

### W3：装到主屏幕，再量一次，写结论

**模型：Sonnet 5.5 medium。** 合并：自动合并（只加安装需要的文件，不碰读写）。

做什么：

1. 网页 App 的说明文件（manifest：名字、图标用 Forma 的黑白方块 logo、竖屏）和一个 service worker，把代码存在手机上，冷启动不等网络（盲点 #13：显示版本号，有新版下次打开换上）。
2. 请求持久存储（#10）。
3. Andrew 在手机上：Chrome 菜单“添加到主屏幕”（或“安装 App”），从主屏幕图标打开，**再做一次 W2 清单的第 7、8 项**（安装后的允许是不是一直有效；冷启动和热启动）。电脑上也可以装一次，看一眼。
4. 线程把三组数字（Obsidian、网页、装到主屏幕的网页）写进第 9 节，按第 4 节的门槛写一句结论，列出下一步可以选的路（例如：继续用网页版当手机上的快速查看；做 Capacitor App；停下来，先做重画 V1 到 V3）。**选哪条是 Andrew 的决定**，由协调者在下一个 :50 轮问。

## 7. 顺序、依赖和花费

| 步骤 | 依赖 | 模型 | 大概 | 合并 |
|---|---|---|---|---|
| W0 这份计划 | — | Opus 5.5 high | 文档 | 自动合并 |
| W1 | W0 合并 | Sonnet 5.5 high | 1 个 PR，约 1,000 行新代码加测试（推断） | 合并卡 |
| W2 | W1 合并，网址能打开 | Sonnet 5.5 high | 1 个 PR，加 Andrew 在手机上做清单 | 合并卡 |
| W3 | W2 合并，W2 清单 1 到 6 有结果 | Sonnet 5.5 medium | 1 个小 PR，加 Andrew 再量一次 | 自动合并 |

W1 到 W3 都不动插件，可以和别的线程同时进行。W2 的第 1 项如果选不到文件夹（盲点 #1），W2 停下报告，W3 不开。

## 8. 偏离（Deviations）

协调者给的步骤和这份计划有三处不同，都选了保守的做法：

1. **发布到网址提前到 W1。** 原来的安排是 W3 才“发布成网址”。但 Andrew 要在自己的电脑和手机上试 W1、W2，就需要一个网址（他不在本机编译）。所以 W1 加一个只做发布的小工作流；W3 留下“装到主屏幕”和离线缓存。
2. **W1、W2 要合并卡。** 项目规则：动文件保存、同步、文件格式的 PR 要合并卡。W1、W2 是网页版自己的新代码，不改插件的保存，但它们会写 Andrew 真的 `.forma` 文件，Android 上又不保证写入完整（盲点 #2）。按会写文件来算，要合并卡。W3 不碰读写，自动合并。
3. **试验期间只开一个测试文件夹。** 不清楚的地方：在真的 vault 上试，还是在一个副本上。选了保守的：Andrew 在 vault 里建一个测试文件夹（例如 `Forma web test/`），把常用的空间复制进去，网页版只打开这个文件夹。它照样经过 Syncthing，所以同步也测得到；真的空间不会被试验版写坏。W3 结论以后，要不要打开整个 vault 再决定。

## 8b. W1 报告：网页版和插件不一样的地方（W1 做完时写）

**代码：** `obsidian-plugin/web/`（`shell.ts` 外壳、`files.ts` 文件、`vault.ts` 文件名单和链接、`menu.ts` 菜单、`icons.ts` 图标、`kv.ts` 记住文件夹、`versions.ts` 恢复、`build.mjs` 打包）。插件的行为没有改，只给 `MapScreen` 加了一个只有网页版用的 `settle()`（页面进后台或关闭时先把正在打的字存下来），再加一个 `src/boundaries.test.ts` 新规则：`src/` 不能引用 `web/`，`web/` 不能用 Obsidian。检查：类型检查、lint、单元测试（`web/*.test.ts`）、`npm run build:web`、冒烟 `smoke/web.mjs`（用浏览器私有文件夹 OPFS 代替选择器）都进了 CI。

**和插件不一样：**

- 按键：Ctrl+C、V、X、D、A、Z、Y、F、=、-、0、Enter、Tab、B、I、U、K 等由页面窗口上的一个监听处理（`web/keys.ts`），和插件用 Scope 一样地先于页面其它部分。浏览器自己的 Ctrl+W、Ctrl+T、Ctrl+N 页面拿不到（盲点 8）。安装成 App 后再看。
- 菜单：自己画的（`menu.ts`），鼠标放在有子菜单的行上就展开，触摸点一下展开；触摸屏每行至少 44 px。图标是打包进来的 Lucide 子集（`icons-data.ts`），和 Obsidian 的图标是同一套名字。
- 没有：Daywheel、快速记录（quick capture）、设置页、改名跟随中心 Node（FN1，网页里关掉）、导航栏（只有文件夹和 `.forma`、`.xmind` 的列表和“New Forma space”）、别的 `.md` 笔记（点链接只提示“请在 Obsidian 里打开”）、反向链接（那份索引是 Obsidian 的）、复制文件到别的程序（Copy file、Share）、标签页名字。
- 文件：写完读回来比大小，不一样就报错、不记为已保存（盲点 2）。读的时候文件在读的中途被改了（浏览器给的是旧快照）会重试。文件读不了就不打开，可以用这台设备留的最后一个能读的版本恢复，坏的那份先留成 `<名>.forma.damaged-<时间>`。
- 变化：没有文件夹变化通知，页面看得见时每 3 秒看一次打开的文件所在的文件夹，回到前台也看一次；Syncthing 冲突副本交给和插件同一套 `MapStores` 合并，合并完删掉副本（网页没有回收站，直接删）。
- 图片：打开文件时把同文件夹的图片读成本机地址；一个文件还没见过就在后台找，找到后画面自己重画。超过 80 MB 的图片和视频不读（试验版）。
- 看起来：同一个文件的字体用 `--forma-*` 的后备值，不是 Obsidian 主题的字体，所以换行和高度可能和 Obsidian 里有一点不同（盲点 7，W2 清单第 6 项）。
- 网址：`.github/workflows/pages.yml` 把 `build/web/` 发到 `https://wander-yd.github.io/forma-new/`。GitHub Pages 要 Andrew 在仓库 Settings > Pages > Source 选 GitHub Actions（从这里用 API 打不开，被代理拒绝）。

## 8c. W2 报告：手机用的部分（W2 做完时写）

**这一步做了什么**（代码在 `obsidian-plugin/web/`，插件只多了三个只给网页版用的小口：`MapScreen.pageOpen`、`closePage()` 和外壳可选的 `pageChanged`）：

- **返回手势**（盲点 9，`web/layers.ts`）：手机上，文件列表盖在地图上、或笔记页打开时，各占一条历史记录，Android 的返回先关最上面那一层，再返回才离开页面。页面自己关掉（点 ✕、选了文件）时把那一条还回去。只在手机模式生效。
- **键盘和地址栏**（盲点 9，`web/device.ts`、`index.html`）：页面声明 `interactive-widget=resizes-content`（键盘弹出时页面真的变矮），并用 `visualViewport` 的高度当后备（`--fw-vh`）。**没有在真手机上看过。**
- **大文件夹**（盲点 5）：文件列表只读名字，不去问每个文件的修改时间。打开一个空间时，同一文件夹只看 `.forma`、`.xmind`、`.md`（和已经认识的文件）的时间；图片和别的文件等地图问到才去看、才读。测试：150 张图片的文件夹，打开旁边的空间只看了不到 40 个文件（以前 458 个）。
- **文件夹有变化通知就用通知**（盲点 4，`web/observer.ts`）：Chrome 电脑版有 `FileSystemObserver`，打开的文件所在的文件夹一变就马上看一次；Android 没有，仍是每 3 秒看一次（页面看得见时）。
- **计时**（第 4 节，`web/timing.ts`）：栏上的秒表按钮打开“计时”面板，记最近 20 次：`load`（页面开始到第一个空间画完，只在页面自己打开上次的文件时记）、`resume`（回到前台到地图画完）、`folder`（开始到文件夹列出来）、`open`（点一个空间到画完）。面板有“复制”，文字里带浏览器、屏幕大小、是否装成 App。页面分不出“冷”和“热”：冷启动 = 先把 Chrome 从最近任务划掉再打开；热启动 = 切走再切回来（`resume`）。
- **早就有（W1）**：页面进后台或关闭时先存、写完读回来比大小、文件读不了先不打开并能恢复、`.sync-conflict-` 副本合并后删掉、请求持久存储、只读 `.obsidian/app.json` 的附件文件夹。

**没法在云端试的**（要 Andrew 在手机上看）：选文件夹的限制（盲点 1）、写入不完整（盲点 2）、允许能不能一直有效（盲点 3）、真实时间、键盘。

### Andrew 在手机上做的清单

**先在电脑上做一次（两步）**

1. GitHub 仓库 Settings > Pages > Source 选 **GitHub Actions**（W1 就该做了；没做的话，网址打不开）。W2 的 PR 合并后网址才有手机用的新版。
2. 在 vault 里建一个文件夹 `Forma web test/`，把几个常用的空间**复制**进去（不是移动）。等 Syncthing 送到手机。网页版只打开这个文件夹。

**手机上（Android Chrome 132 以上）**

1. 打开 `https://wander-yd.github.io/forma-new/`，点“打开文件夹”，选 `Forma web test`。记下：选得到吗？vault 在手机的哪个位置？（选不到的话停下来告诉我，这本身就是结果。）
2. 打开一个空间，加一个 Node，打几个字。等 Syncthing 送到电脑，电脑上用插件打开：内容对吗？
3. 电脑上用插件改同一个空间，等它送回手机：网页版几秒内看到改动了吗？
4. 手机和电脑都先断网，各改一处，再联网：两处都在吗？（手机上的冲突副本应该自动合并，副本消失。）
5. 正在打字时把 Chrome 从最近任务划掉，再打开：文件好好的吗？坏了的话，网页版有没有提示并给“恢复”按钮？
6. 手机网页版改过的空间，电脑 Obsidian 打开：换行、笔记框大小、位置看起来对吗？
7. 重启 Chrome、再重启手机：要点几下才回到文件？
8. 返回手势：打开笔记页，按返回：先关笔记页吗？列表盖在地图上时按返回：先关列表吗？键盘弹出时，正在打的那一行还看得见吗？
9. 计时：把 Chrome 从最近任务划掉，再打开网址，重复 5 次；再点右上角秒表按钮，“复制”，把文字发给我。再用屏幕录像录 Obsidian 同一个空间冷启动 5 次。

## 9. 结果（W2、W3 填）

| 量什么 | Obsidian | 网页版 | 装到主屏幕的网页版 |
|---|---|---|---|
| 冷启动中间值 | | | |
| 热启动中间值 | | | |
| 打开文件夹、列文件 | — | | |
| 重启后要点几下 | — | | |

W2 清单结果、结论：待 Andrew 在手机上做完第 8c 节的清单后填。

## 10. 来源

- Obsidian Android 启动时间报告：[Obsidian 论坛](https://forum.obsidian.md/t/android-1-318ms-of-plugin-startup-time-is-unattributed-other-and-2-8s-is-spent-before-any-plugin-loads/118720)
- Android 的 Chrome 打开本机文件和文件夹（Chrome 132 起），Android 上写入不保证完整、大文件夹卡住的报告：[Chromium blink-dev 讨论](https://groups.google.com/a/chromium.org/g/blink-dev/c/x3IcFv2jY6c/m/LUOy9WHHBQAJ)
- 允许一直有效（Chrome 122 起，安装后的网页 App 自动保留）：[Chrome 博客](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api)
- 打开文件夹的支持情况（Chrome Android 支持，iOS Safari 到 27.3 仍不支持）：[caniuse](https://caniuse.com/mdn-api_window_showdirectorypicker)
- 文件夹变化通知（只有电脑上的 Chrome）：[caniuse](https://caniuse.com/mdn-api_filesystemobserver)
- Android 11 起文件夹选择器不能选的地方：[Android 开发者文档](https://developer.android.com/about/versions/11/privacy/storage)

页面是通过工具读的，有的是几天前的缓存副本（2026-12-11 到 12-15）。Android 上允许能不能一直有效、大文件夹多慢，只有在 Andrew 的手机上试了才知道，这正是 W2 要回答的。
