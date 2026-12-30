# Forma 自己的 app（Windows，之后 Android）

**状态（2026-12-26）：A0（保存）在插件里（PR 550）；A1（Windows 试用版）已合并（第 14 节）；A2（窗口：文件列表、分页、Quick switch、大纲、命令、快捷键，第 15 节）做好了。A3（管理文件，第 16 节）分成五个 PR，都做好了：A3a（插件跟得上外面的改名）、A3b（app 里改名、移动）、A3c（删除、Copy to…）、A3d（从电脑拖进来、Copy file、网址标题、找回附件）和 A3e（和 Syncthing 撞上）。之后的都还没开始。** 第 10 节的选择 Andrew 都答了；笔记、tag、properties 和 Bases 是他当天加的（第 8 节），文件列表要能一次选几个、搬走、显示全部文件也是（第 13 节）。

> 仓库里的这份是正本。相关：[architecture.md](../architecture.md)、[web-shell.md](web-shell.md)（网页版，app 从它长出来）、[file-sync.md](file-sync.md)、[research/architecture-routes.md](../research/architecture-routes.md)（12-16 的路线比较）。读的代码：`main` 265a734（0.5.75）。图里的 space 是真的 Forma 画面（网页版），外面的窗口、列表、笔记页、表格和手机页是画的，文件是编的。

![电脑](standalone-app/desktop.png)

## 1. 一句话

一个装在电脑和手机上的 Forma，打开的就是现在 Obsidian 用的那个文件夹、同样的 `.forma` 文件。**Obsidian 插件照旧，两边随时换着用**，不用转换，也不用搬。`.md` 笔记和 `.base` 表格也在 app 里打开和改，不用跳到 Obsidian。同步还是 Syncthing，没有账号，没有月费。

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
| 文件夹列表 | Notebook Navigator | 自己的列表：全部文件，藏什么自己选（第 13 节） | A2 |
| Quick switch、大纲面板、快捷键、命令 | 命令和热键 | 同一份命令单（`src/commands.ts` 已经不靠 Obsidian），接上键盘 | A2 |
| 一次选几个文件，搬走或删掉 | Obsidian 手机版没有；电脑有 | 手机和电脑都有，可以撤销（第 13 节） | A3、B2 |
| 右边页面列表的新建、改名、移动、删除；改名后别的笔记里的链接跟着改 | 文件管理（`renameFile`） | Rust 层做；删除照 Obsidian 的设置，进回收站或 `.trash`，不直接抹掉 | A3 |
| 贴网址自动拿标题 | `requestUrl` | Rust 层去拿 | A3 |
| Copy file、Show in folder、Open in default app | Electron | Rust 层做 | A3 |
| 打开和改 `.md` | Obsidian 自己打开 | app 自己的笔记页（第 8 节） | N1、N2 |
| 笔记的 properties | 放在 space 里的 `.md` 已经能看能改（EM6），不靠 Obsidian | 同一个窗口，笔记页也用 | N2 |
| 找回删掉的附件 | 读 `.trash` | 读同一个 `.trash` | A3 |
| Tasks 分页、Daywheel 分页和框、打字认时间 | 分页外壳、日程文件 | 画面本身不靠 Obsidian，换外壳 | A4 |
| Quick capture | Obsidian 的弹窗 | 自己的窗口 | A4 |
| 设置页 | `PluginSettingTab`、`data.json` | 自己的设置页，和插件共用设置（第 6 节） | A4 |
| PDF 翻页 | `loadPdfJs` | 自带 `pdfjs-dist`（Apache-2.0） | A5 |
| 流程图和 Mermaid 图 | Obsidian 1.15 自带的 Pele | 自带 `pele`（MIT），已经是开发依赖 | A5 |
| Share…、Preview、一起编辑 | `requestUrl` | Rust 层送出 | A5 |
| 全部笔记的 tag、谁链到这里（反向链接） | `metadataCache` | 自己的笔记索引 | N3、N4 |
| 在全部笔记里搜字、搜 tag、搜 property | Obsidian 的搜索 | 同一份索引 | N4 |
| Bases（`.base`） | Obsidian 的核心插件，没有公开源码 | 自己读同一个文件 | N5 到 N7 |
| 给 Obsidian 搜索用的只读副本 | 只对 Obsidian 有意义 | 不需要，插件照旧写 | 不做 |
| 主题颜色 | Obsidian 的主题 | Forma 自己的浅色和深色，跟着系统 | A2 |

## 3. 用什么做外壳

比了四种。Andrew 用 Windows 和 Android，没有 iPhone。

| | Windows | Android | 程序共用 | 大小（别人量的，macOS） | 缺点 |
|---|---|---|---|---|---|
| **Tauri 2（选它）** | 系统的 WebView2 | 系统的 WebView | 两边一套 | 57 MB，空着时内存 109 MB | 要写一小层 Rust；手机这边的名声不好（见下） |
| Electron | 自带 Chromium，和 Obsidian 一样 | 没有，要另外用 Capacitor | 文件层要写两次 | 323 MB，128 MB | 两套外壳 |
| Capacitor | 没有 | 系统的 WebView，和 Obsidian 手机版一样 | 同上 | 没有数字 | 只有手机 |
| 装在桌面的网页版 | Chrome 或 Edge | Chrome | 已经有了 | 几乎没有 | 没有回收站、Show in folder；Android 上写文件不完整、收不到变化通知；要有网址 |

选 Tauri 的理由：Windows 和 Android 一套外壳、一层文件程序，界面仍然是现在的 TypeScript。这不违反 12-16 “不改语言”的决定：Rust 只管文件、窗口、更新，不碰画面和计算，估计几百行。

**和之前的调研不一样的地方。** 12-16 的[路线比较](../research/architecture-routes.md)写过：开发者说 Tauri 的手机版调试难、插件难写、文档少，手机“倾向 Capacitor”。那是一个 2025 年 7 月的 r/tauri 帖子，重读了一次：抱怨大多是 iPhone 的；讲 Android 的，一个说很折腾、花了几个星期但做出来了，一个说已经上架、没有问题。我们只要 Android，要的原生功能只有文件和返回。所以先用 Tauri，但**不押死**：B1 之前手机上什么都不建，B1 不顺就用 Capacitor 包同一个 TypeScript，要重写的只有文件那一层。Capacitor 这次没有细读。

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
- **Android 开始查开发者身份。** 2026-09-30 起先在巴西、印尼、新加坡、泰国，而且只管指定的商店；自己下载 APK 安装还不受影响，2027 年推到全球。到时没登记的 app 要开一次“进阶”流程（等一天，之后可以一直开着），或者用免费的小范围账号登记，不用交证件。那种账号能装几台，Google 两页写得不同（6 月的博客写 20 台，现在的问答页写 50 台），自己用都够。B1 开始前再看一次规则。
- 更新包用一把自己的钥匙签名，app 只收这把钥匙签的包。钥匙放在 GitHub 的 secret，另外留一份在 Andrew 自己的地方。**丢了就不能再自动更新**，要手动重装一次。钥匙不会出现在聊天里。
- **和插件同一个仓库、同一个版本号、同一个 release。** 插件的三个文件先发布，BRAT 照旧马上拿到；安装程序由另一个工作随后放进同一个 release。app 不是去问“最新的 release”，而是看一个单独的小文件（放在自己的分支上），安装程序传好了才改它。所以打包失败或还没好的时候，插件不受影响，app 看到的仍然是上一个好的版本。插件每次合并都发布，所以 app 一天最多提醒一次。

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

**锁管不到 Obsidian 自己。** 插件和 app 会拿锁，Obsidian 的笔记编辑器不会。同一篇 `.md` 在 Obsidian 的分页里开着、又在 app 里改，插件今天靠 Obsidian 的 `vault.process` 避开，app 没有这个。app 的做法：写之前再读一次，写完读回来，之后几秒内再看一次；发现对方写过就按行合并（`store/mdcopy.ts` 已经有这个合并），分不清就两行都留。这一种 A0 先模拟，A3 在真的 Obsidian 旁边试（移动文件时要改 `.md` 里的链接，第 13 节），N2 再用在打字上；过不了，就不让 app 改正在 Obsidian 里打开的笔记。

`.md` 和 Daywheel 的日程文件也要用同一把锁。Daywheel 每天一个小文件、整个写，模拟没有包括它，A0 要一起测。

另外模拟过一种：Syncthing 留下冲突副本，而两个程序**同时**发现、同时去合并。300 轮，内容都对，也没有多出来的文件。

**A0 做好了（2026-12-26）**：第 1、2 点，连同 app 必须照做的锁的写法和新的数字，在 [file-sync.md](file-sync.md) §12。

**没有测过的**：上面全是在内存里跑的，不是真的 Windows、真的 Obsidian、真的 Syncthing。A1 要在真的电脑上再跑一次。Android 上 Obsidian 插件拿不到这把锁；那里通常只有一个 app 在前面，靠第 1 点，加上切到后台前先存好。B1 要量。

## 6. 其他容易出事的地方

| 事 | 会怎样 | 怎么办 |
|---|---|---|
| 插件旧、app 新（或相反） | 旧的那个没有锁，也没有检查 | A0 先跟插件发布，所有设备都更新了才给 app。两边同版本号，app 看得出插件比较旧就提醒 |
| 另一个程序写到一半 | 读到半个文件 | 已经有：读不通就等，不会写回去。Syncthing 自己是写完整才换上去的（[file-sync.md](file-sync.md)） |
| 冲突副本 | 两边各合并一次 | 试过没问题（第 5 节） |
| app 写文件时的临时文件 | Syncthing 把它也送到别的设备 | 它只存在几毫秒，照理送不出去；A1 要在真的 Syncthing 上看 |
| 设置在插件的 `data.json` 里（master map、模板、星期安排、颜色、快捷键） | app 里要重新设一次，两边越来越不同 | 共用的设置搬到 `planner/settings.json`，和存下来的筛选 `planner/filters.json` 放一起，两边都读。**一次只改一项**：拿锁、读最新的、改那一项、写回去，不整份盖掉（`tasks/filters.ts` 已经这样做）。搬的次序：先发一版两个地方都写、优先读新的；所有设备都更新后才停写旧的，这样旧插件不会看漏。Syncthing 的冲突副本按项合并。A4，有合并卡 |
| 这台设备的旧版本、看到哪里 | 两边各记各的 | 接受。app 就像“另一台设备” |
| 在 Obsidian 里改了文件名 | app 里的分页还指着旧名字，再存就多出一个旧名字的文件 | app 从磁盘看到的是“旧的没了，多了一个新的”。同一张图就跟过去，认不出就停下来问，不写回旧名字。A3 先写测试 |
| 在 app 里改了文件名，Obsidian 里正开着它 | Obsidian 看到的是“删了一个，多了一个”，插件会把那个分页当成已删除，之后的改动不存 | 插件也要会跟过去：同一张图换了名字，不当成删除。改插件，A3 一起做，先写会失败的测试 |
| 在 app 里改了文件名，别的笔记链到它 | 链接断掉，没有提示 | app 改名时找出写着旧名字的 `.md` 和 `.forma`，照 Obsidian 的写法改，先说会改几个文件。Obsidian 的书签和 Canvas 不改，会说出来。A3 |
| 贴进来的网页内容 | app 能碰文件，比浏览器危险 | 只让画面用很少的几条命令，路径必须在选的文件夹里面；不运行贴进来的脚本，不载入外面的程序 |
| Windows 和 Android 的 WebView 自己会更新 | 某天画面变了 | 和 Obsidian 手机版一样的风险；CI 用真的 WebView2 跑几条重要的 |
| 一份代码两个产品，越改越分开 | 修一次要修两处 | app 只能有外壳，不能有自己的地图程序；用现在的边界测试（`boundaries.test.ts`）守住。画面的测试两边共用 |
| 发布变慢 | 插件要等 Windows 的打包 | 不等，分开的工作（第 4 节） |
| 新功能要做两次 | 每个功能多花时间 | 新功能先在插件做；要外壳帮忙的，同一个 PR 加到 app。没加的，app 里那个按钮不出现，不会坏 |

## 7. 手机

![手机](standalone-app/phone.png)

- 选文件夹：和 Obsidian、Syncthing 用同一个。要“所有文件”的允许，这也是 Obsidian 放在手机文件夹里时要的那个。`Android/data` 里面的文件夹选不到。
- 首页是列表：最近的，然后是文件夹。长按就能选几个一起搬（第 13 节）。下面四个：Files、Tasks、Daywheel、Capture，都在拇指够得到的地方，都是 44 px 以上。
- 打开一个 space 就是现在的画面，只读得多、记得快；大搬动用电脑（老规矩）。画面左上角现在给 Obsidian 按钮留的空位，app 里不留。
- 手机的返回：先关菜单，再关 note 页，再回列表，最后才离开。note 页和列表这两层，网页版已经有。
- **真正的好处可能是打开的速度**：不用先等 Obsidian 和它的插件。这还没有量过，B1 第一件事就是量，差不多快的话就不值得做 Android 版。

## 8. 笔记、tag、properties 和 Bases

Andrew 12-26 说：跳到 Obsidian 很麻烦，要自己打开；tag、properties 之类也要；还有 Bases。所以 app 能打开的不只 `.forma`。

![在 app 里打开一篇 .md](standalone-app/note.png)

### 打开和改 `.md`

底子已经有了：放在 space 里的 `.md` 现在就是用 Forma 的笔记编辑器改的，而且没碰过的地方一个字节不变（[embedded-markdown.md](embedded-markdown.md)）。app 把同一个编辑器放大成一整页，上面是 properties，下面是 Linked from。菜单里另外留 **Open in Obsidian**。

**和 Obsidian 看起来不一样的地方**（用现在的画法一个一个试过；19 种读进来再写出去都一个字不差，所以“看起来不同”不等于会改坏）：

| 写法 | 现在画成 | app 的第一版 |
|---|---|---|
| 标题、列表、打勾、表格、代码、图片、`[[链接]]`、粗体、高亮 | 一样 | 一样 |
| Mermaid 图 | 图 | 图（A5） |
| 引用 `>`、callout、分隔线、`#tag`、脚注、`%%注释%%` | 原文 | N1 加上画法 |
| 数学公式 `$…$` | 原文 | 先是原文 |
| 嵌进来的笔记 `![[别的笔记]]` | 一个链接 | 链接，点了打开；不在里面展开 |
| Dataview、Tasks 这些插件的代码块 | 代码 | 代码，永远如此。插件只在 Obsidian 里跑 |
| 主题、CSS、折叠标题、源码模式 | 没有 | 没有 |

在长笔记上的速度：3,000 行读和排一共约 0.05 秒（云端的电脑，只算计算，没有画到屏幕上）。

### tag、properties、链接、搜索

这几样在 Obsidian 里都来自同一样东西：它把全部笔记读过一次，记在一张表里。app 也要有一张：每个 `.md` 的 properties、tag、链接、标题、别名。只算和记，不改文件；记在这台设备上，之后只重读改过的文件。

| Obsidian 有的 | app 里 | 步 |
|---|---|---|
| 看和改一篇笔记的 properties，类型跟 Obsidian 一样 | 笔记页上面；链接的值可以点 | N2 |
| tag 列表和数目，嵌套的 tag（`#a/b`） | 左边的 **Tags**：点一个，列出有它的笔记**和 Node**。Forma 的 tag 和笔记的 tag 在同一张表里 | N4 |
| 打 `#` 出来的建议 | 现在就有，加上全部笔记的 tag | N3 |
| 打 `[[` 出来的建议 | 现在就有，加上别名 | N3 |
| 反向链接 | 笔记页下面和 Forma 的 Links | N4 |
| 全部笔记搜字，`tag:`、`[property:值]` | Quick switch 找名字，搜索框找字、`#tag` 和 property | N4 |
| 把一个 tag 全部改名 | 先不做，这要改很多文件 | 以后 |
| 关系图、Canvas、每日笔记、模板 | 不做 | 不做 |

### Bases

![在 app 里打开 .base](standalone-app/base.png)

**能打开同一个 `.base` 文件吗：能。** 它是一个公开写明的 YAML 文件：`filters`、`formulas`、`properties`、`summaries`、`views` 五样，加上一种小公式语言，官方列出 68 个函数。资料本身在笔记的 properties 里，不在 `.base` 里，所以两边看同一份，不用转换。Obsidian 自己的程序没有公开，不能拿来用。

| | 现实吗 | 步 |
|---|---|---|
| 表格、列表、卡片；筛选、排序、分组、限制几行、合计 | 可以 | N5 |
| 公式 | 可以，要自己写一个小的计算器，不把公式当程序跑。没做到的函数，那一格写明，不猜 | N5 |
| 在格子里改值 | 可以，和改 properties 是同一个写法，只动那一行 | N6 |
| New：照这个 view 新建一篇笔记 | 可以 | N6 |
| Kanban（Bases 自己的那种，按一个 property 分列） | 可以，用 Forma 的卡片画 | N6 |
| 点着改 view：筛选、排序、栏，存回 `.base` | 可以，只改那几行，不认识的留着 | N7 |
| 笔记里嵌的 `![[Books.base]]` 和 ```` ```base ```` | 可以，用同一个画法 | N7 |
| 地图、别的插件加的 view | 不做，画成表格，写明原来是什么 | |

**怎么知道算得对**：Obsidian 能把一个 view 存成 CSV。用 Andrew 自己的几个 `.base`，把 Obsidian 的 CSV 和 app 算的逐格比，对上了才算做完。有两个公开的程序也在做这件事（`obaq` 1.4.1，BSD-2；`mdbasequery` 0.0.3，MIT），都是给命令行用的、还很新。不直接用，拿来对答案。

**和 Forma 的筛选有什么不同**：

| | 找的是 | 用什么找 |
|---|---|---|
| Tasks 的存下来的筛选（已经有） | **Node**：全部 Forma 文件里的 | tag、priority、status、时间 |
| Bases | **文件**：一篇笔记一行 | properties、tag、文件夹、链接、公式 |

两个互相不取代。单独变成 `.md` 的 Node 是一个文件，所以在 Bases 里会出现，别的 Node 不会。

**手机**：笔记一整页；`.base` 用列表，点一行打开那篇；改值可以，改 view 用电脑。

![手机](standalone-app/phone-note.png)

## 9. app 不做什么

- 不跑 Obsidian 的插件和主题，没有关系图，不打开 Canvas。这些留在 Obsidian。
- 不自己同步，不要账号，不送使用情况。
- 不改 `.forma` 格式。
- 现在不做 Mac、Linux、iPhone。外壳做得到，没有人用。

## 10. Andrew 选的（2026-12-26）

| | 问题 | 建议的 | 他选的 |
|---|---|---|---|
| 1 | 电脑的窗口：左边文件列表加上面分页，还是一个窗口只放一个 space（下面的图） | 列表加分页，和 Obsidian 一样 | **列表加分页**（12-26） |
| 2 | 点一个指到 `.md` 笔记的链接 | 在 Obsidian 里打开那篇 | 先选了跳过去，几秒后改：**在 app 里打开**，跳过去很麻烦 |
| 3 | （他自己加的） | | **tag、properties 之类也要；Bases 也看**（第 8 节） |
| 4 | （他自己加的） | | **一次选几个文件和移动，手机一定要有；显示哪些文件自己决定**（第 13 节） |

没选的：一个窗口只放一个 space。

![一个窗口一个 space](standalone-app/choice-windows.png)

“在 app 里打开”读成能看也能改：先做看（N1），再做改（N2）。Open in Obsidian 用 `obsidian://open?path=…`，Obsidian 的帮助里有；论坛有人说在 Windows 上从命令行用会失败，N1 要试，手机上没有写支不支持，B1 试。

## 11. 小步骤

每一步一个 PR。**全部等 go**，排在 PDF（R2 到 R5）、流程图（M3 到 M6）和一起编辑（ET1 到 ET9）之后。例外是 A0：它修的洞现在就在，建议早一点做，也要他的 go。

| 步 | 做什么 | 看得到吗 | 合并卡 | 模型和 effort |
|---|---|---|---|---|
| **A0**（做好了） | 保存编号检查，加电脑上的锁。先写会失败的测试（第 5 节的三种，加 `.md` 和日程文件） | 不 | **要**（动保存） | Opus 5.6 high |
| **A1**（写好了，第 14 节） | 试做 Windows 版：选文件夹、打开、改、存。在真的电脑上看：装不装得上、中文输入法、打开多快、和 Obsidian 同时开着改同一个文件。只用一个复制出来的测试文件夹 | 只有试用的安装包 | **要**（写文件） | Opus 5.6 high |
| | **停下来看：好用才往下做。** 不好用就换 Electron，或者留在插件 | | | |
| **A2** | 窗口：列表（全部文件、Display、选几个）、分页、Quick switch、大纲、快捷键、浅色和深色 | app | 不用 | Sonnet 5.6 high |
| **A3**（正在做，第 16 节） | 文件：新建、改名、移动和删除（一次几个）、撤销、回收站、拖进来、Show in folder、网址标题；改名和移动时链接跟着改，插件认得外面的改名，写 `.md` 时 Obsidian 正开着它的测试 | app，插件一点点 | **要**（会移动和删除文件） | Opus 5.6 high |
| **N1** | 笔记页，只看：`.md` 开成分页，画出引用、callout、分隔线、`#tag`、脚注；Open in Obsidian | app | 不用 | Sonnet 5.6 high |
| **N2** | 在笔记页里改字和 properties；和 Obsidian 同时开着同一篇的测试 | app | **要**（写 `.md`） | Opus 5.6 high |
| **A4** | Tasks、Daywheel、Quick capture、设置；共用的设置搬到 `planner/settings.json` | app，插件不变 | **要**（设置换地方存） | Opus 5.6 high |
| **A5** | PDF、流程图、Share…、一起编辑 | app | 不用 | Sonnet 5.6 high |
| **A6** | 安装程序、自动更新、双击 `.forma` 打开；放进 release | app 第一次正式出 | **要** | Opus 5.6 high |
| | **用两个星期，再决定先做下面哪一段。** | | | |
| **N3** | 笔记索引：properties、tag、链接、别名；先用几千篇笔记量速度；`#` 和 `[[` 的建议 | app，一点点 | 不用 | Opus 5.6 high |
| **N4** | Tags 列表、Linked from、全部笔记的搜索 | app | 不用 | Sonnet 5.6 high |
| **N5** | 打开 `.base`，只看：表格、列表、卡片、筛选、公式、合计；和 Obsidian 的 CSV 比 | app | 不用 | Opus 5.6 high |
| **N6** | 在格子里改值、New、Kanban | app | **要**（写 `.md`） | Sonnet 5.6 high |
| **N7** | 点着改 view，存回 `.base`；笔记里嵌的 base | app | **要**（写 `.base`） | Sonnet 5.6 high |
| **B1** | 试做 Android 版：允许、文件、返回、存好才去后台、一次搬 100 个文件；量打开速度，和 Obsidian 比 | 只有试用的 APK | **要**（写文件） | Opus 5.6 high |
| **B2** | 手机的列表（选几个、Move、Display）、笔记页、Tasks、Daywheel、Capture（做好了 Bases 的话也有） | app | **要**（会移动文件） | Sonnet 5.6 high |
| **B3** | 签名的 APK、更新、从别的 app 分享进来 | app 第一次正式出 | **要** | Opus 5.6 high |

- 次序：A0、A1、A2、A3、N1、N2、A4、A5、A6。N3 到 N7 和 B1 到 B3 谁先都行，互相不挡。
- A6 之前，请另一个线程只读检查一次 A0、A1、A3、N2（Opus 5.6 high）：只看会不会丢文件。
- 笔记页、索引和 Bases 写成不靠外壳的部分，和地图一样。插件先不出现它们，Obsidian 里本来就有。
- 以后可以加：电脑上按一个全系统的快捷键就跳出 Quick capture，Obsidian 没开也行。这是插件做不到的，A4 之后很小的一步。

## 12. 还没确定的

- 没有写过一行 Tauri，也没有在 Windows 上跑过。第 3 节的选择是读文档得来的，A1 才证明。
- “所有文件”的允许配 Tauri：Android 的文档说这样可以直接用路径，Tauri 的插件说明里只写了另一种选文件夹的方法。要自己写一小段 Kotlin，B1 试。
- Andrew 的电脑有没有开 Smart App Control，不知道。
- BRAT 会不会介意 release 里多出安装程序：它只要三个文件，照理不会，A6 先用一个测试版本试。
- Forma 的手机画面在 app 里会不会比在 Obsidian 里快，没有数字。
- Bases 的公式语言有多少小地方和文档不同，要拿真的 `.base` 对了才知道。Andrew 用了哪些函数、有几篇笔记，不知道。
- Obsidian 开着一篇笔记时，外面的程序改了它，Obsidian 会怎么做，没有试过。
- Syncthing 在搬文件和改文件撞上时到底留下什么，只读了说明，A3 用真的 Syncthing 试。Explorer Multi-Select 没有装过；它的源码页当天打不开，只看了插件页和论坛。
- Android 上用外面的 app 打开一个文件：Tauri 的 opener 插件写着支持 Android，没有写本机文件行不行，B1 试。
- 大小和内存的数字是一篇文章在 macOS 上量的，Windows 上会不同。

## 13. 文件列表：一次选几个、搬走、显示什么

Andrew 12-26：“一定要可以 multi select 和移动 file，Obsidian 手机不可以，超麻烦”；“还有就是什么 file 可以显示，Obsidian 总是隐藏一些”。两样都是**必须有**，手机和电脑都要。

### 手机

![手机：选几个、搬走、选显示什么](standalone-app/files-phone.png)

- **开始选**：长按一行（300 ms），或 ⋮ 里的 Select。那一行打上勾，每行左边出现勾选框。之后点一行就是选或不选；手指沿着勾选框往下划，一次选一串。Select all 选这个文件夹里看得到的全部。
- **可以跨文件夹选**：选的时候点文件夹的名字是进去，点它的勾选框是选整个文件夹。上面一直写着选了几个。文件夹里有藏起来的文件，搬或删之前先说（includes 268 hidden pictures）。
- **下面三个按钮**：Move、Delete、More（Copy to…、Share、Copy links；只选一个时还有 Rename）。
- **Move**：打开文件夹列表，最上面是最近搬去过的，可以打字找，可以当场建新文件夹。点一个，按下面的大按钮。选一次、按三下就搬完。
- 手机的返回和 ✕ 都是不选了。不做拖动：手机上长按拖很容易放错地方。
- 和 space 右边的页面列表不同：那里长按是拿起来排次序，这里长按是选，因为这个列表不能自己排次序。

### 电脑

![电脑：选几个拖走、撤销、选显示什么](standalone-app/files-desktop.png)

- Ctrl+点加一个，Shift+点选一串，Shift+↑↓，Ctrl+A 选这个文件夹。单点照旧是打开，中键在新分页打开。
- 搬：拖到文件夹；或 Ctrl+X、Ctrl+V；或右键 Move to…（和手机同一个列表）。

### 搬的规则

1. **先算再搬。** 有名字撞到的、读不了的、正在同步的，先说出来。撞名字的默认两个都留，新来的加 “ 1”（和页面列表的 Move or Copy 一样），绝不盖掉。
2. **选了文件夹又选了里面的文件**，只算一次。文件夹不能搬进自己里面。
3. **子页跟着上级页一起搬**，层次不变；一页和它的子页要么全搬、要么全不搬（页面列表已经这样）。图片和附件**不**跟着走，除非也选了它们。
4. **冲突副本跟着它的图走**，名字改了也一起改，不然它留在旧地方，再也不会被合并。
5. 开着的文件先存好再搬，分页跟过去，不用重开。
6. **搬到一半断掉**：开始前把整张清单记在这台设备上，下次打开接着做完。有一组搬不动，其他的照搬，最后说哪几个没搬。
7. **一次把链接算好才写**，搬 20 个文件不会把同一篇笔记写 20 次。
8. **Forma 自己的文件夹**（`planner/`、`Forma search copies/`）和系统文件一样不能一起选去搬或删：程序按固定的名字找它们，搬走了 Daywheel 就像空的。选了一个里面有它们或有 `.stfolder`、`.obsidian` 的文件夹，也不搬，说出原因。
9. **Copy to…** 用页面列表现在的复制程序：复制出来的 `.forma` 有新的编号，不然 ↘ 入口会分不清是哪一份。

### 链接和 ↘ 入口会不会断

**规则：搬完以后，每个链接仍然指到原来那个文件。只改那些不改就会指错的。**

| 什么指着被搬的文件 | 会怎样 |
|---|---|
| `[[名字]]`，全库只有一个这个名字 | 不用改，Obsidian 和 Forma 都按名字找得到 |
| `[[文件夹/名字]]`、`../名字`，或者有几个同名的 | 改成新的写法，照 Obsidian 的 New link format 设置。`.md` 和 `.forma` 里的都改 |
| ↘ 入口（Node 指到另一个 `.forma`） | 不用改。Forma 按编号找，搬了、改名了都找得到 |
| 指到某个 Node 的链接（`[[文件夹/图.forma#^编号]]`），在 `.md` 和 `.forma` 里 | 要改文件夹那一段：Obsidian 只看路径，不认编号。`.forma` 里的 Forma 也按编号找得到，但是照样改，写着的名字才是对的（A3b） |
| space 里显示的 `.md`（note、看板） | 改 `.forma` 里记的路径 |
| space 和 Node 里的图片、PDF | 写着文件夹的才改。**这点比现在好**：Obsidian 只改 `.md` 里的链接，看不到 `.forma` 里面的（读程序的结论，没有在真的 Obsidian 上试） |
| 被搬的文件自己里面的 `./`、`../` | 从新的地方重新写 |
| Master map、最近打开、看到哪里、分享的链接 | app 里跟着走。**插件要另外教**：Obsidian 看到的是“删了一个，多了一个”，插件现在只跟 Obsidian 自己的改名。A3 让插件用编号认出是同一张图，master map 和分享的记录都跟过去 |
| Obsidian 的书签、Canvas，Base 里写着的文件夹名 | 不改，搬之前说有几个 |

Obsidian 的 Automatically update internal links 关着的话，app 也先问，不自己改。超过 20 个文件要改，先说数目再做。只读副本（`Forma search copies/`）不改，插件会重写。

**改 `.md` 里的链接时，Obsidian 可能正开着那篇。** 第 5 节说过 app 的锁管不到 Obsidian 的编辑器。所以“写完再看几次，被盖掉就按行合并”这个做法和它的测试从 N2 提前到 A3。A3 试不过，就不改正在 Obsidian 里打开的那几篇，说出是哪几篇。

### 撤销

- 搬完下面出现 **Moved 3 files · Undo**。电脑上点着列表按 Ctrl+Z 也行。文件搬回去；链接是读现在的内容、只把那几个链接改回来，不是放回旧的整篇，所以之后打的字都在。那个链接已经不在了就跳过。
- 只撤最近那一次，而且只在这台设备上、app 没关以前。某个文件之后又被搬走、改名、或者原来的地方有了别的文件，那一个就不动，说出来。
- 它和 space 里的 Ctrl+Z 是两件事：在 space 里按不会动到文件。
- 删除：一次选几个只问一次，写明几个。**只删选了的**：上级页删掉，它的子页留着、升一层（页面列表的规则）；Undo 会把它们放回原来的层次。照 Obsidian 的设置进 `.trash` 或系统的回收站。进 `.trash` 的可以 Undo；进系统回收站的，电脑上去那里找回。手机没有系统回收站，一律进 `.trash`。设置是 Permanently delete 的，app 也改进 `.trash`，不直接抹掉：一次选几个，选错的代价太大。

### Syncthing

- 搬一个文件，别的设备看到的是“旧的没了，新的来了”。Syncthing 的说明写它认得出只是改了名字，不会重传内容；论坛有人在搬很大的文件夹时遇到重传。
- **会出事的是两台设备同时动。** 手机把 A 搬走，电脑那时没连线、又在旧地方改了 A。连上以后可能旧地方又出现一个 A，或者一个冲突副本，两边各有一半改动。app 记得自己最近 30 天搬了什么。旧地方又出现同一张图（同一个编号），先等 Syncthing 收完，再看：新地方那份**还在**，而且旧地方那份不是接着搬过的那份存的，才合并到新地方，旧的进回收站。不然就是有人把它搬回去了，照它的。分不清就两个都留、说出来，绝不自己删。`.md` 没有编号，只有内容一样才自动收掉，不一样就两个都留、告诉他。**先写会失败的测试**，包括“另一台设备搬回去，而新增比删除先到”。（做的时候有几处收得更保守，见第 16 节 A3e。）
- 搬文件夹等于一次搬很多个。正在从别的设备收文件时先等一等。

### 显示什么

**规则：全部显示。要藏什么由他选，而且藏了一定看得到“藏了几个”。**

- 默认每一种文件都在列表里，app 打不开的也在（`docx`、`xlsx`、`zip`……），空文件夹也在。右边小字写是什么类型。
- **Display** 里一种一行，写有几个，关掉就不显示。类型是照库里真的有的列出来的。Show all 一按全回来。每台设备自己记：手机上可以藏图片，电脑上照样显示。
- 藏了东西的文件夹，最下面写 **268 pictures hidden · Show**。不会不声不响少掉。
- **System files** 默认关：名字以点开头的（`.obsidian`、`.trash`、`.stfolder`、`.stversions`、`.stignore`）、Syncthing 传到一半的临时文件、`desktop.ini`、`Thumbs.db`。打开后灰色显示，可以看，不能一起选去搬或删：动了 `.stfolder`，Syncthing 会停；动了 `.obsidian`，设置会没了。
- **冲突副本不算系统文件**，一直显示，标 conflict copy，因为那里可能有他的改动。
- 点一个文件：`.forma`、`.md`、`.base`、图片、声音、视频、PDF 在 app 里打开（各自做好之前先用外面的）；`.canvas` 用 Obsidian 打开；其他的用电脑或手机里管那种文件的 app 打开。没有 app 能开，就给 Share（手机）或 Show in folder（电脑），不会按了没反应。
- 找文件（Quick switch）也找得到全部类型，藏起来的也找得到。

**Obsidian 为什么总是少一些**：它默认只列自己认识的类型（`md`、`base`、`canvas`、图片、声音、视频、`pdf`，加上插件登记的，例如 `forma`）；点开头的，就算打开了 Show all file types 也看不到。

### 放在哪一步

| 步 | 加什么 |
|---|---|
| **A2** | 全部显示、Display、藏了几个；电脑上选几个的手势；点了用外面的 app 打开。只看，不动文件 |
| **A3** | 移动、复制、删除几个、撤销、插件认得搬走的 master map、链接跟着改、断掉后接着做、和 Syncthing 撞上的测试。电脑先能用 |
| **B1** | 试 Android 上一次搬 100 个文件，和用外面的 app 打开 |
| **B2** | 手机的选、Move、Display。因为会搬文件，**B2 也要合并卡** |

搬的计算（谁去哪里、哪些链接要改、怎么撤）写成不靠外壳的一份，电脑和手机共用。手机版是最后一段，所以手机上要等最久。

### 在 Obsidian 里能不能先有

**可以，而且不用我们做**（他还没有要求，这里先记着）：

- **选几个和搬**：社区插件 [Explorer Multi-Select](https://community.obsidian.md/plugins/explorer-multi-select)（免费、MIT、2026-10 出的，1.4.0），手机上长按就能选，下面有 Move、Delete。搬是 Obsidian 自己搬，所以链接照旧会跟。要 Obsidian 1.15.1 以上。它只在 Obsidian 自己的 Files 列表里有用，不在 Notebook Navigator 里。**只读了说明，没有试过。**
- **显示全部类型**：Obsidian 的 Settings → Files and links → Show all file types。Notebook Navigator 另外有自己的显示和隐藏设置。
- **要 Forma 自己做的话**：在 space 的页面列表（手机的 📑）加 Select 和 Move，搬的程序已经有一半（现在一次搬一页和它的子页）。大约一个 PR，Sonnet 5.6 high，要合并卡（会搬文件）。但那里只有 Forma 文件，`.md` 和图片搬不了；要管全部文件就等于自己做一个文件列表，12-16 决定过在 Obsidian 里先不做。所以建议先试上面那个插件，不够用再说。

## 14. A1：Windows 试用版（2026-12-26）

Andrew 把它提到一起编辑前面做。它是网页版的画面，装进一个 Windows 窗口：选文件夹、打开、改、存、新建。**没有**：分页、移动和改名、笔记页、Tasks、Daywheel、设置、自动更新。这些是 A2 以后的。

**代码**（`obsidian-plugin/app/`，怎么编译写在那里的 README）：

| 哪里 | 做什么 |
|---|---|
| `web/shell.ts`、`web/places.ts` | 网页版的画面，现在“文件从哪里来、怎么选文件夹”可以换。没有第二份地图程序，边界测试守着 |
| `app/files.ts`、`app/places.ts`、`app/main.ts` | app 的那一份：都去问 Rust 层 |
| `app/files/` | Rust：一个文件夹里的读、写、回收站，和 file-sync.md 第 12 节的锁。不靠窗口，可以单独测试 |
| `app/shell/` | Rust：窗口、选文件夹、变化通知、关闭 |
| `.github/workflows/app.yml` | 在真的 Windows 上测试、打包、安装、打开、改、卸载。安装程序放在那次运行里，不进 release；在 `main` 上最后打包的一份由 `pages.yml` 放到 https://wander-yd.github.io/forma-new/windows/Forma-Trial-Setup.exe ，不用登录 GitHub 就能下载 |

**先想到的问题，和怎么处理：**

| 事 | 会怎样 | 做法 |
|---|---|---|
| 写到一半断电，或同时有人在读 | 半个文件 | 写进旁边的新文件（`.forma-….tmp`，点开头，Obsidian 不看），确定到了磁盘，再一次换上去。别的程序正拿着文件就等，最多约一秒，不行就报错，画面之后再存 |
| 换文件夹时，上一个文件夹还有没存完的 | 存进新的文件夹 | 先存完才换；每个要求都写明是哪个文件夹的 |
| 画面里混进坏东西 | 碰到别的文件 | 画面只能用十三条命令，路径必须在选的文件夹里，链接带出去也不行；不能写进 `.obsidian`、`.git` 这类点开头的文件夹（放进去的文件可能被 Obsidian 当程序跑）；画面自己连不上网。A3d 起有一个口子：`web_page` 替它问一个公开网址的标题（一分钟最多 30 次、网址最长 2,000 个字母，见第 16 节），真混进坏东西时，这里最多漏出去一点点 |
| 打字到一半关窗 | 丢掉最后几个字 | 关窗先等存完，最多十秒 |
| 画面到 Rust 的快路断过一次，Tauri 从此改走慢路，字节变成一串数字（在真的 Windows 上测出来的） | 之后每次都存不进去 | Rust 两种都收；测试故意把快路关掉再存一次 |
| F5、Ctrl+F、Ctrl+P 是浏览器的键，右键菜单里也有“刷新” | 打字到一半整页重来 | 关掉浏览器的键；浏览器的右键菜单只在文字上出现（`app/menu.ts`） |
| 开了两次 | 两个窗口共用这台设备上的草稿 | 只有一个窗口，第二次只把它叫到前面 |
| 真的笔记被选中 | 试用版改了真的笔记 | 有 `.stfolder` 的（Syncthing 在同步，或它的上级在同步）不给开；有 `.obsidian` 的先问是不是复制出来的 |
| 正式版叫 Forma 的话，安装的位置正好是锁的文件夹的上一层（`%LOCALAPPDATA%\Forma`） | 卸载时可能动到锁 | 试用版叫 Forma Trial，不会撞。**A6 要先处理这一点** |

**在真的 Windows 上量到的**（GitHub 的机器，2026-12-26；Andrew 的电脑还没有量）：安装程序约 5 MB，装好约 10 MB；从启动到看见 space 约 1 秒；别处的改动约 0.3 秒后出现。插件的存档程序和 app 同时存同一个文件，26 个改动对 12 个，一个都没丢，也没有多出副本。

**还不行的、没试过的：**

- 放在 space 里的 `.md`：同一篇在 Obsidian 的分页里开着、又在 app 里改，app 的字可能被盖掉（file-sync.md 第 12 节“还剩的洞”，A3 和 N2 才修）。试的时候不要这样开。
- 真的 Obsidian 和真的 Syncthing 旁边还没有试。GitHub 的 Windows 上，另一边用的是插件的存档程序，不是整个 Obsidian。有 `.stfolder` 的文件夹试用版不开，所以“临时文件会不会被 Syncthing 送出去”这次看不到。
- 合并过的冲突副本进文件夹里的 `.trash`，还没有照 Obsidian 的设置分系统回收站（A3）。

**在 Andrew 的电脑上用装好的试用版走了一遍**（2026-12-26，复制出来的文件夹，真的键盘、鼠标和微软拼音）：

- 可以：用拼音在标题和笔记里打中文，候选窗在字的旁边；拼到一半按 ✕ 关窗，再开时字都在；新建、拖、撤销、复制粘贴、流程图、Display。
- 修了：窗口比屏幕大，下面和右边看不到；刚打开或新建一个 space，要先点一下地图键盘才有用；右键菜单有几行没有图标；搜索框左右会滚；双击 PDF 说“打不开”，现在全屏看；上面表里的右键“刷新”。
- 留给 A2：左边的文件列表和右边的页面列表列着同样的东西。留给 A3：改标题不会改文件名（网页版关掉了改名），新建的都叫 Untitled；“Open in Obsidian”在 app 里打不开 Obsidian。

## 15. A2：试用版的窗口（2026-12-26）

左边是文件列表，上面是分页，右边可以开大纲。浅色和深色跟着系统。**只看和打开：改名、搬、删是 A3。**

| 做了什么 | 怎么用 |
|---|---|
| 全部文件的列表：文件夹在前，类型写在右边，冲突副本标 conflict copy | 单击打开；中键开新分页；Ctrl / Shift 点、Shift+↑↓、Ctrl+A 选几个 |
| Display：按类型藏，每种有几个；System files；Show all | 藏了东西的文件夹下面写着藏了几个，按 Show 就看到 |
| `.forma` 在分页里开；其他文件交给电脑上的程序 | 只交给文档类（`app/files/src/folder.rs` 的名单；会带宏的旧格式 doc、xls、ppt 不在内）；名单外的只在文件夹里指出来 |
| 分页（和 Obsidian 一样），每个文件夹记住开着哪些 | Ctrl+T、Ctrl+W、Ctrl+Tab、Ctrl+1 到 9（打字时 Ctrl+数字归正在打字的地方：笔记里 Ctrl+1 是待办框） |
| Quick switch：全部文件，加 `.forma` 里的 Node | Ctrl+O |
| 命令单：和插件同一份（`src/commands.ts`），去掉这里还做不了的 | Ctrl+P；Ctrl+N 新建 space |
| 大纲面板（插件的同一个） | 右上角的按钮 |

**代码**：`web/desk/`（`desk.ts` 窗口、`filelist.ts`、`tabbar.ts`；只算不画的 `tree.ts`、`tabs.ts`、`keys.ts`）。每个分页一个地图画面，和 Obsidian 的分页一样。网页版和插件的画面不变。

**先想到的问题，和怎么处理：**

| 事 | 做法 |
|---|---|
| 用电脑的程序打开文件，可能把文件夹里的程序或脚本跑起来 | Rust 层有一份可以打开的类型名单，只有文档、图片、声音、视频、压缩包 |
| 开着的分页的文件被删掉、改名（别的程序、Syncthing） | 分页说文件不在了，不再画旧的图，也不再存（存了会变出旧名字的文件）；文件回来就重新打开 |
| 每次存盘都重读整个文件夹 | 只有多了或少了文件才重读 |
| 文件很多 | 最多列 50,000 个，超过会说 |
| 关窗时别的分页里还有没存的字 | 每个分页都先收进文件，再等存完 |

**还没做的：** 拖分页换次序、分页里的后退、把分页拖出成新窗口。space 右边的页面列表还在（它自己的按钮可以关掉，会记住）。

## 16. A3：管理文件（2026-12-27）

一个 PR 做不完又看得清楚，所以分成五个。会搬或删文件、会动保存的，每个都有自己的合并卡。

| | 做什么 | 看得到吗 |
|---|---|---|
| **A3a** | 插件认得外面的改名和移动 | 插件 |
| **A3b** | app 里改名、移动（一次几个）、新文件夹；链接跟着改、撤销、断掉后接着做；写 `.md` 时 Obsidian 正开着它的测试 | app |
| **A3c** | app 里删除（一次几个）、回收站、撤销；Copy to… | app |
| **A3d** | 从电脑拖文件进来、Copy file、网址标题、找回删掉的附件 | app |
| **A3e** | 和 Syncthing 撞上：另一台设备同时动了被搬走的文件（第 13 节） | app |

### A3a：插件认得外面的改名和移动

**问题。** 别的程序（app、文件管理器、Syncthing）把 `.forma` 改名或搬走，Obsidian 只告诉插件“少了一个，多了一个”，次序不一定。插件以前当成删除：分页关掉，正在打的字没有存，master map 变成 missing，记住的 Display 和最近打开也忘了。

**做法。** `src/store/outsidemoves.ts`：一个图不见了，先不当成删除，等 60 秒。这段时间里多出来的文件，中心 Node 的编号一样，就是它。

| 事 | 做法 |
|---|---|
| 正开着、刚打了字 | 字先留着，找到新地方就存到那里。旧名字的文件绝不会再写出来 |
| 分页 | 在新地方重新打开，名字、看着的分支都照旧（`src/obsidian/movedtabs.ts`）。那个分页已经拿去看别的，就不动 |
| master map | 除了路径，也记它中心 Node 的编号（`data.json` 的 `captureMapId`）。Obsidian 没开的时候被搬走，下次打开也找得到，并说一声（`src/mastermap.ts`） |
| 在文件管理器里给一页改名 | 标题跟着文件名，和在 Obsidian 里改名一样。app 改的名字，标题它自己写好了，插件不再写 |
| 有几份编号一样的（复制出来的） | 文件名也一样的那份才跟；分不出来就不跟 |
| 冲突副本、原地换掉（Syncthing 更新文件） | 不是移动 |
| 等了 60 秒都没有 | 真的删了。那时才忘掉记住的东西；有没存的字就说出来 |

**没有在真的 Obsidian 上试过**：关分页的次序是照它的做法写的，测试用的是假的 vault 和假的分页。

### A3b：在 app 里改名和移动

规则在第 13 节。做成五块，前三块只计算，也没有碰窗口，手机版（B2）用同一份：

| 在哪里 | 做什么 |
|---|---|
| `src/moves/plan.ts` | 谁去哪里：撞名字加 “ 1”，子页和冲突副本一起走，哪些不能动和为什么 |
| `src/moves/links.ts` | 哪些链接要改、改成什么（Obsidian 找链接的规则，和它的 New link format） |
| `src/moves/mover.ts`、`words.ts` | 照次序做：记下清单，一组一组搬，最后改链接；断掉后接着做；撤销；说了什么 |
| `web/desk/filework.ts`、`filelist.ts` | 列表里的手势、问的话、Move to… |
| `app/files/src/folder.rs` | 磁盘上一步改名，绝不盖掉别的文件（Windows 自己保证） |

**怎么用。** F2 或右键 Rename：在那一行里直接打，后缀不动。搬：拖到文件夹（停在关着的文件夹上会打开；放在空白处是最上层），或 Ctrl+X、Ctrl+V，或右键 Move to…（最近搬去过的在前面，可以打字找，打一个没有的名字就当场建）。New… 和文件夹的右键有 New folder。搬完下面有 Undo，点着列表按 Ctrl+Z 也行。

**不会丢东西的几条**

- 开着的图和笔记先存好，再在同一个“轮流写”（file-sync.md 第 12 节）里改名，所以没有一次保存能掉在旧名字上。分页、最近打开、看到哪里、PDF 看到第几页都跟过去。
- 搬到一半断电：清单在这台设备上，下次打开先接着做，再开分页。测试在每一步都断过一次。
- 链接写进 `.md` 之后 2.5 秒和 6 秒各再看一次：Obsidian 正开着那篇、把旧的又写回去，就在它写的那份上再改一次链接，它的字都在。**这是照它的做法模拟的，没有在真的 Obsidian 旁边试过。**
- 开着的图里链接跟着改，不算一步 Ctrl+Z；撤到以前的一步，链接还是新的。
- 改标题会改文件名了（A1 关掉的），别处的链接跟着。Forma 自己改的名字不能在列表里撤：改回标题就好。
- 开着的图被别的程序搬走，app 也跟过去，做法和 A3a 一样。认不出就说文件不在了，不写回旧名字。

**先问的三种**：超过 20 个文件要改链接；Obsidian 的 Automatically update internal links 关着；书签、Canvas、Base 里写着这些文件的位置（不改，说出是哪几个）。改标题不问，那个设置关着就不改链接，说一声有几个文件还写着旧名字。

**没有做**：Obsidian 里登记的分享记录和 master map 在 app 里还没有（A4、A5）；画面里没有手机的选法（B2）。

### A3c：删除、撤销、Copy to…

| 在哪里 | 做什么 |
|---|---|
| `src/moves/bin.ts` | 哪些会删、里面有几个文件、几个是列表里藏着的；子页升一层；放回去 |
| `src/moves/copier.ts`（`plan.ts` 的 `planCopy`） | 复制到哪里、叫什么名字，复制出来的那份链接要写成什么 |
| `web/desk/filework.ts` | 问的话、Undo、Copy to… 的选文件夹 |
| `app/files/src/bin.rs`、`folder.rs` | Windows 的回收站；`.trash`；放回去；复制。都不会盖掉别的文件 |

**怎么用。** 选几个，按 Delete 或右键 Delete。只问一次：几个文件、几个文件夹，文件夹里有几个、其中几个在列表里是藏着的，几个子页会留下。只选一个文件、Obsidian 的 Confirm file deletion 又关着，就不问；文件夹一定问。Copy to… 和 Move to… 是同一个选文件夹的框，也可以复制到自己那个文件夹（名字加 “ 1”）。

**去哪里**，照 Obsidian 的 Deleted files 设置：

| 设置 | app 里 | Undo |
|---|---|---|
| System trash（没有设置时也是） | 电脑的回收站。那里不收的（网络盘、太大、关掉了回收站）进 `.trash`，会说一声 | 进了回收站的不能，在电脑的回收站里还原；进 `.trash` 的可以 |
| Obsidian trash | `.trash` | 可以 |
| Permanently delete | 也是 `.trash`：app 不直接抹掉文件 | 可以 |

**不会丢东西的几条**

- 正在打的字先存好才删，所以放回来的那份有刚打的字。删了以后分页关掉，慢一步的保存不会把旧文件再写出来。
- 问过了还要一个一个来：别的程序占着的留在原地，说出是哪几个，别的照删。
- Undo 不盖掉后来出现的同名文件：那一个留在 `.trash`，说出来。
- 复制之后的 Undo 把复制出来的放进 `.trash`（可能已经在里面写了字），原来的不动。
- 复制出来的图有新的编号。它里面的链接照旧指到原来指的地方；那个文件也一起复制了，就指到复制的那一份。

**没有做**：复制到一半断电不会接着做，已经复制好的留着。Undo 只管最后一次。

### A3d：从电脑拖进来、Copy file、网址标题、找回附件

| 在哪里 | 做什么 |
|---|---|
| `web/desk/dropped.ts` | 浏览器交出来的文件和文件夹，读成一张表（最多 5,000 个、500 MB） |
| `src/moves/bringer.ts`（`plan.ts` 的 `planBring`） | 放到哪里、叫什么名字；写进去 |
| `web/desk/filelist.ts` | 拖到哪个文件夹上，停一下会打开；和列表里自己拖的是同一套 |
| `web/fileout.ts` | 图上文件卡片的 Copy file、Show in folder、Open in default app |
| `web/desk/putback.ts` | 插件的“找回删掉的附件”（`src/attach/putback.ts`）在 app 里的另一半 |
| `app/files/src/web.rs`、`clip.rs` | 问网页的标题；把文件放到 Windows 的剪贴板 |

**怎么用。** 从资源管理器把文件或文件夹拖到列表的文件夹上，就复制一份进来；拖到空白的地方是最上面那一层。列表右键 Copy file（几个一起也行），到别的程序里 Ctrl+V。在图上贴一个网址，会变成那一页的标题，和插件一样。图用到的图片不见了、又在 `.trash` 里，会问要不要放回来（Put back）。

**不会丢东西的几条**

- 拖进来的一定是复制，原来的不动；同名的加 “ 1”，不盖掉、也不把两个文件夹混在一起。Undo 只把进来的那份放进 `.trash`。
- 拖进来的图，如果这个文件夹里已经有同一个编号的（同一张图的另一份），给它新的编号。
- 点开头的文件、Syncthing 正在写的和冲突的那种文件不带进来。
- 读不到的那几个留下，说出名字，别的照样进来。最上面不收叫 `planner` 的文件夹：Forma 会把它当成自己的。
- 拖到没有地方收的位置，什么都不会发生（不会把 app 换成那个文件）。

**问网页标题的规矩。** 网页自己不能上网（app 的规则不变），由 Rust 那一边去问：只有 http 和 https；只问公开的地址，家里的路由器、这台电脑自己的都不问，转址之后每一步再查一次；最多 10 秒、1 MB；不带 cookie，也不说是谁。只有贴网址的时候才问，问的就是那个网站。一分钟最多 30 次、网址最长 2,000 个字母：真有坏东西混进画面，也不能用它把笔记一段段送出去。

**没有做**：拖出去到别的程序（用 Copy file）；Ctrl+C 复制文件；电脑设了代理的，网址标题问不到，网址照样留着。

### A3e：和 Syncthing 撞上

| 在哪里 | 做什么 |
|---|---|
| `src/moves/cameback.ts` | 记得搬过什么；旧地方又有文件时，等、比较、决定 |
| `src/store/incoming.ts`、`registry.ts` 的 `takeMoved` | 把旧地方那张图合并进新地方那张（和冲突副本同一套合并） |
| `web/desk/filework.ts`、`desk.ts` | 每次读完文件夹就交给它看；说话 |

**会发生什么。** 电脑把 `Plans/Week.forma` 搬到 `Done`。手机那时没连线，还在 `Plans` 里改它。连上以后 Syncthing 把 `Plans/Week.forma` 送回来：没有这一步，就有两张图，各有一半改动。

**做法。** 这台电脑记得自己最近 30 天搬了什么（最多 1,000 次，只在这台设备上，重开还在）。搬走的地方又有同名的文件：

1. 等两分钟都没有新的东西来，也没有正在传的临时文件。Syncthing 送“新的来了”约 10 秒，送“旧的没了”最多要再等一分钟（它的源码 `aggregator.go`），所以搬回来的那种要等得到。
2. 再看两份：

| 两份是 | 做什么 |
|---|---|
| 同一张图，旧地方那份有新地方没有的改动 | 合并到新地方，旧的进回收站，说一声。它在旧地方写的链接和图片照新地方改好。两边改了同一处：后改的留在图里，另一份整张放在旁边的冲突副本里 |
| 新地方那份已经不在 | 是别的设备搬回去了，照它的，什么都不做 |
| 旧地方那份是接着“搬走以后存的”继续改的 | 也是搬回去的，只是删除还没到。两份都留，说一声 |
| 一模一样，或旧地方那份只是较旧的版本 | 两份都留，说一声（自己放回去的备份看起来就是这样） |
| `.md` 和别的文件 | 没有编号可以比，两份都留，说一声。只是同名、内容不相干的新笔记不说 |
| 另一张图，只是名字一样 | 不管 |

说过一次就不再说，从那以后它是自己的一个文件。那个文件后来不在了，就忘掉这件事，下一次再来的照样看。旧地方那份正开着、或新地方那张图正在打字，就先不动，之后再合并。同一个位置先后搬走过两张图，照编号认是哪一张。很大的文件（50 MB 以上）不读来比，只说两边都有。在 app 里用 Undo、复制、拖进来、找回放到那里的，都不算“又回来了”。

**试过的。** `cameback.fuzz.test.ts` 用照 Syncthing 说明写的假同步，两台设备乱序地写、搬、断线、连线：写下的每一个字最后都还在（开发时跑了 9,000 轮，每次测试跑 300 轮）；没有人另外搬过它的话，最后只剩一张图。**没有试过真的 Syncthing**：试用版不开有 `.stfolder` 的文件夹。

**还有的漏洞。** app 没开的时候，有人把旧版本复制回旧地方、又改了它，看起来和“手机没听说搬走”一模一样，会被合并；复制的那份在回收站里。搬动的记录只在动手搬的那台电脑上，插件和手机没有。

## 来源

读过（2026-12-26）：[Tauri 版本](https://v2.tauri.app/release/tauri/) · [Tauri 更新](https://v2.tauri.app/plugin/updater/) · [Tauri 的 Android 返回](https://github.com/tauri-apps/tauri/pull/16548) · [tauri-plugin-android-fs](https://docs.rs/crate/tauri-plugin-android-fs/28.0.0/source/README.md) · [Electron 更新](https://www.electronjs.org/docs/latest/tutorial/updates) · [Tauri 和 Electron 的大小（Better Stack）](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun.md) · [网页 app 打开文件](https://developer.chrome.com/docs/capabilities/web-apis/file-handling) · [Windows 签名的几种方法](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options) · [Smart App Control](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003) · [Android 开发者验证](https://developer.android.com/developer-verification/guides/faq) · [Android 博客 2026-06](https://android-developers.googleblog.com/2026/06/android-developer-verification.html) · [r/tauri 的帖子](https://reddit.zackpollard.pro/r/tauri/comments/1maezph/tauri_is_unsuitable_for_mobile) · [Android 所有文件](https://developer.android.com/training/data-storage/manage-all-files) · [Obsidian Android](https://obsidian.md/help/android) · [Obsidian URI](https://obsidian.md/help/uri) · [Properties](https://obsidian.md/help/properties) · [Bases](https://obsidian.md/help/bases) · [Bases 的写法](https://obsidian.md/help/bases/syntax) · [函数](https://obsidian.md/help/bases/functions) · [Views](https://obsidian.md/help/bases/views) · [obaq](https://awesome.ecosyste.ms/projects/github.com%2Fknu%2Fobaq) · [mdbasequery](https://raw.githubusercontent.com/intellectronica/mdbasequery/main/README.md) · [论坛：Windows 命令行打开失败](https://forum.obsidian.md/t/starting-obsidian-from-command-line-with-uri-open-path-is-not-working-under-windows/107025) · [论坛：手机上选几个文件](https://forum.obsidian.md/t/file-explorer-selecting-multiple-notes-in-the-mobile-app-tap-and-hold/86756) · [Explorer Multi-Select](https://community.obsidian.md/plugins/explorer-multi-select) · [Obsidian 认识的类型](https://obsidian.md/help/file-formats) · [Obsidian 的设置](https://obsidian.md/help/settings) · [论坛：点开头的看不到](https://forum.obsidian.md/t/hidden-folders-dotfiles-not-showing-in-file-explorer-despite-detect-all-file-types-being-enabled/106685) · [Syncthing 的问答](https://manpages.ubuntu.com/manpages/noble/man7/syncthing-faq.7.html) · [Syncthing 的冲突](https://docs.syncthing.net/users/syncing) · [Syncthing 等多久才送（源码）](https://github.com/syncthing/syncthing/blob/main/lib/watchaggregator/aggregator.go) · [为什么删除送得慢](https://forum.syncthing.net/t/discussing-fs-watcher-delays-4953/11593) · [Tauri opener](https://docs.rs/crate/tauri-plugin-opener/2.5.4/source/README.md) · [Playwright 和 WebView2](https://playwright.dev/docs/webview2)

推断的，不是读到的：Rust 层几百行；锁放在 `%LOCALAPPDATA%`；更新用一个单独的小文件；release 里多放文件不影响 BRAT。
