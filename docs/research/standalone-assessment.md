> 收进仓库：2026-12-16。原来是项目文件 `standalone/forma-standalone-assessment.md`（2026-12-15 写）。写完以后的进展：这里建议的 S1 到 S7 已经全部合并，还碰 Obsidian 的文件只剩 7 个，见 [architecture-routes.md](architecture-routes.md) 第 1 节。下面是原文，没有改。

# Forma 能不能脱离 Obsidian 做成独立 App？（只读评估）

状态：2026-12-15，只读评估，没有改代码，没有 PR。基于 `wander-yd/forma` main @ d79f99d（0.4.31）；已核对新的公开仓库 `wander-yd/forma-new` 0.4.32（410d879），和 Obsidian 有关的代码完全一样。

## 结论一句话

大部分代码已经和 Obsidian 无关。插件约 28,500 行 TypeScript，真正碰 Obsidian 的只有约 21 个文件（约 4,600 行，其中一半是 `view.ts` 一个文件）。之前的重构没有把"独立 App"当目标，但它顺带做对了很多：`core/files.ts` 的文件接口、Daywheel 的 `DaywheelPlatform` 接口、以及测试里"能用 Obsidian 的文件名单只许变短"的规则（`src/boundaries.test.ts` 的 `OBSIDIAN_RUNTIME`）。

估计：先做约 7 个小 PR 把 Obsidian 包成一层"平台接口"（插件照常用，用户看不到变化），再用 2 到 4 个 PR 做第一个独立外壳（建议先做网页版）。

## 1. 还绑着 Obsidian 的地方（按模块）

| 模块 | 文件 | 用到 Obsidian 的什么 |
|---|---|---|
| `main.ts`（217 行） | 1 | 插件入口：注册视图和 `.forma`/`.xmind` 文件类型、10 个命令、2 个左侧按钮、文件右键菜单、设置保存（loadData/saveData）、新建文件放哪个文件夹、打开标签页 |
| `view.ts`（1,302 行） | 1 | 地图外壳 `FileView`：打开/保存文件（onLoadFile、vault 读写）、12 个 DOM 事件注册、按键 `Scope`、`Menu` 右键菜单 2 处、`Notice` 提示 8 处、手机判断 `Platform.isMobile` 14 处、3 个对话框、监听 vault 图片增删改名、主题变化（css-change）、打开笔记链接（openLinkText、getLeaf） |
| `obsidian/`（11 个，949 行） | 10 | 这是故意放 Obsidian 代码的地方：vault 文件读写（files.ts）、图片地址（pictures.ts，getResourcePath）、附件保存（attach.ts）、笔记链接和搜索（links.ts，metadataCache）、快速记录（capture.ts、capturepanel.ts）、Daywheel 外壳（daywheel.ts）、4 个对话框（Sprint、结束 Sprint、大文件确认、剪贴板调试） |
| `mapview/` | 5 / 15 | `Notice` 提示（clipboard、attachtool）、`setIcon` 图标（clipboard、ui）、`Platform` 手机判断（toolbar）、选分支的 `SuggestModal`（branchmodal） |
| `planner/`（Daywheel） | 5 / 20 | settings.ts 是 Obsidian 设置页；app.ts、panel.ts、editors.ts 用 Obsidian 给网页元素加的小工具（createDiv、createEl、toggleClass、setText、empty，约 150 处），测试里已经有 fakedom.ts 代替 |
| `styles.css`（701 行） | 1 | 用了 40 个 Obsidian 主题颜色变量，共 294 处；深色/浅色跟着 Obsidian 主题走 |
| `viewmenu.ts` | 1 | 只用了 Menu 的类型，运行时不依赖 |

按"能力"数一遍（不含测试）：

| 能力 | 次数 | 文件数 |
|---|---|---|
| 读写文件（vault.*） | 33 | 12 |
| `this.app` 访问 | 76 | 9（含 main.ts） |
| 提示条 `new Notice` | 25 | 多处 |
| 图标 `setIcon` | 23 | 多处 |
| 手机判断 `Platform.isMobile` | 18 | 3 |
| DOM 事件 registerDomEvent | 13 | 2 |
| 命令 addCommand | 10 | 1 |
| 工作区/标签页 workspace.* | 22 | 4 |
| 链接索引 metadataCache | 7 | 4 |
| 菜单 `new Menu` | 4 | 2 |
| 对话框 Modal / SuggestModal | 6 个类 | 6 |

另外两件不是代码、但离开 Obsidian 就会少掉的东西：

- **同步**：现在手机和电脑之间靠 vault 同步（Obsidian Sync 或别的），独立 App 要自己解决。这是最大的产品问题，不是代码问题。
- **笔记链接**：`[[...]]` 链接现在指向整个 vault 的笔记。独立 App 里只能指向它自己那个文件夹里的 Forma 文件。

## 2. 已经和 Obsidian 无关的模块

| 模块 | 文件 | 行数 | 说明 |
|---|---|---|---|
| `core/` | 4 | 125 | 文件接口 `Files`、保存队列、撤销、ID |
| `space/` + `space/objects/` | 16 | 3,100 | 地图引擎：视口、手势、打字、拖动、连线、画图、空间对象注册 |
| `note/` | 28 | 5,560 | 笔记模型、Markdown、ProseMirror 编辑器、`[[`/`<!--` 语法 |
| `board/` | 9 | 1,375 | Kanban |
| `sprint/` | 8 | 913 | Sprint 规则和 Sprint 框 |
| `cards/`、`ui/`、`attach/` | 18 | 1,040 | 卡片绘制、触摸工具、附件计算 |
| `mapview/` 其余 10 个 | 10 | 约 2,800 | 笔记框、看板、Sprint 框的绘制 |
| `planner/` 其余 15 个 | 15 | 约 2,400 | Daywheel 的计算和存储（已有 `DaywheelPlatform` 接口） |
| 平铺模块 27 个 | 27 | 约 3,300 | 粘贴、拖放、选择、排版、`.forma` 文件格式（xmind.ts）、viewhost.ts |

文件格式 `.forma`（XMind 风格 zip）本身和 Obsidian 无关，独立 App 可以直接读写同一个文件，两边可以共用。

合计：约 24,000 行（约 85%）已经可以搬走不动。

## 3. "平台接口层"草图

思路：把现在 Daywheel 已有的 `DaywheelPlatform` 扩大成全 Forma 共用的一个接口，放在 `src/core/platform.ts`。Obsidian 版实现放在 `src/obsidian/`，以后独立版实现放在新的 `src/shell-web/`（或类似）。

```ts
interface FormaPlatform {
  files: Files & {                        // 已有 core/files.ts，再加：
    watch(path, onChange): () => void;    // 文件被外部改了（同步进来）
    list(folder): Promise<string[]>;      // 链接搜索、新建文件
    resourceUrl(path): string;            // 图片 <img src>
  };
  notice(message: string, ms?: number): void;
  icon(el: HTMLElement, name: string): void;          // Lucide 图标，独立版自带图标包
  isPhone: boolean;
  menu(items: MenuItem[], at: {x: number; y: number}): void;
  pick<T>(items: T[], label: (t: T) => string): Promise<T | null>;  // 代替 SuggestModal
  dialog(build: (el: HTMLElement, close: () => void) => void): void; // 代替 Modal
  openLink(path: string, anchor?: string, newTab?: boolean): void;
  settings: { get<T>(key: string): T | undefined; set(key: string, v: unknown): Promise<void> };
  commands: { add(id: string, name: string, run: () => void, keys?: string[]): void };
}
```

地图本身变成一个不认识 Obsidian 的 `MapScreen` 类：拿到一个容器元素、一个 `FormaPlatform`、一个文件路径，就能工作。Obsidian 的 `FileView` 只剩一层薄壳：在 onLoadFile 时创建 `MapScreen`，把 Obsidian 的事件转给它。

### 建议的小 PR 顺序（插件用户看不到变化）

| # | 内容 | 大小 | 模型 |
|---|---|---|---|
| S1 | 写 `core/platform.ts` 接口 + Obsidian 实现；Daywheel 改用它（它已经几乎是这样） | 小 | Sonnet high |
| S2 | `mapview/` 5 个文件改用 `platform.notice/icon/isPhone/pick`，白名单少 5 个 | 小 | Sonnet medium |
| S3 | 6 个对话框的内容改成普通网页对话框（`ui/dialog.ts`），Obsidian 版仍包在 Modal 里 | 中 | Sonnet high |
| S4 | 链接、图片、附件三个 Obsidian 类背后换成接口（links/pictures/attach） | 中 | Sonnet high |
| S5 | 拆 `view.ts`：`MapScreen`（与平台无关）+ Obsidian 薄壳 | 大，最难 | Opus high |
| S6 | `main.ts` 的命令和设置改成共用列表，外壳只负责注册 | 小 | Sonnet medium |
| S7 | `styles.css` 的 40 个主题变量给一份 Forma 自己的默认值（深浅两套），Obsidian 里仍用主题 | 小 | Sonnet medium |

Daywheel 的 createDiv 这类小工具不用改代码：独立版加一个约 50 行的小补丁（测试里的 fakedom.ts 就是现成例子）。

S1 到 S7 做完后，`OBSIDIAN_RUNTIME` 白名单应只剩 `src/obsidian/` 里的文件和 `view.ts` 的薄壳。这个测试已经存在，可以直接当"进度表"。

注意：之前的代码审查（mature-apps review）建议的 N4/N5（每个文件一份共享文档、外部改动时重新读取）也改 `view.ts`/`viewhost.ts`。如果要做，N4/N5 应该排在 S5 之前，S5 再把它们一起搬进 `MapScreen`，不要同时开工。

## 4. 可选的外壳

先说一个事实：Obsidian 自己在电脑上是 Electron（Chromium），在手机上是 Capacitor（系统自带的网页引擎）。所以 Forma 已经在这两种环境里跑过了。

| 外壳 | 优点 | 缺点 |
|---|---|---|
| **网页 / PWA** | 最便宜，代码几乎原样用；一个网址就能打开；手机可以"加到主屏幕" | 读写本机文件夹（showDirectoryPicker）只有 Chrome/Edge 电脑版支持，Safari 和 iPhone 不支持，只能存浏览器内部存储或一个个选文件；没有同步 |
| **Electron（电脑）** | 和 Obsidian 电脑版同一个引擎，最少意外；读写文件最简单 | 安装包大（100 MB 以上）；只有电脑 |
| **Tauri 2（电脑 + 手机）** | 安装包小（约 10 MB）；2.0 起也支持 iOS/Android；一套壳管所有平台 | 用系统自带网页引擎：Windows 是 Chromium 系，Mac/iPhone 是 WebKit，Linux 是 WebKitGTK，需要多测 WebKit（之前审查已发现 foreignObject 在 WebKit 上的规则问题）；要写一点 Rust |
| **Capacitor（手机）** | 和 Obsidian 手机版同一种做法；网页版直接打包成 App | 只管手机；上架要 Apple 开发者账号（每年 99 美元）和 Google（一次 25 美元）；文件访问要插件 |

建议路线：先做 **网页版（PWA）** 当试验：成本最低，可以验证 `MapScreen` 真的离开了 Obsidian，Chrome 电脑上可以直接打开本机的 `.forma` 文件。要正式发给手机再看 Tauri 2 或 Capacitor。

到那时要先决定的产品问题（现在不用决定）：同步怎么做（继续放在一个同步文件夹里，还是自己做账号和云端），以及独立 App 和 Obsidian 插件是否长期并存（同一个 `.forma` 文件两边都能开）。

## 来源

- 代码：`obsidian-plugin/src/boundaries.test.ts`（CALC 和 OBSIDIAN_RUNTIME 两个名单）、`src/core/files.ts`、`src/planner/platform.ts`、`src/view.ts`、`main.ts`
- [Tauri 2.0 Release Candidate（移动端支持）](https://v2.tauri.app/blog/tauri-2-0-0-release-candidate/)
- [Tauri 2.0 发布新闻](https://alternativeto.net/news/2024/10/tauri-2-0-enhances-cross-platform-app-development-with-mobile-support-and-improved-plugins)
- [caniuse: showDirectoryPicker](https://caniuse.com/mdn-api_window_showdirectorypicker)
- [WebKit bug 231706（File System Access）](https://bugs.webkit.org/show_bug.cgi?id=231706)
