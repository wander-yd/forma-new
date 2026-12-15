# 安全保存和同步：每个文件一份文档（N3）

**状态（2026-12-15）：已决定，已写完。N4（每个文件一份文档，FS1-FS4）、N5（外面改了就重读、保存前先比较，FS5-FS11）和 N5b（两边都改了就合并、收 Syncthing 的冲突副本、冲突副本只读，§7、FS12、FS13、FS16）都写好了，见 §10。** Andrew 的选择：手机和电脑都改了同一张图时，**自动合并成一张图**（见 §7）。

> 以仓库里这份文件为准。来源：2026-12-15 和成熟插件（Excalidraw 插件、obsidian-kanban、tldraw）的对比评审里的发现 1、2（报告是项目文件，不在仓库里）；[架构](../architecture.md)；[代码架构](code-architecture.md)；独立 App 评估（同样是项目文件，见 §9）。

## 1. 为什么要做

现在的样子（读码确认，`main` 0.4.33）：

- 打开地图时 `view.ts` 的 `onLoadFile` 读一次文件，之后再也不看磁盘。没有任何地方监听 vault 的 `modify`。
- 每次改动，`view.ts` 的 `save()` 把整份文件写回去（`SaveQueue`，一次一个，不检查磁盘）。
- 同一个文件开在两个标签页（或一个弹出窗口），就是两个 `ViewHost`、两份文档、两个撤销记录、两条保存队列。谁后保存谁赢，另一边的改动没了。
- Quick capture 在地图没打开时直接读写文件（`capture.ts` 的 `captureToFile`），地图打开时走视图（`captureHere`）。
- Daywheel 已经做对了一半：`planner/store.ts` 记着“屏幕上的版本是从哪份文件来的”，保存前读磁盘，不一样就不写，重读，提示“请再改一次”（`planner/app.ts` 的 `clash`）。它还在标签页被切回来、App 回到前台时重读（`obsidian/daywheel.ts`）。

Andrew 用 **Syncthing** 在手机和电脑之间同步，有时用**弹出窗口**。Syncthing 的做法（[Syncthing 文档：Understanding Synchronization](https://docs.syncthing.net/users/syncing)，来源确认）：

- 从不直接写目标文件：先写临时文件 `.syncthing.<名字>.tmp`（Windows 上 `~syncthing~<名字>.tmp`），再整个换上去。所以 Forma 看到的是“整份文件被换了”，不会看到写了一半的文件。
- 两台设备在同步之前都改了同一个文件：**修改时间较早的那份被改名**成 `<名字>.sync-conflict-<日期>-<时间>-<设备>.<扩展名>`，留在同一个文件夹里，也会同步到其他设备。较晚的那份成为正式文件。Syncthing 不合并内容。

Obsidian 这边（推断，需要在设备上核实）：电脑上外面改了文件，vault 一般很快发出 `modify`。**Android 上有人报告打开着的笔记不会跟着外面的改动更新**（[Obsidian 论坛](https://forum.obsidian.md/t/obsidian-on-android-doesnt-pick-up-file-changes/63641)，没有官方答复）。所以本设计**不能只靠 `modify` 事件**。

结果：今天只要手机在 Forma 开着图的时候同步进来一份新的，Forma 下一次保存就把它盖掉。Syncthing 再把这份旧的同步回手机。改动安静地丢了。

## 2. 参考了什么

| 参考 | 做法 | 我们拿什么 |
|---|---|---|
| [obsidian-kanban](https://github.com/mgmeyers/obsidian-kanban/blob/5134c05ad9a7861f551cd15d57cf50db8394901a/src/StateManager.ts) `StateManager` | 插件里一个 `Map<TFile, StateManager>`；同一个文件的所有视图（含弹出窗口）注册到同一个管理器；最后一个视图关掉就删掉它；`onWindowMigrated` 时视图先注销再注册 | 整个结构照搬：每个文件一份，视图来来去去，文档不动 |
| [Excalidraw 插件保存设计文档](https://github.com/zsviczian/obsidian-excalidraw-plugin/blob/a5c98c10cba15d8c022b40444df03b0aa4107917/docs/Excalidraw%20Plugin%20File%20Persistence%20Lifecycle%20Design.md) §16、17、21、23、47-49 | 自己保存后的 `modify` 不能当成外面改的（§16，用定时器挡 2 秒）；外面改了先解析再替换，坏文件不能把画面弄坏（§21）；同一个文件开在几个视图时，重读不动画面位置（§23）；弹出窗口关闭时不要在旧窗口里长时间 await（§47-49） | 后三条照搬。第一条**不用定时器**，改成比内容：磁盘上的和我们最后写的一样，就是自己写的 |
| Forma 自己的 `planner/store.ts` | 保存前读磁盘，和“屏幕版本的来源”比较，不一样就不写 | 同一条规则用在地图上 |

## 3. 规则

每条规则一个编号，测试名带编号（`FS3: ...`），以后改的人能看到哪条规则被哪个测试守着。

**一个文件一份**

- **FS1** 同一个文件不管开在几个标签页、几个窗口（包括弹出窗口），内存里只有一份文档、一份撤销记录、一条保存队列。
- **FS2** 一个视图里的改动，其他打开同一个文件的视图马上画出来。每个视图自己的东西不共享：画面位置和缩放、选中、多选模式、正在打字的编辑框、手机的笔记页。
- **FS3** 撤销和重做按文件算，不按视图。在 A 标签页改，在 B 标签页按撤销，撤销的是这一步（和 Obsidian 的 Markdown 编辑器一样）。
- **FS4** 所有写 `.forma`/`.xmind` 的地方都经过这一份文档：地图视图、Quick capture（地图开着或没开）、以后的独立 App。没有第二条写文件的路。

**保存**

- **FS5** 保存前先读磁盘，和“我们最后知道的磁盘内容”比较（我们读进来的或我们写出去的那份字节）。一样才写。不一样就**不写**，走 FS9。
- **FS6** 写完以后，“我们最后知道的磁盘内容”就是刚写的这份字节。

**外面改了**

- **FS7** 认出自己的写入靠比内容，不靠时间：收到 `modify` 时读磁盘，和 FS6 记的字节一样就是自己写的，什么都不做。没有定时器。
- **FS8** 什么时候看磁盘：vault 的 `modify`/`create`/`rename` 到达这个路径时；视图被切回来时（`active-leaf-change`）；App 回到前台时（`visibilitychange`）；每次保存前（FS5）。后三个是为了 Android 上事件可能不来（§1）。
- **FS9** 磁盘上是别人的新版本：
  - 这边**没有**还没写进磁盘的改动 → 直接换成新版本（FS10）。
  - 这边**有**（保存被 FS5 拦下了，或者正在打字）→ 合并（§7）。
- **FS10** 换成新版本时：先完整解析新文件，解析失败就不换，画面保持，提示“文件读不了”，并且**不再保存**这张图直到文件能读（不能用旧版本盖掉别人写坏的文件，也不能丢掉自己的）。解析成功才替换。每个视图的画面位置和缩放不动、不自动缩放；选中里还存在的 Node 保持选中；撤销记录清空（旧的撤销步骤是基于旧文件的，撤销会盖掉别人的改动），清空了才提示一句“这张图在另一台设备上改过，已更新；之前的撤销记录没有了”。没有撤销记录可丢就不提示。
- **FS11** 正在打字时不打断：外面的新版本先记下来，等编辑框关掉（确认、Esc、点别处、切走）。打的字照常交上去，然后按 FS9 的“这边有改动”处理。打字的那个 Node 在别人那边被删了：合并（§7 的“一边删了，另一边改了”）留下它。N5 的退路（还没有合并时）里，打的字放进一个新的笔记框，放在原来的位置，不丢。

**Syncthing 的冲突副本**

- **FS12** Forma 认得 `<图名>.sync-conflict-*.forma`（和 `.xmind`）：打开一张图时看它旁边有没有，运行时有新的冲突副本出现时也看。有就按 §7 合并进正式文件。
- **FS13** 合并干净（没有同一处两边都改）→ 冲突副本移进 Obsidian 的回收站（按 Obsidian 的回收站设置，可以找回），提示一句。合并有冲突 → 冲突副本**留着**，提示里说哪几个 Node 用了另一边的，副本叫什么。
- **FS16** 冲突副本（Syncthing 的 `*.sync-conflict-*`，和 §7 里 Forma 自己写的 `<图名> (冲突 <日期> <时间>).forma`）打开时**只能看**：不建合并底稿、不找它自己的冲突副本、改动不保存，顶上一行字说“这是冲突副本”。不然在副本上改的东西会在 FS13 把它移进回收站时丢掉。怎么显示，N5b 定。

**窗口和平台**

- **FS14** 文档、保存队列、磁盘检查都不属于任何一个窗口：不碰 `window`、`document`，不用定时器（保存是一个接一个的 Promise，不需要；以后真要延时，由外面传进一个计时接口），不存窗口里的元素。弹出窗口关掉或标签页被拖到别的窗口，文档和正在进行的保存不受影响；关窗口时不等保存写完（Excalidraw §47）。
- **FS15** 文档只通过 `core/files.ts` 的文件接口和新加的“文件变化”接口碰文件，不 import `obsidian`（`boundaries.test.ts` 守着）。

## 4. 结构

```
            插件（main.ts）
                │ 一个 MapStores：路径 → MapStore
     ┌──────────┼───────────────┐
 标签页 A    弹出窗口里的 B     Quick capture
 XmindView   XmindView          （地图没开也用）
 ViewHost A  ViewHost B
 选中、画面   选中、画面
     └──────────┴──────┬────────┘
                   MapStore（每个文件一份）
         文档 · 撤销 · 保存队列 · 最后知道的磁盘字节
                       │
           Files + FileWatch（core/files.ts）
                       │
             obsidian/files.ts（vault）
```

- **`MapStore`**（新，`src/store/mapstore.ts`，不碰 Obsidian、不碰页面，加入 `CALC` 名单）：持有文档（`XmindDoc`）、撤销记录（今天在 `ViewHost` 里的 `History`）、保存队列、`known`（FS6 的字节）、本机存的最近几个版本（§7 的底稿）。对外：`doc`、`change(编辑)`（记一步撤销、通知所有视图、排队保存）、`undo`/`redo`、`attach(视图)`/`detach(视图)`、`check()`（FS8 的看磁盘）。视图通过一个小的事件接口收“文档变了”（来自另一个视图、撤销、外面的新版本），各自重画。
- **`MapStores`**（新，`src/store/registry.ts`）：插件级的一张表，按路径找。第一个视图打开时建，最后一个视图关掉、保存队列也空了才删（本机存的版本留着，见 §7）。vault 改名时改键。文件被删：关掉对应的 `MapStore`，视图照 Obsidian 的做法关掉。
- **`ViewHost`** 留在每个视图里，但不再拥有文档和撤销：`doc` 从 `MapStore` 读，编辑交给 `MapStore.change`，`selectedIds`、`multiMode`、`finishEditing` 留在 `ViewHost`。选中的 Node 被别的视图删了，下一次画的时候从选中里去掉。
- **`XmindView`**：`onLoadFile` 从 `MapStores` 拿（没有就建）；`onUnloadFile` 交上正在打的字、`detach`，不再自己 `await` 保存；`save()` 和 `SaveQueue` 从视图里移走。`containerEl.onWindowMigrated` 时 `detach` 再 `attach`，不重读文件（obsidian-kanban 的做法）。
- **Quick capture**：地图开着或没开，都通过 `MapStores` 拿到同一个 `MapStore`（没开就临时建一个，用完删）。`captureToFile` 不再自己读写。撤销 capture（`undoCapture`）变成 `MapStore` 上的一步撤销，或者保留“文件没变才撤销”的比较，N4 读码后决定。

## 5. 保存（FS5、FS6）

```
改动 → MapStore.change → 排队：
   读磁盘 ──和 known 一样──→ 写新字节 → known = 新字节
      │
      └─不一样（别人改了）→ 不写 → 合并（§7）
```

- 每次保存多读一次文件。`.forma` 是一个 zip，里面是几份 JSON（图片是 vault 里单独的文件），一般几十到几百 KB。比较的是整份字节；同一份文档每次压出来的字节可能不一样，但 `known` 存的是真正写出去的那份字节，所以不受影响。N5 量一下大图（2,000 个 Node）读一次要多久；太慢就先比 `stat` 的大小和修改时间，一样再跳过读字节。这是实现细节，N5 自己定。
- 读和写之间仍然有一个很短的窗口，Syncthing 可能正好在这时换文件。这个窗口关不掉（vault 没有“比较后再写”）。它被 FS7 兜住：我们写完以后收到的 `modify` 读出来不是我们写的字节，就按外面改了处理，下一次合并会把两边都留下。代价是 Syncthing 那边可能多出一份冲突副本，由 FS12 收进来。

## 6. 外面改了（FS7 到 FS11）

```
modify / 切回来 / 回到前台 / 保存前
        ↓
   读磁盘（排在保存队列后面，不和自己的保存抢）
        ↓
  和 known 一样？──是──→ 什么都不做（自己写的，或没变）
        ↓ 否
  能解析？──否──→ 保持画面，提示，暂停保存（FS10）
        ↓ 是
  这边有没写进去的改动，或正在打字？
     ├─否─→ 换成新版本，画面不动，known = 磁盘字节，这一版存进本机（FS10）
     └─是─→ 打字的先等关掉（FS11），然后合并（§7）
```

## 7. 两边都改了：合并（Andrew 2026-12-15 选的）

Andrew 的话：“自动合并成一张图”。两边的改动都留在同一张图里；同一个 Node 两边都改了，用后改的那边，另一边的留在副本里。

### 什么时候合并

1. Forma 开着图，保存被 FS5 拦下（或打字时新版本到了）：**我的** = 内存里的文档，**别人的** = 磁盘上的。“后改的”比时间：我的 = 这边最后一次改动的时间，别人的 = 磁盘文件的修改时间（Syncthing 会带上原设备的修改时间）；一样时算别人的。这时没有 Syncthing 的副本，所以有冲突时，输掉的那一边整份写成 Forma 自己的冲突副本 `<图名> (冲突 <日期> <时间>).forma`，放在同一个文件夹，提示里说名字（FS13 的“有冲突”）；没冲突就不写副本。
2. Syncthing 留下了冲突副本（FS12）：**正式文件**和**冲突副本**两份，比文件修改时间，晚的当“后改的”。

两种情况的**底稿**都按下面一节找。

### 底稿（base）是什么

三方合并需要“两边改之前**最后共有的**版本”。只用“最后从外面拿到的”不够：电脑加了 Node X 并保存，手机收到后删了 X，再传回来，这时如果底稿还是电脑加 X 之前的版本，合并会以为 X 是电脑新加的，把手机的删除撤掉。只用“最后知道的磁盘内容”也不对：Syncthing 把电脑刚写的那份改名成冲突副本后，底稿就等于电脑的版本，电脑的改动会被当成没改过而丢掉。

做法：**每次保存带一个保存编号。**

- 每次写文件，`forma.json` 里记一个新的随机编号，并把之前的编号接在后面，只留最近 20 个（`saves: [最新, 上一个, …]`）。从别的设备来的文件也带着它的编号链。旧版 Forma 不认识这一项，原样保留它（`writeMap` 不动已有的 `forma.json`），所以旧版写过的文件链是旧的：底稿可能找得太早，结果是多算一些冲突、多留副本，不会丢东西。两台设备都通过 BRAT 更新到 N5b 以后就没有这个问题。
- 每台设备把**自己写过的和从外面读到的**最近几个版本的字节，按编号存在本机（见下）。
- 合并时：在“别人的”编号链里，从新往旧找第一个本机存着字节的编号，那个版本就是底稿。上面 X 的例子里，手机的链里有电脑加 X 后那次保存的编号，底稿就是有 X 的那份，X 被正确删掉。冲突副本的例子里，两边的链在电脑那份分出去之前的编号处相遇。
- `.xmind` 文件不加 `forma.json`，没有编号链：底稿用“最后从外面拿到的版本”。找不到共有编号（这台设备从没见过这张图的那些版本）时退一步：只把另一边**新加的** Node 加进来，其他都用后改的那份，算有冲突，副本留着（FS13）。

本机存储：**不放进 vault**（Syncthing 也同步 `.obsidian` 文件夹，放进去就到处都是），用浏览器的 IndexedDB（每台设备、每个 vault 一份，能存字节，没有 `localStorage` 那种几 MB 的上限）。预算：每张图最近 5 个版本，最近 30 天打开过的图，总量超过 50 MB 时删最旧的。具体数字 N5b 量过再定。

### 按 Node 合并的规则

对每个 Node（按 id），对比底稿、我的、别人的：

| 情况 | 结果 |
|---|---|
| 只有一边改了某一项（标题、笔记、状态、优先级、折叠、宽度、位置、Sprint 等 Node 上的每一项；父 Node 和在兄弟里的位置也算一项） | 用改了的那边 |
| 两边把同一项改成一样 | 用它 |
| 两边把同一项改成不一样 | 用**后改的**那份文件的；记下来，FS13 提示，冲突副本留着 |
| 一边新加的 Node | 加上。它的父 Node 在合并结果里没了，就放到 Inbox（Quick capture 的分支） |
| 一边删了，另一边没动 | 删 |
| 一边删了，另一边改了它或在它下面加了东西（包括正在打字的那个，FS11） | **不删**（不丢东西），算冲突，提示 |
| 移动造成父子循环 | 用后改的那份的位置，算冲突 |

- 笔记框的文字是一整项：两边都改了同一个笔记，用后改的，另一边的在副本里。以后要按行合并再说（不在 N5b）。
- Node 以外的部分（图里的连线、Sprint 记录、`forma.json`、zip 里其他条目）按 id 或按名字同样处理。
- 合并完立刻保存（新的编号接在两条链共有的部分后面，别人链里的编号也并进来，这样下一次两边都找得到共有的版本）。撤销记录和 FS10 一样清空（撤销记录存的是整份文档，撤回去会把另一边的改动也撤掉），提示里说一句。
- 合并是纯计算（`src/store/merge.ts`，加入 `CALC`），输入三份文档，输出结果和冲突清单。测试用小的手写图，每一行表格一个测试。

## 8. 弹出窗口

Obsidian 的弹出窗口和主窗口共用同一个插件实例和同一份 JavaScript，所以 `MapStores` 天然只有一份（obsidian-kanban 就是这样）。要注意的只有 FS14：

- `MapStore` 不碰页面，也不用定时器（FS14），所以能留在 `CALC` 名单里。
- 视图被拖进或拖出弹出窗口（`onWindowMigrated`）：只是 `detach` 再 `attach`，文档、撤销、保存都不动。
- 弹出窗口关掉：视图交上打的字、`detach`，不等保存（保存在 `MapStore` 里继续）。

评审里另有约 80 处“弹出窗口里不安全”的写法（用了主窗口的 `document` 等），那是 N1 的 lint 修的，不在这里。

## 9. 给以后的平台接口留的口子

2026-12-15 的独立 App 评估（项目文件，不在仓库里）建议以后有一个 `FormaPlatform` 接口。这里只做一件事：`MapStore` 用到的文件能力全写在 `core/files.ts` 里，Obsidian 的实现在 `obsidian/files.ts`，以后独立 App 换一个实现就行。

```ts
// core/files.ts，新加（名字 N5 可以改）
interface FileWatch {
  /** 这个路径被外面改了、建了或换了：调用 onChange。返回取消函数。 */
  watch(path: string, onChange: () => void): () => void;
  /** 改名：旧路径 → 新路径。 */
  onRename(cb: (from: string, to: string) => void): () => void;
  /** 某个文件夹里出现了新文件（找 sync-conflict 副本用）。 */
  onCreate(cb: (path: string) => void): () => void;
}
interface DeviceState {   // 本机存储，不同步（存合并底稿用，§7）
  get(key: string): Promise<Uint8Array | null>;
  set(key: string, v: Uint8Array | null): Promise<void>;
}
```

“视图切回来”“App 回到前台”是视图的事，视图自己调 `MapStore.check()`，不进平台接口。平台接口的其他部分（菜单、提示、对话框……）这里不设计。

## 10. 分几步做

| 步 | 内容 | 用户看得到吗 | 模型 |
|---|---|---|---|
| N4 | `MapStore` + `MapStores`；文档、撤销、保存从 `ViewHost`/`XmindView` 移进去；两个视图共用；Quick capture 走它。**先写失败的测试**：同一个文件两个视图，各改一处，文件里两处都在（FS1、FS2）；在 A 改在 B 撤销（FS3）。不改保存规则 | 是：两个标签页现在一致。合并卡 | Opus 5.5 high |
| N5 | FS5 到 FS11、FS14：保存前比较、认出自己写的、外面改了重读、切回来和回到前台时检查、打字时等。两边都改了时，N5 先用**安全的退路**：换成别人的版本，把我的写成一份 Forma 自己的冲突副本，提示（不丢东西）。**先写失败的测试**（假的文件接口模拟 Syncthing 换文件）。合并前 Andrew 在两台设备上试一次 | 是。合并卡 | Opus 5.5 high；合并前可加一次 Fable 5.2 medium 只读审查 |
| N5b | §7 的合并：`merge.ts`、保存编号链和本机存的版本、FS12/FS13/FS16 收 Syncthing 的冲突副本，替换 N5 的退路 | 是。合并卡 | Opus 5.5 high |

N4、N5、N5b 和 N7 都改 `view.ts`、`viewhost.ts`：同一时间只有一个线程动它们。

### N4 做了什么（2026-12-15）

- `src/store/mapstore.ts`：`MapStore`（文档、撤销、通知其他视图、保存）和 `FileSaver`（一条保存队列，写的时候才看路径，所以改名以后写到新地方；文件被删了就不再写，不会把文件写回来）。
- `src/store/registry.ts`：`MapStores`，插件里一份（`main.ts`），按路径找。几个视图同时打开只读一次文件。最后一个人放手、保存也写完了才删；还在写的时候又打开，拿到的是同一份（不会读到磁盘上旧的那份）。vault 的 `rename`、`delete`（包括整个文件夹）由 `main.ts` 转给它。两个文件都在计算文件名单里，并且写进了 `boundaries.test.ts` 的“必须是计算文件”名单（FS14、FS15）。
- `ViewHost` 不再有自己的文档和撤销：`attach(store)`，编辑交给 `store.record` / `store.changed`。另一个视图改了：去掉已经被删的选中，重画。一个视图要改之前，其他视图先交上正在打的字（`settle`，算自己的一步撤销），这样撤销不会混在一起。`open(doc)` 留给测试用（自己一份，不连文件）。
- `XmindView`：`onLoadFile` 从 `MapStores` 拿，`onUnloadFile` 放手，不再等保存（FS14）。`save()` 和视图里的 `SaveQueue` 删了。`onWindowMigrated` 不用处理：`MapStore` 不碰窗口，视图换窗口时什么都不用做。
- Quick capture：地图开着时照旧通过视图（这个视图的一步撤销）；没开时通过 `MapStores` 拿同一份文档（`captureToFile`），提示里的 Undo 也一样（`undoCapture` 用 `uncapture`：只拿掉这一条，之后的 capture 留着；这一条被改过就不撤销）。以前没开时的 Undo 是“文件没变才把旧字节写回去”，现在和地图开着时一样。
- 测试：`src/store/mapstore.test.ts`（FS1-FS4、改名、删除、读不了、保存失败），smoke 的 `two tabs of one map (desktop)`（两个真的视图，真鼠标和键盘；在旧代码上失败）。

### N5 做了什么（2026-12-15）

- `FileSaver`（`src/store/mapstore.ts`）记着 `known`：最后从文件读到或写进去的字节。每次保存先读文件，和 `known` 一样才写（FS5、FS6）。检查（`check()`）和保存排在同一条队列里，不会互相插队。
- 认出自己写的靠比字节（FS7），没有定时器。vault 的 `modify`、`create`（`main.ts` → `MapStores.changedOutside`）、标签页切回来（`active-leaf-change`）、App 回到前台（`visibilitychange`）都会检查（FS8）。
- 外面的新版本，这边没有没保存的改动：直接换上，同一个文档对象，画面不动，还在的选中保留，撤销清空，有撤销可丢才提示（FS10）。
- 这边有没保存的改动（保存被拦下，或检查时后面还排着保存）：N5 的安全退路。文件保留别人的版本；我们的整份写成 `<图名> (conflict 2026-12-15 1312).forma`（同一分钟第二份加 ` 2`），画面换成别人的版本，提示里说副本名字。之前排着的保存作废（它们带的是旧图）。副本名用英文 `conflict`，因为插件界面是英文。N5b 用合并替换这条退路。
- 新文件读不了：画面不动，提示一次，读得了之前不保存（FS10）；这期间的改动在文件能读以后写进冲突副本。
- 正在打字：新版本先等着，打完（`finishEditing` 变成空）再检查，打的字按“这边有改动”处理，不丢（FS11）。
- 测试：`src/store/sync.test.ts`（假的文件接口模拟 Syncthing 换文件），smoke 的 `newer file from another device (desktop)`。

### N5b 做了什么（2026-12-15）

- 合并：`src/store/merge.ts` 的 `mergeMaps(底稿, 我的, 别人的, 后改的)`，纯计算，按 §7 的表格每个 Node 每一项三方比较；`src/store/merge.test.ts` 每条规则一个测试。两边在同一个地方各加了 Node：两个都留，各自在自己那边的位置（排在它后面那个 Node 的前面）。一边删了、另一边在它下面改了东西：整棵子树留下，只有最上面那个算冲突。没有底稿：后改的那份加上另一份才有的 Node（放在它那一列的最后），算冲突。
- 保存编号链：`src/store/saves.ts`。每次保存 `.forma` 时 `forma.json` 的 `saves` 前面加一个新的随机编号，最多 20 个；合并后两条链交替并在一起。`.xmind` 没有链。
- 本机存的版本：`src/obsidian/versions.ts`（`DeviceVersions`，IndexedDB，库名 `forma-versions-<vault 名>`，不在 vault 里）。每张图最近 5 个版本，30 天没动过的删掉，总共超过 50 MB 时从最旧的删。打不开 IndexedDB 就只存在内存里（这次打开期间有效）。存的是：打开时读到的、自己写的、从外面读到的。
- 底稿：两条链里都有、本机又存着的最新那个编号。没有的话：别人那份或最后读到的那份没有编号（`.xmind`、N5b 之前存的文件）就用最后从文件读到的版本；否则当作没有底稿。Syncthing 的冲突副本从不拿“最后读到的版本”当底稿（那是正式文件，不是两边共有的）。
- “后改的”：我的 = 这边最后一次改动的时间，别人的 = 文件的修改时间（`Files.modified`）；一样算别人的。Syncthing 冲突副本：副本的修改时间和正式文件（或这边的改动）比。
- N5 的退路换成合并：保存被拦下（或检查时后面还排着保存）就合并，画面换成合并后的图，马上写进文件，撤销清空，提示一句。有冲突时，输的那一边整份写成 `<图名> (conflict 2026-12-15 1312).forma`，提示里说哪几个 Node 和副本名字。排着的旧保存作废（它们的改动已经在合并后的图里，所以不算保存失败；Quick capture 撞上时也照常成功）。
- Syncthing 的冲突副本（FS12、FS13）：`<名字>.sync-conflict-<日期>-<时间>-<设备>.<扩展名>`。地图开着时 vault 的 `create` 到达就合并进去（`MapStores.changedOutside` → `FileSaver.takeIn`）；地图关着时，下次打开时看同一个文件夹（`Files.list`）。合并干净 → 副本进回收站（`Files.trash`：Obsidian 1.6.6 起按 Obsidian 的回收站设置，更早的版本进系统回收站），提示一句。有冲突 → 副本留着；如果是副本赢了，正式文件原来的版本另写一份 Forma 自己的冲突副本。
- 冲突副本只读（FS16）：Syncthing 的和 Forma 自己的副本打开时用 `ReadOnlySaver`，不保存，第一次改动时提示一次，地图顶上一行字 “This is a conflict copy. Changes here are not saved.”（`.forma-copy-bar`）。
- 测试：`src/store/sync.test.ts`（N5 的测试改成合并的结果，加了“后改的赢、另一边进副本”），`src/store/conflicts.test.ts`（编号链、用链找底稿：电脑加的 X 被手机删了就不会回来、没有共有底稿、Syncthing 冲突副本干净合并和有冲突、地图关着时留下的副本、只读）。smoke：`newer file from another device (desktop)` 改成合并，加了 Syncthing 副本合并；新的 `conflict copy opens read-only (desktop)`。

### 怎么在设备上试（N5、N5b）

1. 电脑开着图，手机上加一个 Node，等 Syncthing 同步：电脑上出现这个 Node，画面不跳，没有冲突副本。
2. 同样，但电脑上同时在打字：打完以后两边的都在。
3. 手机断网，两边都改（手机加 Node，电脑移动一个分支），手机联网：合并成一张图，Syncthing 的冲突副本进回收站，有提示。
6. 两边改同一个 Node 的标题（手机断网改，电脑改，手机联网）：留后改的那个，另一个在冲突副本里，提示里有 Node 名字；打开副本时顶上写着“conflict copy”，在里面改不会保存。
4. Android 上：Forma 开着图，电脑改了，切到别的 App 再切回来：手机上是新的。
5. 同一张图开在一个标签页和一个弹出窗口：两边一致，关掉弹出窗口不丢改动。

## 11. 不做的

- 不改 Node 的格式（不给每个 Node 加版本号或修改时间）。文件里只多一项：`forma.json` 的保存编号链（§7），旧版 Forma 能照常打开。
- 不做实时协作，不做按字合并笔记文字。
- Daywheel 不动：它已经有自己的保存前比较。以后可以和 `MapStore` 共用这一小段，不在这几步里。
- 不处理“同一个文件同时被 Obsidian 的 Markdown 视图打开”（`.forma` 是 zip，不会）。
