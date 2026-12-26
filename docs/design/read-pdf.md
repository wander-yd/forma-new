# 在 Forma space 里读 PDF

**状态（2026-12-26）：五步都做好了（space 上、note box 和 Node 里看得到页，可以全屏读，网页版也一样；第 11–14 节）。** Andrew 说不用等手机试完 R2 就做 R3（2026-12-26），所以手机上的情况还没有人看过。 两个用法问题 Andrew 都答了（第 7 节），正文按答案写。

> 仓库里的这份是正本。相关：[attachments.md](attachments.md)（附件，A7 的 “PDF 打印件” 由这份代替）、[free-attachments.md](free-attachments.md)（自由的图片和文件）、[web-shell.md](web-shell.md)（网页版）。读的代码：`main` ea743b6（0.5.44）。图是真的 Forma 画面加上画上去的按钮，源文件在 `read-pdf/source/`；图里的论文是编的。

![电脑](read-pdf/desktop.png)

## 1. 一句话

PDF 刚放进来是一张小卡片，和现在一样。右键 → **Show pages**，它就变成一页，像一张图片。选中它，下面出现 `‹ 3 / 12 ›`，原地翻页。想看大，按最右边的按钮全屏。旁边照样写 Node 和 note box。

## 2. 怎么用

| 做什么 | 电脑 | 手机（直向） |
|---|---|---|
| 放进来 | 拖进来或 Ctrl+V，和现在一样 | 点一下空白处 → **Add files…**（新的，和 Add Markdown file… 在一起）。现在手机只能从 note 页或 Quick capture 的 📎 加，放不到空白处 |
| 刚放进来 | 小卡片：名字和大小。双击在 Obsidian 里打开 | 一样，再点一下打开 |
| 看到页 | 右键 → **Show pages** | ⋮ → **Show pages** |
| 没选中时 | 那一页，右下角小字 `3 / 12` | 一样 |
| 翻页 | 选中后按 `‹` `›`，或 Page Up / Page Down | 点一下选中，再按 `‹` `›`（44 px） |
| 跳到某一页 | 按 `3 / 12`，打数字，Enter | 一样 |
| 看大 | 按全屏按钮，或双击那一页 | 按全屏按钮，或再点一下那一页 |
| 全屏里翻页 | `‹` `›`、左右方向键、滚轮滚过页底 | 左右滑；两指放大；放大后拖着看 |
| 关掉全屏 | Esc 或 ✕ | ✕ 或往下滑，和图片一样 |
| 改大小 | 拖四个角，比例不变 | 拖右边的圆点 |
| 搬动 | 按住那一页拖 | 长按再拖 |
| 变回小卡片 | 右键 → Show as card | ⋮ 菜单里一样 |
| 选字、搜索、画重点 | 右键 → Open in Obsidian，直接开在同一页 | 一样 |

- 翻页**不算改文件**，不进 Ctrl+Z。
- 按钮条在页的下面，不盖住字。页比屏幕还高时，按钮条停在屏幕底边。
- 滚轮和两指在 space 上永远是移动和放大 space，不会变成翻页。
- 同一份 PDF 可以放两次，各自停在不同的页，用来对照。
- 页永远是白底，深色主题也一样，免得图变色。

![手机](read-pdf/phone.png)

![电脑全屏](read-pdf/desktop-full.png)

## 3. 在 note box、Node 和看板里

- **note box 和 Node 里也一样**：先是卡片，右键 → Show pages 才变成一页，宽度不超过那个框。
- **以前放的 PDF 都不会自己变**，还是卡片。
- 看板、Sprint 框和 Quick capture 里一直是卡片，太窄，看不了字。

## 4. 先查到的事

### 现在的代码

- PDF 现在只有卡片：图标、名字、大小；双击在 Obsidian 的新标签页打开。space 上、note box 里、Node 里都是（`attach/shown.ts`、`attach/card.ts`）。
- 影片已经是这次要的样子：平时是一张图，原地播放，大小写在那一行里，所以排版不用等文件（`attach/draw.ts` 的 `FrameReader`）。PDF 照这个做。
- 图片的全屏已经有了（`ui/pictureview.ts`：两指放大、往下滑关掉），但只看一张，没有翻页。

### Obsidian 自带的 PDF

| 办法 | 能不能用 |
|---|---|
| **Obsidian 的 PDF 程序库**（`loadPdfJs()`，就是 Mozilla 的 PDF.js） | **用这个。** 是写在 Obsidian 官方文档里的接口，电脑和手机同一个。插件不用变大 |
| Obsidian 的 PDF 阅读画面，整个放进 space | 不用。没有给插件用的正式接口，Obsidian 一改就可能坏；它是会滚动的网页，放在会缩放的 space 里字会糊、位置会错 |
| 自己带一份 PDF.js | 插件不用。只有网页版需要，因为那里没有 Obsidian（第 6 节） |

用的时候要小心：

- Obsidian 没说里面是 PDF.js 的哪一版。同一段代码我在 3.11、5.3、6.5 三版都跑过，都能画。所以只用这几版都有的几个动作：打开、拿一页、画、关掉。
- **自己读文件内容再交给它**，不给它文件地址。2026 年有一批 Linux 版 Obsidian，新的 Electron 不准 PDF.js 去读那个地址，PDF 一片空白。
- 关掉 PDF.js 里 “把字体变成程序来跑” 的选项（`isEvalSupported: false`）。旧版（4.2.67 之前）在那里有过安全漏洞。PDF 里的脚本也不跑。
- 载入失败、有密码、文件坏了：变回卡片，写一句原因，可以在 Obsidian 里打开。不会弄坏 space。

### 别的 app

| App | 怎么做 | 学什么 |
|---|---|---|
| Obsidian Canvas | 把整个阅读画面放进卡片 | 有人说字糊；手机上 PDF 多的页面会让 app 关掉，用户要求 “点了才显示” |
| Miro | 一份 PDF 原地翻页，也能拆成一页一页 | 拆开后 board 变慢，因为每一页都带着整份 PDF。2022 年试过 “一个人翻页，大家都跟着翻”，被抱怨后改回各翻各的 |
| OneNote | 打印件：每一页变成一张图，从上到下全部排开 | 长的 PDF 会把页面塞满，所以我们一次只放一页 |
| Heptabase | PDF 是一张卡片，画的重点能拖到白板上 | 重点以后再说（第 9 节） |

## 5. 速度和内存

我在云端电脑的 Chromium 里试了三种 PDF：300 页的文字、40 页的扫描（46 MB）、10 页线条很多的图。

| 试了什么 | 结果 |
|---|---|
| 打开一份 PDF，拿到第一页 | 0.04 – 0.1 秒 |
| 翻一页（800 px 宽，画好并变成图片） | 0.08 – 0.14 秒 |
| 同上，网页部分慢 4 倍（假装手机） | 0.11 – 0.21 秒 |
| 12 份 PDF 全部一直开着 | 浏览器用 1,190 MB |
| 12 份 PDF，**画完就关，只留图片** | 437 MB |

**真的手机没试过。** PDF.js 画页的那部分在另一条线程，慢 4 倍的设定管不到它，所以手机上会比表里慢。R2 发布后要在你的手机上看。

照这个结果定的规则：

1. **space 上只有图片，没有打开着的 PDF。** 画完一页就留一张图；几秒没翻页就把 PDF 关掉。手机同时最多开 1 份，电脑 2 份。
2. **看不见的不画。** 打开 space 时不等 PDF，先画空白页（大小已经知道），再一份一份补上。缩得很小时只用 800 px 那张，不换清楚的。
3. **两种清楚程度**：平时 800 px 宽，放大后 1600 px。停下来才换清楚的，移动时不重画。一张图最多 400 万像素。
4. 图片存成 JPEG。1600 px 的一页，WebP 要 0.29 秒，JPEG 0.02 秒。
5. 图片总量有上限（手机约 60 MB，电脑约 200 MB），超过就丢掉最久没看的，回来时再画。
6. 太大的 PDF（手机超过 100 MB，电脑超过 300 MB）留着当卡片，在 Obsidian 里开。

图片本身和现在的图片画法一样，所以 space 移动和放大的速度跟放同样多的图片一样。

## 6. 怎么存，网页版怎么办

**`.forma` 不加新字段。** 用 Obsidian 本来就有的写法：

| 写法 | 意思 |
|---|---|
| `![[a.pdf]]`，或卡片形状的大小 | 卡片（现在的都是这样） |
| `![[a.pdf\|300x424]]` | 看得到页，300 × 424 |
| `![[a.pdf#page=3\|300x424]]` | 看得到页，从第 3 页开始 |

- 旧版 Forma 打开这样的文件，会画成一张很大的卡片，什么都不会丢。
- 自己手写过宽和高的 PDF 行，会从卡片变成页。
- 横的 PDF 按它自己的形状。同一份里有直有横时，框不变，页放在中间，旁边留白，免得翻页时旁边的东西跳来跳去。
- 停在哪一页记在这台设备上，和 Hide Done 的记忆同一个地方（按文件和那个东西的 id）。右键 → **Start at this page** 才把 `#page=` 写进文件，那一页就是两台设备第一次打开时看到的；已经翻过的设备留在自己那一页。

### 让 Reading Log 读得到

Andrew 的另一个插件 Reading Log（只在电脑上）要能知道在 Forma 里读了哪份 PDF、读到第几页（2026-12-24 go）。Forma 只给它读，不替它记录，也不改它的文件。R2 一起做。

Forma 的插件物件上放一个 `api`，跟 Notebook Navigator 给 Forma 用的 `api` 同一种做法。Forma 在 Obsidian 里的 id 是 `xmind-trial`：

```ts
const forma = app.plugins.plugins['xmind-trial']?.api; // 没装或没开 Forma 时没有

interface FormaApi {
  version: 1;
  pdfReads(): PdfRead[];                          // 这台设备上读过的，最近的在前
  onPdfRead(on: (r: PdfRead) => void): () => void; // 翻页后停下来约 2 秒叫一次；返回的函数用来停止
}
interface PdfRead {
  path: string;  // PDF 在 vault 里的路径
  page: number;  // 最后停在的一页，从 1 数
  pages: number; // 一共几页
  at: number;    // 什么时候，1970 年起的毫秒
}
```

- **什么算读**：翻了页，或者开了全屏。只是 space 打开、页被画出来，不算。
- **一份 PDF 一条**。同一份放了两处，算最后翻的那处。`page` 是停在哪里，不是读过的最远一页；往回翻，数字会变小。要不要记最远一页，由 Reading Log 决定。
- 这份清单和每一处的页数分开存，也只在这台设备上，不进 `.forma`。最多留 200 份，太旧的丢掉。PDF 改名或搬走，路径跟着改；删掉就去掉那一条。
- 拿到的是副本，改它不会影响 Forma。
- **只知道这台电脑上读的。** 在手机的 Forma 里翻到哪里，电脑上的 Reading Log 读不到，因为页数各记各的。在 Obsidian 自己的 PDF 阅读器里读的也不算。
- 以后要加东西，只加新的栏位，不改旧的；真的要改才把 `version` 加 1。

Reading Log 那边怎么用还没设计，所以只给这两样。

**网页版**没有 Obsidian，要自己带 PDF.js：压缩后约 0.55 MB，第一次看到 PDF 才下载，不影响打开速度。授权是 Apache 2.0，和 Forma 的 MIT 可以一起用。没有内嵌字体的中文 PDF 还要另一份字表（1.7 MB），也是用到才下载。

代码的位置：`core/platform.ts` 加一个可有可无的 `pdf`（给 PDF.js；没有就全部是卡片）；`attach/pdfpages.ts` 负责打开、画、关、丢，只有这一处碰 PDF.js；`space/objects/files.ts` 画那一页和按钮条；`ui/pdfview.ts` 是全屏。

## 7. Andrew 已决定的

1. **刚放进来的 PDF 先看到什么？** 直接看到第一页（推荐），还是先是小卡片。**已定（2026-12-24）：B，先是小卡片**，要看才按 Show pages。

![两种样子](read-pdf/choice-look.png)

2. **翻到哪一页，手机和电脑要不要一样？** 各记各的（推荐），还是跟着文件走。跟着文件走的话，翻页会改 `.forma`，要同步；两台设备都翻过，会有一边的页数被盖掉。**已定（2026-12-24）：A，各记各的。**

我自己定的，不对就说：双击看得到页的 PDF 是 Forma 全屏（和图片一样），双击卡片还是去 Obsidian；一次只放一页，不把整份排开。

## 8. 分步

每一步一个 PR。**五步都有 go（2026-12-24），照顺序做，不用每步再问。** 排在图片工具和自由连线后面。

| 步 | 做什么 | 看得到吗 | 改 `.forma` 格式吗 | 模型和 effort |
|---|---|---|---|---|
| R1（做好了，第 10 节） | 读 PDF 的底层：打开、画一页、关掉、内存上限、出错变回卡片。测试用真的 PDF.js 和文字、扫描、中文、有密码、坏掉的 PDF | 不 | 不 | Opus 5.6 high |
| R2（做好了，第 11 节） | space 上看得到页：按钮条、翻页、跳页、记住页、改大小、Show as card / Show pages、Start at this page；手机点空白处的 Add files…；给 Reading Log 读的 `api`（第 6 节）。电脑和手机 | 看得到 | 不（用已有的写法） | Sonnet 5.6 high |
| R3（做好了，第 12 节） | 全屏：电脑和手机，滑动翻页、放大。和图片的全屏共用手势 | 看得到 | 不 | Sonnet 5.6 high |
| R4（做好了，第 13 节） | note box 和 Node 里的 Show pages，手机的 note 页也有 | 看得到 | 不（同上） | Sonnet 5.6 high |
| R5（做好了，第 14 节） | 网页版：自己带 PDF.js，用到才下载 | 只有网页版 | 不 | Sonnet 5.6 medium |

- R2 之前，双击还是去 Obsidian；R3 之后才是 Forma 全屏。
- **R2 发布后请先在手机上试**：一份中文的、一份扫描的、一份很长的。真的 Obsidian 里有三件事我在云端看不到：手机上翻一页要多久、没有内嵌字体的中文字出不出来、放 10 份会不会让 app 关掉。不好的话先修，再做 R3。
- 图片的按钮排在 [picture-tools.md](picture-tools.md)，先做（`ui/picturebar.ts`）。R2 用同一个样子和同一段代码，只是换成翻页的按钮；放在页的下面，因为翻页时手要在同一个地方。

## 9. 这次不做

- 在页上选字、复制、搜索、画重点、写字：先用 Open in Obsidian。选字可以以后加一层，不用改前面的。
- 点 PDF 里的链接和目录。
- 把一页拆出来当一张图片放在 space 上。
- 阅读进度、书单、EPUB：是另一个计划（Reading Log），不在这里。Forma 只让它读得到页数（第 6 节）。

## 10. R1 做好的（2026-12-26）

代码：`src/attach/pdfpages.ts`（唯一碰 PDF.js 的地方）、`src/obsidian/pdf.ts`（向 Obsidian 要 PDF.js）、`core/platform.ts` 的 `pdf`。还没有画面用它，所以装了也看不出不同。

**R2 怎么用：** 整个插件只做一个 `PdfPages`（上限是这台设备的，不是每个标签页的），`source` 用 `obsidianPdf(loadPdfJs, () => document.baseURI)`。每个显示 PDF 的位置拿一个 `place(told)`：

- 每次画的时候说 `want({ path, stamp, bytes, page, sharp })`，看不见时说 `want(null)`。没有变化时再问一次不花钱。`stamp` 用修改时间，文件变了就重读。
- 得到 `{ picture, page, pages, size, trouble }`。翻页时，新的一页画好以前 `picture` 还是旧的那页（看它自己的 `page`），画面不会闪。`trouble` 有值就画卡片，`troubleText` 是那一句原因。
- 有新东西时叫 `told`，再问一次就好。
- `read` 要给它**自己的一份**内容，PDF.js 会把那块内存拿走。Obsidian 的 `readBytes` 每次都是新的；朋友的网页（`share/shown.ts`）不是，要先复制。

**写之前先想到的，都有测试：**

| 会出什么事 | 怎么办 |
|---|---|
| 中文 PDF 没有内嵌字体：不给 PDF.js 字表，字全部不见，也不报错 | 给它 Obsidian 自己带的字表（`/lib/pdfjs/` 里的 cmaps、standard_fonts、wasm）。电脑版里有这个文件夹（别的插件作者写的）；手机上有没有没人说，R2 发布后要看 |
| 有些扫描是 JPEG 2000 或 JBIG2，新版 PDF.js 要另外的解码文件 | 同一个文件夹给它；JPEG 2000 测过 |
| 主窗口最小化、space 开在另一个窗口：PDF.js 等主窗口的下一帧，永远不画 | 先看主窗口有没有在画；没有就用印刷的画法，不用等 |
| 手机睡着时读到一半，醒来像是 “太慢” | 太慢先再试一次，第二次才说 |
| 同步到一半的 PDF 是坏的 | 坏的只记在那一版，文件变了就重读 |
| 连按 `›` | 中间几页不画，直接画最后那页 |
| iPhone 的浏览器引擎（WebKit）交给 PDF.js 的第一张 JPEG 是空白的，扫描的第一页就是白的 | 在苹果的引擎上叫 PDF.js 自己解 JPEG（慢一点）；别的设备照旧。CI 的 WebKit 测过，真的 iPhone 还没有 |
| 窗口没有在画的时候用印刷的画法画的页 | 窗口回来以后照平常的画法再画一次 |
| 某一页坏了，或太重画不出来 | 只有那一页说看不到，别的页照样能翻 |
| 上一份 PDF 还没关完，下一份就要开，手机上两份大的同时在内存里 | 等它关完，最多等 1 秒 |

**自己定的小事（Deviations）：** (1) 第 5 节的图片总量按解开后的像素算（一页 800 px 约 3.6 MB），不是 JPEG 的大小，因为手机吃紧的是前者；手机约留 16 页，电脑约 55 页。(2) 画面上同时看得到的页比上限还多时，照样全部画出来，只是不换清楚的，免得有几页一直空白。(3) “几秒没翻页” 是 5 秒；打开或画一页超过 30 秒算太慢；可能会好的问题 1 分钟后再问才重试。(4) 一页最长 8192 px（手机的画布更长会失败），很长的长条会比 800 px 窄。(5) 没有内嵌字表时中文是空白，分辨不出来，所以不会变回卡片。

**测试：** `attach/pdfpages.test.ts`（假的 PDF.js：开几份、什么时候关、内存、出错）和 `smoke/pdf-pages.mjs`（真的 PDF.js 6.5，文件在 `smoke/pdf/`，都是编的）。同一套用 3.11 和 5.3 跑过，结果一样：`PDFJS=<那一版的文件夹>`。`pdfjs-dist` 只给测试用，不进插件；R5 会用它。

## 11. R2 做好的（2026-12-26）

space 上自由放的 PDF：右键（手机 ⋮）→ **Show pages** 变成一页；选中后下面有 `‹ 3 / 12 ›`；Page Up / Page Down 翻页；按页数打数字跳页；拖角（手机拖右边圆点）改大小；**Show as card**、**Start at this page**；Open in Obsidian 开在同一页；手机点空白处有 **Add files…**。全屏是 R3，note box 和 Node 里是 R4。

代码：`attach/pdfline.ts`（那一行怎么读、怎么写）、`attach/pdfmemory.ts`（这台设备停在哪一页）、`attach/pdfreads.ts`（给 Reading Log 的 `api`）、`space/objects/pdfspots.ts`（页画在哪、什么时候向 `PdfPages` 要图）、`screen/pdfbar.ts` 和 `ui/pagebar.ts`（按钮条）。`main.ts` 做唯一的 `PdfPages`。测试：三个 `*.test.ts` 和 `smoke/pdf-screen.mjs`（电脑和手机，真的 PDF.js）。

**Deviations（都选保守的做法）：**

1. 按钮条没有全屏按钮（R3 才做）；双击和手机再点一下仍在 Obsidian 打开。
2. 打不开的 PDF（有密码、坏了、太大）照卡片的大小画卡片，第二行写原因。只有某一页坏了，这份仍是页，只有那一页写看不到。
3. `api` 只记翻页。全屏算读（第 6 节）等 R3 有全屏时加上。Show pages 和 Open in Obsidian 不记。
4. 没有 PDF.js 的地方（网页版、朋友打开的分享链接）画卡片。
5. **Add files…** 只加在手机点空白处；电脑照旧拖进来或 Ctrl+V。

**还没在真机上看过的**（第 8 节）：翻一页多久、没有内嵌字体的中文、很长的和好几份 PDF。

## 12. R3 做好的（2026-12-26）

看得到页的 PDF 可以全屏读：按钮条最右边的 ⤢，或双击那一页（手机：再点一下）。上面是名字、Open in Obsidian、✕，下面是 `‹ 3 / 12 ›`。

| | 电脑 | 手机 |
|---|---|---|
| 页有多宽 | 最宽 900 px，比画面高就往下滚 | 和画面一样宽 |
| 翻页 | `‹` `›`、左右方向键、Page Up / Down、滚轮在页底再滚一下（往回：在页顶往上滚，停在上一页的底） | 左右滑 |
| 放大 | Ctrl + 滚轮（触控板两指也是），放大后拖着看 | 两指，放大后拖着看；放大时滑动不翻页 |
| 关掉 | Esc 或 ✕ | ✕，或在页顶往下滑 |

- 开全屏和翻页都算读（第 6 节的 `api`），停在哪一页，关掉后 space 上的那一页就在哪一页。文件不变。
- 画得清楚（1600 px），排在 space 上那些页前面画。
- 一页画好后要做成 JPEG，忙的时候 Chromium 做清楚的那张可以花上 10 秒（CI 上看到的）。超过 0.5 秒就不让它挡着全屏正要看的下一页（`attach/pdfpages.ts`，最多多开一页，PDF 还是那一份）。space 上的页照旧排队。
- 代码：`ui/pdfview.ts`（画面）、`ui/readlayout.ts`（页放在哪、什么时候翻，只计算）、`ui/fingers.ts`（和图片全屏共用的手指计算）、`space/objects/pdfspots.ts` 的 `book`。R4 的 note box 和 Node 用同一个 `Reading` 打开。
- 测试：`ui/readlayout.test.ts`、`ui/fingers.test.ts`，`smoke/pdf-screen.mjs` 里四个 “PDF full screen” 部分（真的鼠标和触控）。

**Deviations（都选保守的做法）：**

1. 电脑的页最宽 900 px（照上面的图），鼠标拖只移动，不翻页。
2. 电脑多给了 Ctrl + 滚轮放大（第 2 节只写了手机两指）。
3. 翻到新的一页，回到没放大的样子。
4. 往下滑只有在页顶、没放大时才关掉。
5. Android 的返回键没有接管（图片全屏也没有）。
6. 放得很大（超过约 2 倍）字会有点糊：只有 800 和 1600 两种清楚程度（第 5 节）。

**还没在真机上看过的：** 手机上的滑动和两指，Obsidian 的侧栏手势会不会抢走左右滑；中文、扫描、很长的 PDF。

## 13. R4 做好的（2026-12-26）

写在 note box 和 Node 里的 PDF（`![[a.pdf]]` 独占一行）也能 **Show pages** 了。文件里只改那一行（加上大小，和自由的页一样），没有新字段。

| | 电脑 | 手机 |
|---|---|---|
| Show pages | 在 PDF 上右键 | 选中后 ⋮；或在 note 页里长按那张卡片 |
| 翻页 | 选中 box / Node，下面的按钮条；Page Up / Down | 地图上一样；note 页里每一页下面自带按钮条 |
| 全屏 | ⤢，或在页上双击 | 地图上：选中后再点一下页；note 页里：点一下页 |
| Show as card、Start at this page、Open in Obsidian | 在页上右键 | ⋮，或在 note 页里长按那一页 |

- 页宽最多 300 px，box 窄就跟着窄。同一篇里有几份 PDF，按钮条管最后按过的那一份；同一份写两次，各记各的页。
- 打字时页还在原位、同样大小，不会跳。
- 看板卡片、Sprint box、Quick capture、悬停预览、网页版和朋友看的页面，仍然是卡片。
- 代码：`screen/pdfnotes.ts`（哪一页、按钮条、菜单）、`note/pdflines.ts`（改哪一行，只计算），画面还是 `space/objects/pdfspots.ts`。
- 测试：`note/pdflines.test.ts`；`smoke/pdf-screen.mjs` 的 “PDF pages in …” 三部分（note box、Node、手机 note 页）。

**Deviations（都选保守的做法）：**

1. 在页上单击只选中 box / Node，不开始打字；双击是全屏（要打字就点页外面的字，或用 F2）。
2. note box 和 Node 里的页不能单独拖大小（那里的图片拖角是另一套，这次不接）。
3. PDF 后来打不开了（换成有密码的、坏的），页的位置写出原因，大小不变，不自动变回卡片。
4. 在有两份以上 PDF 的 box 上右键 PDF 外面的地方，不给 PDF 菜单（不知道指哪一份）。

**还没在真机上看过的：** iPhone 上页在地图里的位置（自动测试的 iPhone 引擎只跑 note 页那部分）。

## 14. R5 做好的（2026-12-26）

网页版（`web/`）里的 PDF 也能 **Show pages**、翻页、全屏了，和插件里一样。页面旁边多一个 `pdfjs/` 文件夹（`web/build.mjs` 放进去），第一次要画某一页时才下载：PDF.js 本身压缩后约 0.55 MB；中文字表、标准字体、扫描的解码文件（磁盘上共约 4 MB）是哪份 PDF 用到才取哪个。只有卡片时什么都不下载。

- 用的是 `pdfjs-dist` 给旧浏览器的那一版（`legacy/`），版本和插件测试用的一样。不带它跑 PDF 里脚本的那部分。
- 下载到一半没信号：PDF.js 自己不会再试，字表没到时还会照样画出一页缺字的。所以网页版自己下载：PDF.js 和它的 worker 没到齐就当作没载入（那一页写看不到，过一分钟再问才重试，PDF.js 换一个地址）；字表、字体、解码文件没到就一直再要（每 2 秒一次，只要那份 PDF 还开着），画那一页超过 30 秒算太慢，PDF 关掉，以后重画，不会留下缺字的图。整页只载入一次 PDF.js，换文件夹不重下。
- 代码：`web/pdfjs.ts`（向页面旁边要 PDF.js）、`web/pdf-files.mjs`（放哪些文件）、`web/shell.ts`（每个打开的文件夹一个 `PdfPages`）。插件的代码没改。测试：`web/pdfjs.test.ts` 和 `smoke/web.mjs` 的两个 “web PDF pages” 部分（电脑和手机，真的鼠标和触控）。

**Deviations（都选保守的做法）：**

1. 朋友打开的分享链接还是卡片：这一步只做网页版。
2. 网页版没有 Obsidian，菜单和全屏里的 Open in Obsidian 还在，按了只提示打不开（网页版别的文件本来就这样）。
3. 手机的返回键不会关掉 PDF 全屏（插件里也一样，第 12 节），按 ✕。
4. 网页版超过 80 MB 的文件本来就不载入，PDF 也一样。

**还没在真机上看过的：** 手机浏览器上翻一页多久、没有内嵌字体的中文。网页版要主人开了部署才看得到（Vercel 自动部署已关）。

## 来源

[Obsidian loadPdfJs](https://docs.obsidian.md/Reference/TypeScript+API/loadPdfJs) · [Linux 上 PDF 空白](https://forum.obsidian.md/t/pdf-viewer-fails-when-app-pdf-url-is-cross-origin-under-electron-39-8-10-cors-enforcement/114368) · [手机上 PDF 太多会关掉](https://forum.obsidian.md/t/mobile-settings-option-to-stop-auto-rendering-inline-pdfs-and-only-render-on-click/66383) · [Canvas 里 PDF 字糊](https://forum.obsidian.md/t/canvas-improve-pdf-files-rendering-quality/50461) · [手机上中文日文字不见（别的插件）](https://github.com/Joost-8/FineNotes/issues/49) · [Obsidian 的 `/lib/pdfjs/`（ZotLit）](https://github.com/aidenlx/zotlit-repo/pull/1854) · [PDF.js 的旧漏洞](https://github.com/advisories/GHSA-wgrm-67xf-hhpq) · [Miro 各翻各的](https://community.miro.com/ask-the-community-45/resolved-multipage-pdf-indepedent-paging-per-user-8437) · [Miro 拆页变慢](https://community.miro.com/ideas/pdf-extract-pages-feature-improve-miro-performance-10955) · [OneNote 打印件](https://support.microsoft.com/en-us/oneNote/onenote-for-mac-help-and-learning/insert-pdf-printouts-into-notes-in-onenote-for-mac) · [Heptabase PDF](https://wiki.heptabase.com/pdf-annotation)。Obsidian 和 Miro 的几条是论坛帖子，有的是 2022 – 2023 年的，现在可能已经不同。
