# 图片按钮和裁剪

**状态（2026-12-24）：P1（电脑按钮排）、P2（裁剪的存法和显示）、P3（电脑的 Crop 按钮和裁剪框）P4（手机看大图下面的按钮和全屏裁剪）和 P5（自由图片和 Node 里的图）已做好。** 第 8 节的三个选择 Andrew 已回答；五步他已回 go。

P1 实做和设计的不同：Reset size 用右键菜单同一个图标；全屏前先结束打字（这样按键不会打进背后的笔记）；Take out 时如果 note box 还带着状态、标签之类的东西、而里面只有这张图，box 留着（空的），不连同这些一起删掉。

P2 实做和设计的不同：手机上看板和 Sprint 列表里的小缩略图仍显示整张图（和现在裁过的自由图片一样）；复制成纯文字给别的软件时不带记号；裁得很多的图从笔记拿出来再放回去，记下的整张大小可能差 1–2 px（之后不再变）；标准 Markdown 写法 `![](路径)` 不认记号。原来就裁过的自由图片，在看板卡片上和全屏时现在也只显示留下的那一块。

P3 实做和设计的不同（和几个设计没写到的小地方）：裁剪时点别处算 Done：点在这个 note box 上只结束裁剪（box 会缩小，避免点到别的位置），点别处照常起作用（例如点另一个 note box 会打开它）；滚轮照常移动和缩放画布；裁剪时打字、Delete 等按键都不起作用，只有 Enter 和 Esc。裁剪没按 Done 时笔记被别的原因关掉或改掉（另一台设备同步进来、后台粘贴完成），这次裁剪不写入。原来没写大小的图，裁完会写上当时看到的大小。裁剪框在 `ui/cropframe.ts`（P4 手机可以用同一个）。

P4 实做和设计的不同（和几个设计没写到的小地方）：安卓返回键还没接（笔记页本身现在也没接），取消用 Cancel 按钮（接了实体键盘时 Esc 也可以）。按钮只给 note box 的笔记页；Node 的笔记页里点图仍只是看大图（P5）。按 Reset size 后关掉大图，回到笔记页看到新大小。裁剪时笔记被别处改过（例如同步进来），Done 不写入并提示。裁剪屏在 `ui/cropscreen.ts`。

P5 实做和设计的不同（和几个设计没写到的小地方）：
- 做之前查过手机上原来怎样：自由图片和“图片 Node”第二次点打开大图；Node 标题里的图第一次点选中它，再慢点一次什么都不发生；Node 笔记页里点图只看大图。现在这几处打开大图时下面都有 Crop、Copy、Reset size；标题里的图用的就是“再点一次”。
- 电脑上自由图片和标题里的图，按钮排是 Crop、Full screen、Copy、Reset size、⋯（Open in Obsidian、Delete）。没有 Take out（本来就不在 note box 里；放进 note box 还在右键菜单）和 Show link（这两种图没有可改的链接行）。Node 笔记小窗里的图和 note box 一样，只是没有 Take out。
- 标题里的图只在没打字时有按钮（打字时显示的是符号，没有图）。
- 在画布上裁剪时，整张图盖在画布上面，别的东西不动；点别处算 Done，然后照常起作用。
- Node 笔记小窗里裁剪时小窗会长高；图太高就暂时缩小显示，让四个边都在小窗里。
- 手机上自由图片原来的 ⋮ › Crop（拖四条边）还在。
- 看板和 Sprint 卡片上的图点开全屏时仍没有按钮；安卓返回键仍没接。

一句话：点 note box 里的一张图，图上方出现一排按钮，可以裁剪；原图文件不变。

样子图是用真的 Forma 画面加上画的按钮做的（测试用的假 Obsidian，1:1），颜色和图标以实做为准。

## 1. 现在已经有什么

| 地方 | 现在 | 代码 |
| --- | --- | --- |
| note box 里的图（电脑） | 点一下图就进入打字并选中这张图；右边和右下角两个点改大小；Enter 显示链接行。没有按钮，不能裁剪 | `note/pm/picture-view.ts`、`attach/markup.ts` |
| Forma space 上的自由图片（电脑） | 拖四边短条直接裁剪（像 Canva，12-15 决定），拖角改大小 | `space/objects/files.ts`、`attach/free.ts` |
| 自由图片（手机） | 选中后 ⋮ › Crop，四边出大短条，按 Done 结束 | `space/objects/files.ts`（`startCrop`） |
| note box 里的图（手机） | 笔记页里点图看大图；打字时点图选中，一个点改大小 | `ui/pictureview.ts`、`mapview/notepage.ts` |
| Node 标题里的图 | 点选、拖角改大小；没有裁剪 | `space/titlepictures.ts` |
| 右键 Copy picture | 复制整张图（不管裁剪） | `viewclipboard.ts` |

**手机上已有的裁剪能不能共用：** 计算和记法能（`attach/free.ts` 的 `cropEdge`、`restoreCrop`：四边各裁掉几分之几，不动原文件；`cards/picturecard.ts` 已经会用网页方式画裁过的图）。把手不能：它们画在自由图片自己的 SVG 里，笔记是网页（HTML），要做一套新的裁剪框。新裁剪框做成独立组件，电脑的 note box 和手机都用它。

## 2. 别的软件怎么做

| 软件 | 做法 | 来源 |
| --- | --- | --- |
| OneNote（Windows，2025 年 9 月起的预览版开始有） | 选中图 › Picture Format › Crop，拖把手，Enter 或点外面完成；原图留着，可以再改 | [报道](https://tech.yahoo.com/apps/articles/microsoft-onenote-finally-tool-weve-134956034.html) |
| Google Docs | 点图出现按钮排，Crop，拖把手，Enter 或点外面完成；右键 Reset image 还原 | [帮助](https://support.google.com/docs/answer/4600160?hl=en) |
| Canva | 拖边直接裁，不用进模式 | [free-attachments.md](free-attachments.md) 的调查 |
| Obsidian | 自带不能裁剪 | [论坛](https://forum.obsidian.md/t/cropping-images-in-canvas/61023) |

## 3. 怎么用（电脑）

![按钮排](picture-tools/buttons.png)

点一下图（和现在一样就选中了），图上方出现一排按钮。按钮大小固定，不跟画布缩放；上面放不下（顶栏挡着）就放在图下面；按 Esc 或点别处就消失；拖动或改大小时暂时藏起来。

| 按钮 | 做什么 |
| --- | --- |
| Crop | 进入裁剪（第 4 节） |
| Full screen | 全屏看这张图（现在裁成什么样就看什么样） |
| Copy | 复制这张图（裁过就复制裁过的） |
| Reset size | 回到默认大小；裁剪不变 |
| Take out | 图从笔记里拿出来，变成 space 上的自由图片，放在 note box 右边（现在只能用鼠标拖出去）。note box 里只有这一张图时，就是现有的 Take out of note box：图原地不动，note box 没了，不会留下空框 |
| ⋯ | Show link、Open in Obsidian、Delete |

视频、PDF、其他文件卡片没有这排按钮；找不到文件的图只有 ⋯。

## 4. 裁剪（电脑）

按 Crop 再裁，像 OneNote 和手机现有的做法（Andrew 2026-12-24 选的）。

![裁剪中](picture-tools/crop-mode.png)

- 露出整张图，裁掉的部分变淡；四角和四边都能拖（角一次裁两边），最小留 24。
- ✓ Done（或 Enter、点外面）一次撤销；Cancel（或 Esc）不改；Whole picture 回到整张图。
- 裁完后留下的部分大小比例不变，note box 跟着变小，左上角不动，画面不跳。
- 已经裁过的图再裁时，note box 暂时变大露出整张。
- 没选：和自由图片一样拖边直接裁（笔记里“拖右边改大小”要让给裁剪）。

## 5. 手机（竖屏）

在笔记页里点图看大图（现在已有），下面加 Crop、Copy、Reset size；Crop 进入全屏裁剪框（Andrew 2026-12-24 选的）。

| 看大图 | 裁剪 |
| --- | --- |
| ![看大图](picture-tools/phone-view.png) | ![裁剪](picture-tools/phone-crop.png) |

- 把手的触摸区 44 px；两指仍可缩放看图（裁剪时不缩放，避免误拖）。
- 返回键等于 Cancel。
- 打字时的笔记页保持现在的样子（点图选中、改大小、长按移动），不出现按钮排；想裁先按完成。

## 6. 存法和代码（实现细节，按源码定）

**存法。** note box 里裁过的图，在那一行图后面加一个隐藏记号：

```
![[截图.png|420x263]]<!--crop:0.235,0.095,0.2,0.09-->
```

- 四个数是左、上、右、下各裁掉几分之几，和自由图片的 `formaFile.crop` 一样。没裁就没有记号，旧笔记一个字都不变。
- `|420x263` 记的是**整张图**在现在这个缩放下的大小，Forma 自己算出显示多大。好处：在 Obsidian 里打开（笔记是 `.md` 时）看到整张图、不变形；记号是 HTML 注释，Obsidian 不显示。
- 记号放在图后面，不放前面：一行以 `<!--` 开头时 Markdown 把整行当 HTML，图就不出来了。
- 自由图片和图片 Node 仍用 `formaFile.crop`，它们的 `|宽x高` 是**看到的那一块**（现有格式不变）。所以进出笔记时不能只换记号，大小也要换算：放进笔记时 宽 ÷ (1-左-右)、高 ÷ (1-上-下)；拿出来时乘回去。要有来回一次大小和裁剪都不变的测试。现在“裁过的图不能放进笔记”的限制可以去掉。

**代码。**

- `note/syntax/embed.ts`：`Embed` 多一个 `crop`，记号算作图片引用的一部分（整行和句中都是），所以没有地方会把记号当文字显示。
- 裁剪计算从 `attach/free.ts` 挪到单独的纯计算模块；`attach/size.ts` 和 `attach/markup.ts` 按裁剪画（沿用 `cards/picturecard.ts` 的画法），note box、笔记页、悬停窗口、Node 标题一起生效。
- `note/pm/convert.ts`、`schema.ts`：编辑器里的图片带 `crop`，写回原样。
- 按钮排：新的 `ui/picturebar.ts`（样子沿用选中文字的小格式栏 `fn-sel-bar`）；裁剪框：新的 `ui/cropframe.ts`，拖动用 `ui/resize-drag.ts`。
- 复制：`viewclipboard.ts`、`attach/copyout.ts` 按裁剪裁出 PNG（`pictureclip.ts` 已经会）。
- 笔记转导图、Turn into one node、拖进拖出（`attach/intonote.ts`）：记号和 `formaFile.crop` 互换。

## 7. 可能出错的地方（先查过）

| 风险 | 怎么办 |
| --- | --- |
| 别的设备是旧版 Forma：裁过的那行会显示成文字（不丢数据，但可能被改坏） | 发布后两台设备都先更新再用 |
| 裁剪**不是删除**：整张图仍在 vault 里、会同步，在 Obsidian 里打开看得到 | 写进发布说明。要遮住敏感内容请另外截图 |
| 裁剪后 note box 变小，画面跳动 | 左上角固定；冒烟测试加“视图不动” |
| 按钮排挡住上一行字，或跑到顶栏下面 | 浮在图上方，取消选中就消失；放不下时放下面 |
| 点图时想拖整个 note box | 拖动仍然移动 note box，只有原地点一下才选图（现在已是如此） |
| 一行里几张图并排 | 裁窄后后面的图补上来，按现有排版 |
| 表格里和句子中间的图 | note box 里现在就按文字显示，这次不变，没有按钮 |
| 动图 GIF、手机拍的带方向信息的照片 | 按浏览器显示的方向和比例裁，动图照样动 |
| 手机笔记页里，设过大小、比屏幕宽的图会超出右边（现有问题，测试环境看到，真机没验证） | 不在本设计里改；做 P4 时先在真机确认 |

## 8. Andrew 的决定（2026-12-24）

1. **电脑上 note box 里的图怎么裁剪：** 按 Crop 再裁。
2. **手机从哪里裁剪：** 全屏看图时，下面有 Crop。
3. **按钮和裁剪还要给哪些图：** 以后全部图都有。note box 先做，之后是自由图片和 Node 里的图；自由图片照样能拖边裁。

## 9. 分步做

每一步：先写会失败的测试，CI 全绿，`/code-review` 修完。发布由发布线程做。都等你回 go。

| 步 | 做什么 | 改 `.forma` 格式？ | 模型 / effort | 合并 |
| --- | --- | --- | --- | --- |
| P1 | 电脑按钮排：Full screen、Copy、Reset size、Take out、⋯ | 否 | Sonnet 5.6 high | 自动 |
| P2 | 裁剪的存法和显示：记号读写，所有地方按裁剪画和复制，和自由图片互换（还看不到新按钮） | **是**（笔记文字多一个记号） | Sonnet 5.6 high | 要你按合并 |
| P3 | 电脑的 Crop 和裁剪框 | 写 P2 定的记号 | Sonnet 5.6 high | 要你按合并 |
| P4 | 手机：看大图下面的按钮和全屏裁剪框（用 P3 做的裁剪框） | 同 P3 | Sonnet 5.6 high | 要你按合并 |
| P5 | 自由图片和 Node 里的图也有按钮排；Node 里的图能裁剪（手机上点这两种图现在怎样，做之前先查清楚） | Node 标题里用同一个记号 | Sonnet 5.6 high | 要你按合并 |

P1 和 P2 互不依赖；P3 等 P1 和 P2；P4 等 P3（两边用同一个裁剪框）。P3 做完就能在电脑上用，手机上裁过的图也照样显示。
