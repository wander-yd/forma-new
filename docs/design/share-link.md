# 分享一个 Forma space 给朋友

**状态（2026-12-25）：用法已定；S1（干净的副本）和 S2（只能看的 space）写好了，见 9.1 和 9.2。S3 到 S6 还没写，也还没有任何东西送出去。** 两个选择 Andrew 都答了（第 8 节）。第 1 段（分享链接）写到能动手，第 2 段（一起编辑）只写到“第 1 段不用重做”。S1 到 S6 的 go 已经给了（2026-12-24），按顺序做，一步一个线程（第 9 节）。

> 仓库里的这份是正本。相关：[architecture.md](../architecture.md) 第 7 节、[web-shell.md](web-shell.md)（网页版）、[file-sync.md](file-sync.md)（合并）、[embedded-markdown.md](embedded-markdown.md)、[map-levels.md](map-levels.md)（门）。读的代码：`main` f6c8c9d（0.5.45）。图是真的 Forma 画面加上画上去的窗口，生成的程序在 `share-link/source/`；行程是编的，窗口里的数字是示意。

![电脑](share-link/desktop.png)

## 1. 一句话

在一个 space 里按 **Share…**，得到一个链接。朋友用手机或电脑的浏览器打开就能看，不用装 Obsidian，也不用注册。只能看，不能改。你可以更新它，也可以随时停掉。

Andrew 说的用法（2026-12-24）：现在是朋友偶尔看一看，固定几个人一起编辑是以后的事。

## 2. 怎么用

| 做什么 | 电脑 | 手机（直向） |
|---|---|---|
| 开始分享 | 右键空白处 → **Share…**，或同名的命令 | 点空白处 → **Share…** |
| 先看清楚 | 窗口列出什么会出去、什么留下。**Preview** 打开朋友会看到的那一份 | 一样，窗口占满宽度 |
| 拿到链接 | **Create link**，然后 **Copy** | 一样，再加系统的分享菜单 |
| 你又改了 | 窗口写着“改了几处还没送出”，按 **Update**。链接不变 | 一样 |
| 收回 | **Stop sharing**。服务器上的那份马上删掉 | 一样 |
| 看全部分享过的 | Settings → Forma → **Shared spaces** | 一样 |

朋友那边：

![朋友的手机](share-link/phone.png)

- 能移动、放大、折起和打开 Node、点开图片、搜索、复制文字。没有任何“加”或“改”的按钮。
- 折起来只影响朋友自己的画面。
- 开着的时候你更新了，下面出现一行 “There is a newer version”，朋友按了才换，不会看到一半跳走。
- iPhone 也能看。网页版的**编辑**在 iPhone 上不行，是因为 Safari 不能打开本机文件夹；看链接不需要文件夹。

## 3. 先查到的：什么会不小心跑出去

最重要的结论：**不能把 `.forma` 文件直接传上去，要另外做一份干净的副本。**

| 藏在哪里 | 依据 | 怎么办 |
|---|---|---|
| **你删掉的字可能还在文件里。** 一个分支收成 note box 以后，再从 note box 里删掉一行，那一行连同状态会留在 `formaKeep`，画面上看不到 | 实测：删掉一行 WIP 的字，画面没有了，文件里还在。这是故意的，为了变回 Node 时找得回来 | 副本不带 `formaKeep`、`formaSrc` |
| 从 XMind 转来的文件带着一张旧的整图缩略图 | 读码：`xmindToForma` 保留压缩包里每一样东西 | 压缩包里只拿用到的图片 |
| 手机照片里有拍摄地点 | 读码：Forma 加图片时没有去掉 | 图片重新存一次，拍摄资料就没了 |
| 门、`.md`、附件写着完整的文件夹路径 | 读码：`formaDoor.file`、`formaDoc.file` | 副本里没有路径。图片改成编号；别的文件只留名字 |
| 指向私人笔记的链接 | `[[私人笔记\|这里]]` 会带出笔记的名字 | 只留看得到的字，不能点。普通网址照样能点 |
| 折起来的分支、Hide Done 和筛选藏起来的卡 | Hide Done 只记在你的设备上，朋友那边没有 | 会出去，因为它们是 space 的一部分。窗口用黄色写出有几个 |
| `.md` 的属性、写在 `<!-- -->` 里的话 | 读码：展开 `.md` 时属性留在 `formaDocOpen.head` | 不带 |

副本用**白名单**：只有写明“可以出去”的字段才带走。以后新加的字段如果没有人决定它能不能出去，测试就失败。这样新功能不会悄悄漏东西。

### 一个 space 里的每样东西

| 东西 | 朋友看到什么 |
|---|---|
| Node、note box、表格、标签、状态、优先级、时间 | 一样 |
| 看板、Gantt、Add view 的框 | 一样，只能看。只有这个文件自己的卡 |
| 自由连线和线上的字（[connectors.md](connectors.md)，会比 S1 先做） | 一样。一头接着没有带走的东西，就不带这条线，线上的字也不带 |
| 图片 | 一样。长边超过 2560 px 的缩小到 2560 px |
| 影片、录音、PDF、别的文件 | 先是一张卡片，写着名字和大小，点了才下载。默认一起分享，窗口里列出来，可以不勾 |
| 显示在 space 里的 `.md` | 看得到的字都在，因为它就是画面的一部分。窗口写明有几个 |
| 门 | 只有名字，点不进去。门后面的文件**不会**跟着出去（以后可以勾，第 9 节 S6） |
| Sprint 框、看板里从门后面来的卡 | 不带。窗口写明有几张 |
| Daywheel 框 | 只有一个灰框，写着 Not shared。你的每一天在另外的文件里 |

## 4. 资料放在哪里，谁能看

```
你的设备                          Cloudflare                       朋友的浏览器
.forma ──► 干净的副本 ──► 加密 ──► 只存加密后的东西 ──► 下载 ──► 用链接里的钥匙打开
  不动                             没有钥匙                         只在朋友的画面上
```

- **钥匙在链接 `#` 后面。** 浏览器不会把 `#` 后面的部分送给服务器，所以 Cloudflare 读不到内容。Excalidraw 和 Obsidian 的 Share Note 插件都是这样做。它看得到的是：有几份、多大、什么时候被打开。
- **拿到整个链接的人就能看**，也能转给别人。你用来传链接的聊天 app 也看得到链接。所以密码、证件这类东西不要放在要分享的 space。
- **Stop sharing 之后，谁都打不开**。但已经看过的人可能截了图，或者那一页还开着。这个没有办法收回，窗口会写清楚。
- 每次分享都是新的编号和新的钥匙。停掉再分享，旧链接不会复活。
- 链接里的编号猜不到，页面也告诉搜索引擎不要收录。
- 没有统计，不记录谁看过。

### 你的设备怎么知道分享过什么

**`.forma` 不加任何字段。** 把分享的资料写进文件的话，把文件传给别人，就连管理权也一起给了。

- 第一次设置时，Forma 做一个你自己的密码（下面叫主钥匙）。每个链接的钥匙由“主钥匙 + 编号”算出来，所以电脑和手机都能重新得到同一个链接。
- 服务器上另外有一张加密的小表：哪个 space 对应哪个编号、上次送出的是哪一版。只有主钥匙打得开。文件改名或搬走后，用中心 Node 的 id 认回来。
- 主钥匙存在每台设备上，不放进 vault，免得跟着同步跑。手机上贴一次设置码就行。请在密码管理器里留一份。
- 主钥匙丢了：已经发出去的链接照样能看，但不能再更新或停止，只能到 Cloudflare 把整个存放处删掉重来。你的 `.forma` 不受影响。

## 5. 服务器：比较和费用

都是 2026-12-24 从各家网站读到的，美元，未含税。

| 做法 | 每月 | 免费额度 | 超过了怎样 | 以后一起编辑 |
|---|---|---|---|---|
| **Cloudflare Workers + Durable Objects 免费版（已选）** | $0 | 共 5 GB；每天 10 万次请求 | 停，隔天恢复；存满了不能再加。不会收钱 | 同一个东西就是用来做“房间”的 |
| 同上，付费版 | $5 起 | 每月 100 万次请求，5 GB 起，之后 $0.20/GB | 照用量收 | 可以 |
| Cloudflare R2（文件存放） | $0 起 | 10 GB | 照用量收：$0.0185/GB（2027 年起的新价）。开通要走结账，要有付款方式 | 只能存，要配别的 |
| Vercel Blob（免费版） | $0 | 1 GB，每月下载 10 GB | 停 30 天 | 能连线，但同一个房间的人可能连到不同机器，要另外加 Redis |
| Vercel Pro | $20 | 照用量 | 照用量收 | 同上 |
| Supabase 免费版 | $0 | 1 GB，每月下载 5 GB，单个文件 50 MB | 一星期没人用就暂停 | 可以 |
| 自己租服务器（Hetzner） | 约 €20 | — | — | 可以，但更新和备份都要自己管。€6 的那款查到时买不到 |
| Obsidian Publish | $8 – 10 | — | — | 不能显示 `.forma` |
| 不用服务器，传一个网页文件 | $0 | — | — | 不行；也收不回、不会更新 |

**选 Cloudflare 免费版的理由**：不用填卡，所以不可能被收钱；停止分享立刻生效；第 2 段不用搬家。

- 5 GB 大约是 130 个 36 MB 的影片，或几千张图片。Forma 自己再加一道限制：一个文件最多 100 MB，一个 space 最多 500 MB，全部到 4.5 GB 就请你先停掉一些。
- 位置可以要求放在东南亚（`apac-se`），但 Cloudflare 写明这只是尽量，不保证。
- 朋友在中国大陆的话，可能打不开。Vercel 自己写明 `vercel.app` 在那里不稳定；Cloudflare 的免费网址没有查到可靠的资料。要稳一点就用自己的网址（要另外买）。
- 网址里会有你开账号时取的名字（`…你取的名字.workers.dev`），朋友看得到，取一个你不介意的。

## 6. 别的 app 怎么做

| App | 分享链接 | 学什么 |
|---|---|---|
| Excalidraw（免费） | 链接是那一刻的副本，之后改了不会跟着变，要重新做一个。加密，钥匙在 `#` 后面。没有写怎么收回 | 加密照做；更新和收回要补上 |
| Excalidraw+（付费） | 只能看，但会跟着你的改动变 | 两种都有人要 |
| Obsidian Share Note 插件 | 按一下重新上传，链接不变；能删除；能设几天后自动删。文字加密，**附件不加密** | 更新和删除照这个；附件我们也加密 |
| tldraw sync | 每个文件一个房间，服务器保管正本，图片另外放。两边的版本要一样 | 第 2 段的参考。我们不让服务器读内容，所以不能整套照搬 |
| Relay（Obsidian 插件） | 几个人一起编辑文件夹，用 Yjs。3 个人以内免费，附件要付费（$5 起） | 只管 Markdown 和 Canvas，管不到 `.forma` |
| Obsidian Publish | 整个网站，一个月 $8 – 10 | 不合用 |

## 7. 怎么做

| 部分 | 放哪里 | 做什么 |
|---|---|---|
| 干净的副本 | `src/share/copy.ts` | 只计算。读展开后的 space（`store/unfold.ts` 那条路），按白名单做一份新的，Node 的 id 不变。同时给出“什么留下了”的清单，窗口用它 |
| 加密 | `src/share/seal.ts` | 浏览器和 Obsidian 自带的 AES-256-GCM，每一块用新的随机数。云端电脑上实测 40 MB 约 0.03 秒 |
| 送出 | `src/share/send.ts` | 切成 4 MB 一块。没变的图片不重传。新的全部到了才换过去，所以朋友看到的不是旧的就是新的，不会一半一半 |
| 服务器 | `share-server/` | 很小：放、拿、换、删，和页面本身。每个分享一个 Durable Object。只有拿着主钥匙的设备能放和删 |
| 只能看的 space | `ScreenShell` 加一个 `viewOnly` | 画面上的改动几乎都经过 `ViewHost.apply`，在那里挡住（只放行折起和打开）；不走那里的几条（新 note、写到门后面的文件、`MapStore.edit`）各自挡住；再把按键、按钮、菜单里会改东西的拿掉。现在的“只读”（冲突副本）只是不保存，画面上还能改，不够用 |
| 朋友的页面 | `obsidian-plugin/web/share/` | 同一个 `MapScreen`，不带文件夹那些部分。现在整个网页版传输约 0.54 MB，这个会小一点 |

要小心的：

- 页面和插件的版本要对得上。页面跟着每次发版更新；插件送出前先问页面是第几版，页面太旧就不送，并说明。旧的副本用新页面打开没问题。
- 送出失败（没网、额度满）只出现一句话，`.forma` 和正在编辑的东西都不受影响。
- Obsidian 要求插件写明它会连到哪里，README 要加一段。没设置分享的人，Forma 不连任何地方。
- 每个用 Forma 的人用自己的 Cloudflare。你的服务器只收你的设备，别人装了 Forma 也传不进来。

## 8. Andrew 的选择

1. **分享出去的那一份放在哪里？** **已定（2026-12-24）：Cloudflare 免费版。**
2. **你又改了以后，朋友什么时候看到？** **已定（2026-12-24）：按了 Update 才更新**，不跟着每次保存自动送出。窗口和 space 里的 Shared 标记会说有几处还没送出。

我自己定的，不对就说：

- 第 1 段只能看。朋友想改，要等第 2 段。
- 链接一直有效，直到你按 Stop sharing。
- 一次分享一个 space。只想分享一个分支，先用 Move to its own file 把它变成自己的文件。
- 朋友的页面不写你的名字，只有 space 的标题和更新的日期。

## 9. 分步

每一步一个 PR（go：2026-12-24，按顺序）。都不改 `.forma` 格式。

| 步 | 做什么 | 看得到吗 | 模型和 effort |
|---|---|---|---|
| S1 | 干净的副本和白名单。先写测试：把第 3 节每一种会漏的东西放进一个 space，副本里一个都不能有 | 不 | Opus 5.6 high |
| S2 | 只能看的 space（`viewOnly`）：鼠标、按键、触摸都改不了东西 | 不 | Sonnet 5.6 high |
| S3 | 加密、服务器、送出。全部在云端机器上本地测，不开账号、不上线 | 不 | Opus 5.6 high |
| S4 | 朋友的页面：电脑、Android、iPhone（CI 里的 WebKit）；换新版本；链接停了 | 不 | Sonnet 5.6 high |
| S5 | Share 窗口、Preview、Update、Stop sharing、Shared spaces、设置。第一次真的上线 | 看得到，电脑和手机 | Opus 5.6 high |
| S6 | 影片、PDF、文件点了才下载；勾选后把门后面的文件也带上 | 看得到 | Sonnet 5.6 high |

- S5 要合并卡，因为这是 Forma 第一次把东西送出你的设备。其余按平常的规则自己合并。
- S6 之前，影片和文件只显示卡片，写着 Not shared。
- **S5 之前你要做的**（约四步，到时给你一步一步的说明）：开 Cloudflare 账号；做一把部署用的钥匙，放进 GitHub 的 Secrets；按一次发布；把网址和设置码贴进电脑和手机的 Settings。
- **S5 发布后最该试的**：把一个有图片的 space 分享给自己，用 iPhone 和 Android 各开一次；停掉，再开一次。

### 9.1 S1 做成的样子（2026-12-25）

代码在 `obsidian-plugin/src/share/`。只有 S5 的窗口会用到它，现在画面上什么都没有变。

| 文件 | 做什么 |
|---|---|
| `copy.ts` | `makeCopy({ sheet, file, look, otherSheets })` 从空白开始，一样一样放进去。只计算，不改原来的 space。给回：`copy`（可以送出去的：标题、sheet、文件卡的名字和大小）、`pictures` 和 `files`（每一个是从 vault 的哪个文件来的，留在设备上）、`report`（窗口要写的数字）、`withheld`（每个 Node 有哪些字段没有原样带走，留在设备上，第 10 节用） |
| `text.ts` | 标题、笔记、名字里的字。先按 Forma 自己的语法读，再重新写，所以认不出来的东西不会原样带过去 |
| `pictures.ts`、`bare.ts` | 图片在浏览器里画一次再存：裁掉的部分、拍摄资料、大过 2560 px 的都没有了；最后再把文件里不是画面的部分去掉一次。浏览器读不了的图片不送 |

**要用展开后的 sheet**（`MapStores.sheetNow`），不能用总图那份接了门后面的（`joined.ts`），不然别的文件的卡会跟着出去。

**新字段怎么办。** `copy.ts` 里 `FIELDS` 写明每一个 `forma…` 字段是带、带一部分，还是留下。`copy.test.ts` 会搜全部源码，出现一个没写在里面的字段就失败。看板、Sprint、任务这些字段里面的每一个键也要写带或不带（`Decided<T>`），漏了不能编译。浮动的东西多一种（`FloatKind`），也不能编译。

**设计以后才加进文件的东西，逐样决定过：**

| 东西 | 决定 |
|---|---|
| 线的箭头、颜色、弯度（`formaLine`） | 带 |
| 门的 `formaEnds`（搬走的 Node 的 id） | 不带。线接在门上 |
| Boundary、Summary、自由框、折起来的框 | 带。没有画出来的（范围坏掉的）不带 |
| 图片的裁切 | 直接从图片切掉，副本里没有裁切这个字段 |
| Add view 的框 | 带。源头不见了、在别的文件、在门后面的不带 |
| 筛选（saved filters）、Hide Done、Display 的个人筛选 | 本来就不在 `.forma` 里 |
| 页面列表的 `formaTree`、搬走记录 `formaOut` | 不带 |
| Node 的编号、颜色、左右、时间、Gantt | 带 |

**副本里和这里不一样的地方**（都选了少带的那边）：

- 已经结束的 Sprint 的框不带。它的记录里有当时的卡名，可能来自别的文件。窗口会写有几个。
- 指向同一个 space 里另一处的链接也只剩字。邮件和电话的链接也一样。网址里的用户名和密码会去掉，写在代码里也一样。
- `%%…%%`（Obsidian 的注释）不带，写在代码里的照样带。`<!-- -->` 写在代码里也不带。
- `.md` 的名字照样写（画面上看得到），没有文件夹。
- 打在字里的本机地址（`file:`、`obsidian://`，和任何不是网页的 `xxx://`）变成 `link`，同一行后面的字也一起去掉：文件夹的名字可以有空格，看不出在哪里结束。
- 分支上的图片带位置、颜色和看板里的状态；标签和优先级不带，因为图片上不画。
- 门留着“这是一扇门”的记号，里面写死 `Not shared`。从后面的文件算出来的状态和进度不带；写在门自己身上的状态带。
- 附件有另外写的名字时，文件叫 `File.pdf`，不说原来的名字。两个文件同名时加编号。
- webp、gif、svg 存成 PNG，gif 只有第一格。
- 从 note 变来的 Node 只留开头的记号（`1.`、`- [ ]`），编号和勾才画得出来；那一行原来的字不带。
- Node 的 id 不变（第 10 节要用）。新的 id 里有做这个 Node 的时间，要拆开看才知道，写在这里。

**怎么检查的。** 一个 space 里放进第 3 节每一种会漏的东西，全部带着同一个暗号，副本里找不到暗号；画面上的字都在。随机造的两万张图，副本的排版、编号和原来的一样。随机造的十万段字，没有路径、注释或不能带的链接漏出来。照片用真的浏览器检查（`smoke/share.mjs`）。

**给 S2 以后的人：** 门、Daywheel 框、文件卡要画成“Not shared”或不能点，由只能看的画面决定，副本只说明它是什么。S5 要自己数 Hide Done 藏了几张卡，和 Sprint 框、看板里来自门后面的卡，因为这两样不在文件里。`sharedPicture` 给回空的，窗口要说这张图没有送。

### 9.2 S2 做成的样子（2026-12-25）

`ScreenShell` 多了一个 `viewOnly`。插件里现在没有地方打开它，只有测试在用（S4 的朋友页面、S5 的 Preview 会用）。普通的 space 和以前一样。

**先拦写入，再藏按钮。** 一层漏了，下面还有一层：

| 层 | 做什么 | 代码 |
|---|---|---|
| 1. 文件 | 能读；`write`、`writeBytes`、`mkdir` 一律拒绝；改名、删掉根本没有 | `screen/lookshell.ts`。shell 按名字一样一样给，新加的东西默认没有 |
| 2. 文件里的内容 | 用自己的一份只读 map，永远不保存 | `mapscreen.ts` `lookStore` |
| 3. 修改 | `change`、`step`、新笔记都不做；命令只放行“只是看”的那些 | `viewhost.ts`、`viewonly.ts`（名单在 `LOOKS`） |
| 4. 手势和按键 | 不能拖、不能拉大小、不能打字、悬停按键没有用；粘贴和拖放进来不接 | `space/gestures.ts`、`screen/keys.ts`、`screen/bars.ts` 等 |
| 5. 画面 | 菜单里只剩复制、折叠、搜索这些；改东西的按钮和手柄不显示，勾选框看得到、点不动 | `screen/menus.ts`、`styles.css` `.forma-view-only` |

**折叠只改自己的画面。** 折叠、打开、展开卡片照样能用，只记在内存里，关掉就没有了。

**朋友能做的：** 移动、缩放、折叠和打开、只看一个分支、搜索（只搜这个 space）、在看板和 Sprint 框的 ⋯ 里找卡和全部折叠、选、复制（文字、outline、图片）、看笔记页、看大图、点网页链接。

**画成 Not shared 的：** Daywheel 框（灰框，写着 Not shared）、门（只有名字）。影片、声音、PDF 和别的文件卡看得到，点了说 Not shared（S6 之前）。

**盲区检查：能改东西的入口**（从代码里列出来的，每一类都拦了）：按键和快捷键、右键菜单和 ⋮ 菜单、顶部工具条和格式条、手机底部按钮、拖 Node / note 框 / 图片 / 卡 / Gantt 条、拉宽度和大小的手柄、连线的点和线上的字、Boundary 的名字和边、双击空白处新建、笔记页里打字和勾选、悬停预览里打字、看板和 Sprint 框的按钮和勾选框、Display 面板、页面列表、粘贴、拖放（系统文件和 Obsidian 的文件）、图片的裁切和重设、撤销和重做、链接自动取标题、打开别的文件（门、链接）。

**这一步没有做的：** 这个画面只看交给它的那个文件里的东西，不去读旁边的 `.md`、门后面的文件和别的 Forma 文件。S1 的副本里字已经在里面，所以朋友那边不需要。S5 的 Preview 要打开的是副本，不是原来的文件。

**怎么检查的。** `smoke/view-only.mjs`：用真的鼠标、按键和触摸（电脑和手机）去改，每一步之后 vault 里每个文件一个字节都没变、没有写过、map 除了折叠以外一样、没有地方在打字。把 `viewOnly` 关掉再跑，这个测试会失败。

## 10. 第 2 段：固定几个人一起编辑（只写方向）

想要的样子：几个人同时开着，马上看到对方的改动和光标；有人在 Obsidian，有人在浏览器。

| 第 1 段先留好的 | 为什么 |
|---|---|
| 每个分享是一个 Durable Object | 以后它就是“房间”，大家连到同一个 |
| Node 的 id 在副本里不变 | 改动按 Node 送回来，合并也是按 Node（现在的 `store/merge.ts`） |
| 副本记着**拿掉了什么** | 朋友改完送回来时，副本里没有的字段是“没给你看”，**不是**“删掉了”。不记的话，一合并就会把你的私人部分删掉 |
| 每次送出有版本号 | 以后用来知道两边从哪一版分开 |
| 能看和能改是两种链接 | 以后加“能改”的链接，已经发出去的“能看”链接不用换 |

方向（到时要重新设计，也要再问你）：

1. 服务器只排顺序、转发加密后的改动，由每个人的设备合并。这是 Excalidraw 的做法。tldraw 的服务器自己读内容，用它的话就不能加密了。
2. 不同的 Node 同时改没有问题。两个人同时改**同一个** note box 的字最难：先做成“小明正在写这一格”，别人等一下；真的要一起打字，再给 note box 的编辑器加 Yjs。
3. 每个人的撤销只撤自己的。
4. 保存、撤销、合并都会动到，每一步都要合并卡。费用在几个人的用量下应该还是 $0（推断：没人动的时候房间会休眠，不计时间）。

## 11. 这次不做

- 朋友留言、点赞、看有谁看过。
- 链接几天后自动停、加密码。
- 只分享一个分支。
- 自己的网址。
- 朋友把 space 存成自己的 `.forma`。

## 12. 还没确定的

- 没有上线试过。免费版每次请求只有 10 毫秒的计算时间；加密在你和朋友的设备上做，服务器只传送，应该够，S3 在本地量，S5 上线后再看。
- Cloudflare 免费版一个分享最多存多少，它的文件两处写得不一样（1 GB 和 10 GB）。限制定在 500 MB，两种都没问题。
- 有些聊天 app 自己的浏览器会不会丢掉 `#` 后面的部分，要在 S5 用真的手机试。丢了的话，页面会写“链接不完整，请用浏览器打开”。

## 来源

[Cloudflare Workers 价格](https://developers.cloudflare.com/workers/platform/pricing/) · [Workers 限制](https://developers.cloudflare.com/workers/platform/limits/index.md) · [Durable Objects 价格](https://developers.cloudflare.com/durable-objects/platform/pricing) · [Durable Objects 限制](https://developers.cloudflare.com/durable-objects/platform/limits/index.md) · [放在哪里](https://developers.cloudflare.com/durable-objects/reference/data-location/) · [R2 价格](https://developers.cloudflare.com/r2/pricing/index.md) · [R2 开通](https://developers.cloudflare.com/r2/get-started/index.md) · [要有付款方式](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/) · [Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing.md) · [Vercel 免费版](https://vercel.com/docs/plans/hobby) · [Vercel 连线](https://vercel.com/docs/functions/websockets.md) · [Vercel 和中国大陆](https://vercel.com/kb/guide/accessing-vercel-hosted-sites-from-mainland-china) · [Supabase](https://supabase.com/pricing.md) · [Hetzner 价格（第三方整理）](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/) · [Obsidian 价格](https://obsidian.md/pricing) · [Excalidraw 加密](https://plus.excalidraw.com/blog/end-to-end-encryption) · [Excalidraw 一起编辑](https://plus.excalidraw.com/blog/building-excalidraw-p2p-collaboration-feature) · [Excalidraw 的几种分享](https://community.sketch-your-mind.com/t/sharing-your-work-via-excalidraw/1613) · [Share Note 加密](https://docs.note.sx/notes/encryption)、[更新和删除](https://docs.note.sx/notes/managing-your-notes)、[自动删除](https://docs.note.sx/notes/self-deleting-notes) · [tldraw sync](https://tldraw.dev/docs/sync) · [Relay](https://community.obsidian.md/plugins/system3-relay)。Excalidraw 的两篇是它早期的说明，现在的做法可能已经不同；Relay 的价格是 2026 年 10 月读到的副本。Obsidian Publish 不能显示 `.forma` 是推断。
