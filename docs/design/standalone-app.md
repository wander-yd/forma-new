# Forma 自己的 app（Windows，之后 Android）

**状态（2026-12-26）：只有设计，还没写代码。** 第 9 节的第 1 个选择 Andrew 答了，第 2 个等他，正文先按建议的写。动手要等他回 go，而且排在 PDF、流程图和一起编辑之后（第 10 节）。

> 仓库里的这份是正本。相关：[architecture.md](../architecture.md)、[web-shell.md](web-shell.md)（网页版，app 从它长出来）、[file-sync.md](file-sync.md)、[research/architecture-routes.md](../research/architecture-routes.md)（12-16 的路线比较）。读的代码：`main` 265a734（0.5.75）。图里的 space 是真的 Forma 画面（网页版），外面的窗口、列表和手机页是画的，文件是编的。

![电脑](standalone-app/desktop.png)

## 1. 一句话

一个装在电脑和手机上的 Forma，打开的就是现在 Obsidian 用的那个文件夹、同样的 `.forma` 文件。**Obsidian 插件照旧，两边随时换着用**，不用转换，也不用搬。同步还是 Syncthing，没有账号，没有月费。

它和之前的决定怎么接：

- 12-16 决定“先做网页版试用，再决定要不要做能安装的 app”（[decisions.md](../decisions.md) 的 Direction）。试用没有做完：网页版 W1、W2 好了，手机上的量法没有填（[web-shell.md](web-shell.md) 第 9 节是空的）。Andrew 12-26 要求开始看 app，所以设计先走。**没填的那几个数字在第 A1、B1 步直接用 app 量**，不用再回头做 W3。
- 12-16 决定“先用 Notebook Navigator，不自己做文件夹列表”。那是说 Obsidian 里面，插件不变。app 里没有 Notebook Navigator，所以 app 要有一个自己的简单列表。

## 2. 现在到哪里了

地图画面（`MapScreen`）早就不靠 Obsidian。它要的东西都从一张单子（`src/screen/shell.ts` 的 `ScreenShell`）拿，Obsidian 是一个外壳，网页版是第二个外壳（`obsidian-plugin/web/`，约 2,200 行）。app 是第三个，大部分从网页版来。整个插件里真正用到 Obsidian 的只有 7 个文件（`src/boundaries.test.ts` 的 `OBSIDIAN_RUNTIME`）。

**还靠 Obsidian 的功能**，和在 app 里怎么来：

| 功能 | 现在靠 Obsidian 的什么 | app 里 | 步 |
|---|---|---|---|
| 地图、note box、看板、Sprint 框、Gantt、连线、Boundary、标签、搜索 | 不靠 | 直接能用 | A1 |
| 放在 `.md` 里的 note 和看板（文字在 space 里显示） | 不靠 | 直接能用 | A1 |
| 分页、分页名字、记得看到哪里 | 工作区 | 自己的分页 | A2 |
| 文件夹列表 | Notebook Navigator | 自己的简单列表 | A2 |
| Quick switch、大纲面板、快捷键、命令 | 命令和热键 | 同一份命令单（`src/commands.ts` 已经不靠 Obsidian），接上键盘 | A2 |
| 右边页面列表的新建、改名、移动、删除 | 文件管理 | Rust 层做；删除照 Obsidian 的设置，进回收站或 `.trash` | A3 |
| 贴网址自动拿标题 | `requestUrl` | Rust 层去拿 | A3 |
| Copy file、Show in folder、Open in default app | Electron | Rust 层做 | A3 |
| 打开链接指到的 `.md` | Obsidian 自己打开 | 见第 9 节第 2 个选择 | A3 |
| 找回删掉的附件 | 读 `.trash` | 读同一个 `.trash` | A3 |
| Tasks 分页、Daywheel 分页和框、打字认时间 | 分页外壳、日程文件 | 画面本身不靠 Obsidian，换外壳 | A4 |
| Quick capture | Obsidian 的弹窗 | 自己的窗口 | A4 |
| 设置页 | `PluginSettingTab`、`data.json` | 自己的设置页，和插件共用设置（第 6 节） | A4 |
| PDF 翻页 | `loadPdfJs` | 自带 `pdfjs-dist`（Apache-2.0） | A5 |
| 流程图和 Mermaid 图 | Obsidian 1.15 自带的 Pele | 自带 `pele`（MIT），已经是开发依赖 | A5 |
| Share…、Preview、一起编辑 | `requestUrl` | Rust 层送出 | A5 |
| 笔记里谁链到这个 space（反向链接）、Obsidian 的标签 | `metadataCache` | **没有**。要读全部 `.md`，先不做 | 以后 |
| 给 Obsidian 搜索用的只读副本 | 只对 Obsidian 有意义 | 不需要，插件照旧写 | 不做 |
| 主题颜色 | Obsidian 的主题 | Forma 自己的浅色和深色，跟着系统 | A2 |

## 3. 用什么做外壳

比了四种。Andrew 用 Windows 和 Android，没有 iPhone。

| | Windows | Android | 程序共用 | 大小（别人量的，macOS） | 缺点 |
|---|---|---|---|---|---|
| **Tauri 2（选它）** | 系统的 WebView2 | 系统的 WebView | 两边一套 | 57 MB，空着时内存 109 MB | 要写一小层 Rust；Android 这边比较新 |
| Electron | 自带 Chromium，和 Obsidian 一样 | 没有，要另外用 Capacitor | 文件层要写两次 | 323 MB，128 MB | 两套外壳 |
| Capacitor | 没有 | 系统的 WebView，和 Obsidian 手机版一样 | 同上 | 没有数字 | 只有手机 |
| 装在桌面的网页版 | Chrome 或 Edge | Chrome | 已经有了 | 几乎没有 | 没有回收站、Show in folder；Android 上写文件不完整、收不到变化通知；要有网址 |

选 Tauri 的理由：Windows 和 Android 一套外壳、一层文件程序，界面仍然是现在的 TypeScript。这不违反 12-16 “不改语言”的决定：Rust 只管文件、窗口、更新，不碰画面和计算，估计几百行。

**后路。** A1 是试做。要是 WebView2 或 Rust 这层有过不去的地方，Windows 换 Electron、Android 换 Capacitor，TypeScript 那边只换一个文件层，不会白做。

## 4. 安装、更新、费用

| | Windows | Android |
|---|---|---|
| 安装 | 从 GitHub release 下载安装程序，双击 | 从 GitHub release 下载 APK，点开 |
| 第一次会看到 | SmartScreen 的警告：More info → Run anyway | 允许浏览器安装 app；允许 Forma 用“所有文件” |
| 更新 | app 打开时看一次，有新的就在角落写 Update ready，关掉时装上。不会突然重开 | 一样看一次，按一下下载，Android 再问一次 |
| 费用 | 0 | 0 |

- **没有签名的 app 会被 Windows 的 Smart App Control 直接挡住**，没有“仍要运行”。它只在一部分 Windows 11 电脑上开着。A1 第一件事就是在 Andrew 的电脑上看：Windows Security → App & browser control → Smart App Control。开着的话，要么关掉它，要么走 Microsoft Store（个人账号免费，Store 会代签），不需要买证书。
- 买证书不划算：普通的一年 US$150 起；微软便宜的那种（约 US$10 一个月），个人只开放给美国和加拿大。
- **Android 2027 年起会查开发者身份**，全球推行。到时没登记的 app 要走一次“进阶”流程（等一天），或者用免费的小范围账号登记（最多 50 台，不用交证件）。自己用够了，不用现在做。
- 更新包用一把自己的钥匙签名，app 只收这把钥匙签的包。钥匙放在 GitHub 的 secret，另外留一份在 Andrew 自己的地方。**丢了就不能再自动更新**，要手动重装一次。钥匙不会出现在聊天里。
- **和插件同一个仓库、同一个版本号、同一个 release。** 插件的三个文件先发布，BRAT 照旧马上拿到；安装程序由另一个工作随后放进同一个 release。它失败了，插件不受影响，app 只是这次没有更新。插件每次合并都发布，所以 app 一天最多提醒一次。

## 5. 最大的风险：Obsidian 和 app 同时开着同一个文件

这一定会发生。**现在的保存方法在这种情况下会悄悄丢掉改动**，我用真的保存程序模拟过：两份程序开同一个文件，各改不同的 Node，每种 150 轮。

| 怎么改 | 现在的程序 | 只加“保存编号检查” | 只加一把锁 |
|---|---|---|---|
| 两边同一瞬间存 | 6 轮出错，1,381 个改动丢 7 个 | 6 轮出错，1,394 个丢 7 个 | 0 |
| 相差约 0.1 秒 | **16 轮出错，930 个丢 16 个** | 0 | 0 |
| 相差约 0.1 秒，变化通知晚到 0.3 秒 | **10 轮出错，934 个丢 10 个** | 0 | 0 |

相差 0.1 秒的那两种，连冲突副本都没有，没有任何提示。

**为什么。** 保存前会先读文件，看和上次一样才写；但“读”和“写”之间有一点空隙，两个程序可以一起通过。之后收到较新的文件、自己又没有没存的改动时，直接换成较新的那份，没有看它是不是接着我刚存的那次写的。

**怎么修（A0，写 app 之前先做）：**

1. **保存编号检查。** 12-16 已经决定、还没做的那件事（[decisions.md](../decisions.md) “Sync stays with Syncthing”）：较新的文件不是接着我上次存的，就合并，不是换掉。它也补上 Obsidian Sync 会丢改动的洞，所以就算不做 app 也值得做。
2. **一把锁。** 电脑上，插件和 app 写同一个文件前先拿同一把锁，读、比较、写完再放开，只有几毫秒。锁放在这台电脑自己的文件夹（`%LOCALAPPDATA%`），不放在 Syncthing 的文件夹里。拿着锁的程序当掉了，过几秒锁自动失效。
3. **写完整才换上去。** app 先写一个临时文件，再一次换成正式的，断电也不会剩半个文件。

`.md` 和 Daywheel 的日程文件也要用同一把锁。Daywheel 每天一个小文件、整个写，模拟没有包括它，A0 要一起测。

另外模拟过一种：Syncthing 留下冲突副本，而两个程序**同时**发现、同时去合并。300 轮，内容都对，也没有多出来的文件。

**没有测过的**：上面全是在内存里跑的，不是真的 Windows、真的 Obsidian、真的 Syncthing。A1 要在真的电脑上再跑一次。Android 上 Obsidian 插件拿不到这把锁；那里通常只有一个 app 在前面，靠第 1 点，加上切到后台前先存好。B1 要量。

## 6. 其他容易出事的地方

| 事 | 会怎样 | 怎么办 |
|---|---|---|
| 插件旧、app 新（或相反） | 旧的那个没有锁，也没有检查 | A0 先跟插件发布，所有设备都更新了才给 app。两边同版本号，app 看得出插件比较旧就提醒 |
| 另一个程序写到一半 | 读到半个文件 | 已经有：读不通就等，不会写回去。Syncthing 自己是写完整才换上去的（[file-sync.md](file-sync.md)） |
| 冲突副本 | 两边各合并一次 | 试过没问题（第 5 节） |
| app 写文件时的临时文件 | Syncthing 把它也送到别的设备 | 它只存在几毫秒，照理送不出去；A1 要在真的 Syncthing 上看 |
| 设置在插件的 `data.json` 里（master map、模板、星期安排、颜色、快捷键） | app 里要重新设一次，两边越来越不同 | 共用的设置搬到 `planner/settings.json`，和存下来的筛选 `planner/filters.json` 放一起，两边都读。旧的 `data.json` 留着不动。会同步到每台设备。A4，有合并卡 |
| 这台设备的旧版本、看到哪里 | 两边各记各的 | 接受。app 就像“另一台设备” |
| 在 Obsidian 里改了文件名 | app 里的分页还指着旧名字，再存就多出一个旧名字的文件 | app 从磁盘看到的是“旧的没了，多了一个新的”。同一张图就跟过去，认不出就停下来问，不写回旧名字。A3 先写测试 |
| 贴进来的网页内容 | app 能碰文件，比浏览器危险 | 只让画面用很少的几条命令，路径必须在选的文件夹里面；不运行贴进来的脚本，不载入外面的程序 |
| Windows 和 Android 的 WebView 自己会更新 | 某天画面变了 | 和 Obsidian 手机版一样的风险；CI 用真的 WebView2 跑几条重要的 |
| 一份代码两个产品，越改越分开 | 修一次要修两处 | app 只能有外壳，不能有自己的地图程序；用现在的边界测试（`boundaries.test.ts`）守住。画面的测试两边共用 |
| 发布变慢 | 插件要等 Windows 的打包 | 不等，分开的工作（第 4 节） |
| 新功能要做两次 | 每个功能多花时间 | 新功能先在插件做；要外壳帮忙的，同一个 PR 加到 app。没加的，app 里那个按钮不出现，不会坏 |

## 7. 手机

![手机](standalone-app/phone.png)

- 选文件夹：和 Obsidian、Syncthing 用同一个。要“所有文件”的允许，这也是 Obsidian 放在手机文件夹里时要的那个。`Android/data` 里面的文件夹选不到。
- 首页是列表：最近的，然后是文件夹。下面四个：Spaces、Tasks、Daywheel、Capture，都在拇指够得到的地方，都是 44 px 以上。
- 打开一个 space 就是现在的画面，只读得多、记得快；大搬动用电脑（老规矩）。画面左上角现在给 Obsidian 按钮留的空位，app 里不留。
- 手机的返回：先关菜单，再关 note 页，再回列表，最后才离开。note 页和列表这两层，网页版已经有。
- **真正的好处可能是打开的速度**：不用先等 Obsidian 和它的插件。这还没有量过，B1 第一件事就是量，差不多快的话就不值得做 Android 版。

## 8. app 不做什么

- 不是第二个 Obsidian：没有 `.md` 编辑器（除了放在 space 里的）、没有插件、没有图谱。
- 不自己同步，不要账号，不送使用情况。
- 不改 `.forma` 格式。
- 现在不做 Mac、Linux、iPhone。外壳做得到，没有人用。

## 9. 等 Andrew 选的

| | 问题 | 建议 | 答案 |
|---|---|---|---|
| 1 | 电脑的窗口：左边文件列表加上面分页，还是一个窗口只放一个 space（下面两张图） | 列表加分页，和 Obsidian 一样 | **列表加分页**（12-26） |
| 2 | 点一个指到 `.md` 笔记的链接 | 在 Obsidian 里打开那篇 | 等他 |

![列表加分页](standalone-app/choice-tabs.png)

![一个窗口一个 space](standalone-app/choice-windows.png)

第 2 点的做法：`obsidian://open?path=…`，Obsidian 的帮助里有。论坛有人说在 Windows 上从命令行用会失败，A3 要试；手机上没有写支不支持，B1 试。

## 10. 小步骤

每一步一个 PR。**全部等 go**，排在 PDF（R2 到 R5）、流程图（M3 到 M6）和一起编辑（ET1 到 ET9）之后。例外是 A0：它修的洞现在就在，建议早一点做，也要他的 go。

| 步 | 做什么 | 看得到吗 | 合并卡 | 模型和 effort |
|---|---|---|---|---|
| **A0** | 保存编号检查，加电脑上的锁。先写会失败的测试（第 5 节的三种，加 `.md` 和日程文件） | 不 | **要**（动保存） | Opus 5.6 high |
| **A1** | 试做 Windows 版：选文件夹、打开、改、存。在真的电脑上看：装不装得上、中文输入法、打开多快、和 Obsidian 同时开着改同一个文件。只用一个复制出来的测试文件夹 | 只有试用的安装包 | **要**（写文件） | Opus 5.6 high |
| | **停下来看：好用才往下做。** 不好用就换 Electron，或者留在插件 | | | |
| **A2** | 窗口：列表、分页、Quick switch、大纲、快捷键、浅色和深色 | app | 不用 | Sonnet 5.6 high |
| **A3** | 文件：新建、改名、移动、回收站、拖进来、Show in folder、网址标题、打开 `.md` | app | **要**（会移动和删除文件） | Sonnet 5.6 high |
| **A4** | Tasks、Daywheel、Quick capture、设置；共用的设置搬到 `planner/settings.json` | app，插件不变 | **要**（设置换地方存） | Opus 5.6 high |
| **A5** | PDF、流程图、Share…、一起编辑 | app | 不用 | Sonnet 5.6 high |
| **A6** | 安装程序、自动更新、双击 `.forma` 打开；放进 release | app 第一次正式出 | **要** | Opus 5.6 high |
| | **用两个星期，再决定要不要做 Android。** | | | |
| **B1** | 试做 Android 版：允许、文件、返回、存好才去后台；量打开速度，和 Obsidian 比 | 只有试用的 APK | **要**（写文件） | Opus 5.6 high |
| **B2** | 手机的列表、Tasks、Daywheel、Capture | app | 不用 | Sonnet 5.6 high |
| **B3** | 签名的 APK、更新、从别的 app 分享进来 | app 第一次正式出 | **要** | Opus 5.6 high |

- A6 之前，请另一个线程只读检查一次 A0、A1、A3（Opus 5.6 high）：只看会不会丢文件。
- 以后可以加：电脑上按一个全系统的快捷键就跳出 Quick capture，Obsidian 没开也行。这是插件做不到的，A4 之后很小的一步。

## 11. 还没确定的

- 没有写过一行 Tauri，也没有在 Windows 上跑过。第 3 节的选择是读文档得来的，A1 才证明。
- “所有文件”的允许配 Tauri：Android 的文档说这样可以直接用路径，Tauri 的插件说明里只写了另一种选文件夹的方法。要自己写一小段 Kotlin，B1 试。
- Andrew 的电脑有没有开 Smart App Control，不知道。
- BRAT 会不会介意 release 里多出安装程序：它只要三个文件，照理不会，A6 先用一个测试版本试。
- Forma 的手机画面在 app 里会不会比在 Obsidian 里快，没有数字。
- 大小和内存的数字是一篇文章在 macOS 上量的，Windows 上会不同。

## 来源

读过（2026-12-26）：[Tauri 版本](https://v2.tauri.app/release/tauri/) · [Tauri 更新](https://v2.tauri.app/plugin/updater/) · [Tauri 的 Android 返回](https://github.com/tauri-apps/tauri/pull/16548) · [tauri-plugin-android-fs](https://docs.rs/crate/tauri-plugin-android-fs/28.0.0/source/README.md) · [Electron 更新](https://www.electronjs.org/docs/latest/tutorial/updates) · [Tauri 和 Electron 的大小（Better Stack）](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun.md) · [网页 app 打开文件](https://developer.chrome.com/docs/capabilities/web-apis/file-handling) · [Windows 签名的几种方法](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options) · [Smart App Control](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003) · [Android 开发者验证](https://developer.android.com/developer-verification/guides/faq) · [Android 所有文件](https://developer.android.com/training/data-storage/manage-all-files) · [Obsidian Android](https://obsidian.md/help/android) · [Obsidian URI](https://obsidian.md/help/uri) · [论坛：Windows 命令行打开失败](https://forum.obsidian.md/t/starting-obsidian-from-command-line-with-uri-open-path-is-not-working-under-windows/107025) · [Playwright 和 WebView2](https://playwright.dev/docs/webview2)

推断的，不是读到的：Rust 层几百行；锁放在 `%LOCALAPPDATA%`；release 里多放文件不影响 BRAT。
