# Handover：Xmind 风格思维导图 App（Flutter）

## 目标
做一个手感接近 Xmind（Android 版）的思维导图 app，再按用户自己的需要修改。用户最想改的是**复制粘贴的行为**（放在第 11 步）。
做法是自己重新实现，不修改 Xmind 本身。用 REA 研究过 Xmind APK 的工作方式，结论见 the XMind research notes (not published)。

## 用户的工作习惯
- 每一步开始前，先给一份**简短、具体、分步骤**的计划，用中文写。
- 用户说“dun do yet”就只给计划，不动手；说“开始第 N 步”才开始做。
- 每一步做完：跑 `flutter analyze` 和全部测试，在模拟器上试一遍并截图，然后 git commit。commit 只提交到本地，不 push。

## 进度
| 步骤 | 内容 | 状态 |
|---|---|---|
| 1 | 数据模型 `lib/model/mind_map.dart` | ✅ c7797ab |
| 2 | `.xmind` 读写 `lib/io/xmind_file.dart` | ✅ 35aa052，用户已在真的 Xmind 里打开确认 |
| 3 | 编辑命令和撤销/重做 `lib/editor/` | ✅ b05a5f1 |
| 4 | 自动布局 `lib/layout/` | ✅ 0299632 |
| 5 | 画布 `lib/canvas/` | ✅ 632ee1c，截图 `docs/screenshot-step5.png` |
| 6 | 双击编辑标题、键盘快捷键、方向键导航、选中主题保持可见、编辑按钮 | ✅ b277848，截图 `docs/screenshot-step6.png`、`docs/screenshot-step6-editing.png` |
| 7 | 长按拖动改变父级、多选（照 Xmind 的做法） | ✅ d331583，截图 `docs/screenshot-step7-*.png` |
| 8 | 键盘快捷键补全 | ✅ 用 REA 查到 Xmind 手机版真正的按键表（`EditorScreen.dispatchKeyEvent` + `o2` 里的表），见 the XMind research notes (not published) 的 “Hardware keyboard shortcuts”。缺的 4 个：全选 Ctrl+A、复制一份 Ctrl+D 第 11 步已有；取消全选就是 Esc（已有）；只删主题本身 Xmind 没有按键，不做。补了 Ctrl+/ 折叠。Xmind 还有缩放、Shift+方向键多选等按键，按第 12 步的决定留给 TypeScript 版 |
| 9 | 文件列表页：新建、打开、保存，文件存在本机 | ✅ 已在 POCO 手机上验证，截图 `docs/screenshot-step9-*.png` |
| 10 | 用 Android“打开方式”直接打开 `.xmind` | ✅ 已在 POCO 上验证（冷启动和 app 已开着两种），截图 `docs/screenshot-step10-open-with.png` |
| 11 | 复制粘贴：先照 Xmind 的做法，粘贴规则单独放一个文件，方便用户以后改 | ✅ 已在 POCO 上验证长按菜单、复制、粘贴，截图 `docs/screenshot-step11-*.png` |

## 第 6 步的结论
- 之前的 “isn't responding” 不是代码问题：模拟器 load 很高，加上 app 还在启动画面时就点了。等 load 降到 2 以下再启动，就一切正常。
- review 后修了三个 bug，每个都有测试：
  - 双击判断改用触摸事件的时间，不用帧时间（app 空闲时帧时间不更新）；
  - 编辑时软键盘弹出，不再重新 fit 整张图；
  - 缩放值只看 x 轴。`getMaxScaleOnAxis()` 会算上 z 轴，图缩小时它读出来是 1，导致编辑框的字变大。
- 文件拆分：方向键导航在 `lib/canvas/navigation.dart`，标题编辑框在 `lib/canvas/title_editor.dart`。画布叫编辑框打开用 `EditorState.requestEdit()` 和 `takePendingEdit()`。
- 还没做的小改进：只改选中时也会重新布局整张图。图大了以后可能会慢，到时再处理。

## 第 7 步的结论
- 做法来自 Xmind 的 JS，详见 the XMind research notes (not published) 的 “Long press, drag and multi-select” 一节。
- 长按 300 毫秒提起主题；放到主题中间 → 变成它的子主题；放到主题上下边缘（各 1/4）或旁边 → 插到兄弟之间；放到空白处 → 变成自由主题；放进自己的子孙 → 不动。所有选中的主题一起移动，一步撤销。
- 多选：底部栏最右边的按钮。开着时单击是加入或移出选中，不会进入编辑。
- 落点规则在 `lib/canvas/drag_drop.dart`，都是纯函数，测试在 `test/drag_drop_test.dart`。命令：`MoveTopic` 也能移动自由主题，新加了 `DetachTopic`，`Batch` 可以指定撤销/重做后的选中。
- 和 Xmind 不一样、还没做的：
  - 长按时 Xmind 会弹出菜单，我们还没有菜单；
  - 拖到屏幕边缘时不会自动滚动；
  - 长按前手指允许移动的距离用的是 Flutter 默认的 18 像素，Xmind 是 8 像素；
  - 移动后左右两边会按高度重新分配，所以别的分支可能会换边。Xmind 是否也这样，还没对比。

## 第 9 步的结论
- 首页是文件列表（`lib/files/file_list_page.dart`），文件存在 app 自己的文件夹：`getApplicationDocumentsDirectory()/maps`，安卓上是 `app_flutter/maps`，可用 `adb shell run-as com.personal.mindmap ls app_flutter/maps` 查看。新加依赖 `path_provider`。
- 文件读写在 `lib/files/map_library.dart`（`MapLibrary`：list / create / open / save / delete）。保存先写 `.tmp` 再改名，避免写到一半坏掉；同名时自动加 “ 2”“ 3”；文件名里的 `\/:*?"<>|` 换成 `_`。
- 编辑页移到 `lib/editor_page.dart`。自动保存：按返回、app 进后台（onPause/onDetach）时，有改动才存；右上角也有保存按钮。用 `EditorState.revision`（execute/undo/redo 都会加 1）判断有没有改动。
- `MindmapApp(sheet: ...)` 仍直接打开编辑页，旧测试不受影响；`MindmapApp(library: ...)` 可注入测试用文件夹。
- 只编辑第一个 sheet，其他 sheet 原样保存。多 sheet 切换以后再做。
- 还没做：重命名、搜索、排序选项、导入导出（第 10 步“打开方式”会涉及导入）。
- 测试 `test/file_list_test.dart`：widget 测试里真实的文件读写在 fake async 外面跑，要用里面的 `io()` 辅助函数（`runAsync` + `pump(50ms)` 交替，直到条件满足）；直接 `pumpAndSettle` 会被加载圈卡住。
- 手机上的画中画视频窗口会盖住右上角（包括保存按钮），截图前把顶部裁掉了。

## 第 10 步的结论
- 用户选了方案 A：别的 app 传来的文件**复制一份**进列表再编辑，从不写回原文件。
- `AndroidManifest.xml` 加了 VIEW 和 SEND 两个 intent-filter，类型：`application/vnd.xmind.workbook`、`application/x-xmind`、`application/zip`、`application/octet-stream`。手机的 MediaStore 把 `.xmind` 当成 `octet-stream`，所以后两个不能删。
- `MainActivity.kt` 用 `ContentResolver` 读出文件名和字节，经 MethodChannel `mindmap/open` 交给 Dart：冷启动时 Dart 调 `takePending`，app 已开着时 Kotlin 调 `opened`（走 `onNewIntent`）。
- Dart：`lib/files/incoming_files.dart`（测试里用 `FakeIncoming` 代替）；`MapLibrary.importBytes()` 先验证是不是 .xmind，坏文件不留任何东西；`FileListPage._import()` 关掉已开的编辑页（会触发保存），再打开新导入的。
- adb 测试方法：`adb push` 到 `/sdcard/Download`，发广播 `MEDIA_SCANNER_SCAN_FILE`，用 `content query --uri content://media/external/file --where "_display_name='x.xmind'"` 查 id，再 `am start -a android.intent.action.VIEW -t application/octet-stream -d content://media/external/file/<id> --grant-read-uri-permission -n com.personal.mindmap/.MainActivity`。测试完把文件删掉。
- 还没在手机上亲手从文件管理器或微信点开试过（adb 模拟的是同一个 intent）。

## 第 11 步的结论
- 规则都在 `lib/editor/paste_rules.dart`（纯函数，文件开头写了默认规则，用户以后改这里）：`copyTopics`、`materialize`（换新 id）、`pasteParent`、`floatingPastePosition`、`textToClip`、`clipToText`。Xmind 的做法见 the XMind research notes (not published) 的 “Copy and paste”。
- 默认照 Xmind：粘贴到每个选中主题下当最后的子主题并展开；没选中就变成自由主题；纯文本一行一个主题、不看缩进；复制一份放在原主题后面。和 Xmind 不同：选中根主题时粘贴到根主题下（Xmind 好像是放到最后一个分支下，没确认）。
- 剪贴板 `lib/editor/map_clipboard.dart`：系统剪贴板放纯文本大纲（Tab 缩进），完整内容存在内存里；系统剪贴板的文字没变就用内存里那份，所以 app 内粘贴会保留备注、标记、关系。
- 命令：`PasteTopics`、`AddRelationships`；`EditorState` 加了 `selectAll`、`copySelection`、`cutSelection`、`paste`、`duplicate`。都是一步撤销。
- 快捷键：Ctrl+A / C / X / V / D。
- 长按菜单：抬起时同时弹出（和 Xmind 一样），手指移动超过 8 像素就关掉变成拖动；点菜单外面只关菜单。菜单项：复制、剪切、粘贴、复制一份、删除、多选。根主题不能剪切、复制一份、删除。
- 没做到：长按前允许移动的距离还是 Flutter 默认的 18 像素，`LongPressGestureRecognizer` 不能改，要自己写手势识别器才行。
- 手机上没试“从别的 app 粘贴文字”：adb 没法直接往手机剪贴板放文字（要另装工具），只有单元测试覆盖。最好用户自己从备忘录复制几行试一次。
- 测试 `test/paste_test.dart`：用 `fakeClipboard()` 代替系统剪贴板；widget 测试里菜单可能盖住别的主题，点“菜单外面”要点空白处。

## 第 12 步：Obsidian 插件试验（TypeScript）
- **用户的决定：以后新功能做在 TypeScript 版（Obsidian 插件）。Flutter app 只修 bug，先继续用着。** Flutter 的规则和测试（布局、拖放、`paste_rules.dart`）当作移植的说明书。
- 代码在 `obsidian-plugin/`：`main.ts`（注册 `.xmind` 视图）、`src/xmind.ts`（用 fflate 读写 zip，JSON 原样保留，只改动过的字段）、`src/layout.ts`（简单的向右树，不是 Flutter 的平衡布局）、`src/view.ts`（SVG 画图、单指平移、双指缩放、双击改标题、保存）。
- 命令（在 `obsidian-plugin/` 里）：`npm run build` → `main.js`；`npm test`（往返保存不丢内容、布局不重叠；用 `../build/samples/new_sample.xmind`，先跑 `dart run tool/make_sample.dart`）；`npx tsc --noEmit`。npm 12 会挡 esbuild 的安装脚本，但 `@esbuild/win32-x64` 还是装上了，能用。
- 装到手机：`adb push main.js manifest.json "/sdcard/Documents/Obsidian/Test 1/.obsidian/plugins/xmind-trial/"`，用户在 Obsidian 里把插件关掉再打开就会载入新版。只用 **Test 1** 库，Synced Vault 不放测试文件。
- 手机上的坑：Obsidian 手机版听到左右滑动的 touch 事件会拉出两边面板。地图区要对 `touchstart`/`touchmove` 调 `stopPropagation()`，`touchmove` 再 `preventDefault()`（编辑框例外）。
- 用户试下来“感觉可以”。
- 第 12 步之后（插件编辑功能，照 Xmind 手机版做，截图在 `XMind screenshots (not published)`）：
  - `src/edit.ts`（有测试）：加子主题、加同级、删除、折叠、方向键、整张快照的撤销/重做。
  - 界面：撤销/重做在左上角（没东西可撤销时藏起来）；底部长条放加同级、加子主题，手机上抬 100px 避开 Obsidian 导航栏（它没有 CSS 变量），平板放右下；选中主题时上方有 Edit / Delete / ⋮（折叠）菜单，不超出屏幕；打字时键盘上方有 ＋ ↳ 和 ✓。
  - 键盘：Obsidian 会发 `keyboardDidShow/Hide`，并把视图缩到键盘上面；`visualViewport` 在 Obsidian 里不变，不能用。
  - 编辑中的主题保持可见：照 Xmind 的 reveal 规则（边距 max(20px,5%)，移最少；放不下就置中），选中、加主题、打字、键盘开关后 200ms 执行。
  - Enter：不能只看 Enter 的 `code`（手机 Gboard 的软键盘 Enter 也是 `code="Enter"`）。看到别的按键带 `code`（软键盘的都是空的）就认定在用实体键盘，这时 Enter 结束编辑，否则换行；Ctrl/Cmd+Enter 被 Obsidian keymap 拿走，用视图的 `Scope` 接住来换行；Shift+Enter 也换行。看到实体按键后，新编辑框用 `inputmode="none"`，手指点编辑框就恢复软键盘。
  - 编辑框字号最小 14px（Android 有最小字号，太小会一字一行）。
  - 测试设备：手机 `jbdqwonv9hx4jbxk`、平板 `AMABUN4C14G06378`，两台都直接 adb push，不靠 Syncthing。
  - 复制/剪切/粘贴/复制一份：`src/paste.ts`（照 Flutter `paste_rules.dart`，有测试）。系统剪贴板放纯文本，完整内容留在内存；Ctrl+C/X/V/D 走视图的 `Scope`。
  - 自由主题：`position` 是主题中心、以根主题中心为原点（REA 查过，见 the XMind research notes (not published)）。插件会画、能选中/编辑/加子主题/删除/复制；没选主题时粘贴成自由主题，放在最后点过的空白处（点两下空白处会出现 Paste）。和 Xmind 不同：自由主题的分支一律往右长；还没点过空白处时放在地图下面。
  - 2026-12-02 用户要在 Synced Vault 用插件：先把手机上 `Synced Vault/3 Resources/Xmind`（含 `.stversions`）备份到 `backups/synced-vault-2026-12-02/`（已加进 `.gitignore`），再把插件放进 `Synced Vault/.obsidian/plugins/xmind-trial/`。以后更新插件要推到这里。
  - 还没做：拖动（自由主题移动位置、拖动改父级）、左右两边的布局、多选、Xmind 的其他快捷键（缩放、Shift+方向键等，见 the XMind research notes (not published)）。

## Obsidian（第 12 步的计划）
- 用户的库在手机 `/sdcard/Documents/Obsidian/Synced Vault/3 Resources/xmind`。这个库会同步，**不要往里面放测试文件**。
- 约定的顺序：先做完第 11 步（复制粘贴），第 12 步用 TypeScript 做一个最小的 Obsidian 插件试验（在 Obsidian 里打开 .xmind、显示、改一个标题、保存），在手机上试手感，再决定以后新功能只做 TypeScript 版还是继续 Flutter。

## 环境（Windows）
- **重要：不要在 Claude app 里跑 `flutter pub add` / `flutter pub get`。** Claude 桌面版是打包的 Windows app，它跑的命令写进 `AppData\Local` 的东西会被重定向到 `AppData\Local\Packages\Claude_...\LocalCache\...`，只有 Claude 里的进程看得到。第 9 步在 Claude 里加 `path_provider` 后，用户自己的终端编正式版就报了一大堆 Flutter 内部的错（`Matrix4`、`ChangeNotifier` 找不到）。依赖要在用户自己的终端（或 Claude 的 Terminal 面板，它在打包环境外面）里装。
- 正式版：`& .	ooluild_release.ps1 -Install`（在项目文件夹里跑；会补 PATH、停 Gradle、pub get、编译、装到 POCO）。小米装 app 时手机上会弹确认框，没点就会报 `INSTALL_FAILED_USER_RESTRICTED`。正式版现在也用调试签名，可以直接覆盖装。
- 项目在本机的一个文件夹里，git 分支 `main`。
- Flutter 3.50.1 装在 `C:\src\flutter`。JDK 用 Android Studio 自带的（`JAVA_HOME = C:\Program Files\Android\Android Studio\jbr`）。
- **系统 PATH 是坏的**：Machine PATH 里没有 System32、PowerShell 和 Git，已经在 User PATH 里补上了。每条 shell 命令前要先加：
  `$env:Path=[Environment]::GetEnvironmentVariable('Path','User')+';'+[Environment]::GetEnvironmentVariable('Path','Machine')`
- **测试改用真手机**：POCO M5，adb 序号 `jbdqwonv9hx4jbxk`，Android 14，1080×2408。电脑只有 2 核和 8GB 内存，模拟器太慢（硬件加速 WHPX 是开着的，不是这个原因）。用 `flutter run -d jbdqwonv9hx4jbxk` 加热重载。小米手机要开“USB 安装”和“USB 调试（安全设置）”。
- 模拟器（备用）`Medium_Phone_API_35`，设备名 `emulator-5554`。
  - 启动方式：`& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Medium_Phone_API_35 -no-snapshot -no-boot-anim`（放后台运行）。**`emulator` 不在 PATH 里，要用完整路径。** 不加 `-no-snapshot` 的话，加载快照会崩溃。
  - 等开机和等 load 降下来时，每次只跑一条短命令（`getprop sys.boot_completed`、`uptime`），不要写会一直等下去的循环；`adb wait-for-device` 在设备不存在时会永远等。启动后等 load 降到 2 以下再装 app。
  - **adb 模拟双击**：一次 `input tap` 就要约 640 毫秒，比 350 毫秒的双击窗口还长。要让两次点击同时发出：`adb shell "input tap X Y & input tap X Y & wait"`。不一定每次都成功，失败了就再试一次。
  - **输入法**：Gboard 开着手写模式，第一次用 `adb shell input text` 时会弹出“Try out your stylus”教学页，点 Cancel 关掉就好。
  - **adb 模拟长按拖动**：`input swipe` 一按下就开始移动，触发不了长按。要分开发送：`adb shell "input motionevent DOWN X Y; sleep 0.4; input motionevent MOVE X2 Y2"`，截图后再 `input motionevent UP X2 Y2`。
  - 不要用 `getevent`，它会一直等下一个触摸事件，命令不会结束。
  - 截图：`adb shell screencap -p /sdcard/x.png` 再 `adb pull`。**不要**用 PowerShell 的 `>` 重定向保存，会把 PNG 写坏。
  - 安装和启动：`flutter build apk --debug`，再 `adb install -r build\app\outputs\flutter-apk\app-debug.apk`，再 `adb shell am start -n com.personal.mindmap/.MainActivity`。debug 版冷启动要 20～40 秒。
  - 屏幕坐标：1080×2400。
- 这个 Flutter 版本的 Material 库已经移到 `package:material_ui/material_ui.dart`，不要再 import `package:flutter/material.dart`。
- `dart format` 只对自己改过的文件跑，不要对整个 `lib` 跑，否则别的文件也会被重新排版。
- **编码陷阱**：不要用 PowerShell 的 `Get-Content` 和 `Set-Content` 批量改 `.dart` 文件，会把非 ASCII 字符（✎、🔗、·）弄坏。改文件用 Edit 工具。
- Windows 桌面版跑不了，因为缺 Visual Studio 的 C++ 组件。目前不需要。
- 有两个 adb：`C:\platform-tools` 和 Android SDK 里的，以后可能会冲突。

## 测试
- `flutter test`：
  - 用 30 个 Xmind 模板做往返读写、撤销、布局不重叠的测试。
  - 模板放在 `test/fixtures/`，**只在本地，已加进 .gitignore**，因为那是 Xmind 的文件。APK 也没有提交。
- 测试里模拟点击要用 `editing_test.dart` 的 `tapTopic`，它会给触摸事件加上时间。`tester.tapAt` 加的时间都是 0，会被当成双击。测试的屏幕像素比例是 1.0，跟手机不一样，跟缩放有关的问题要用小屏幕的测试或模拟器才发现得了。
- golden 图在 `test/goldens/`，画面改了以后用 `flutter test test/canvas_test.dart --update-goldens` 更新。
- `dart run tool/make_sample.dart [某个.xmind]`：生成测试文件，输出到 `build/samples/`。

## REA（逆向工具）
- 用的是 MCP server `rea`，配置在 `~/.claude.json`，直接用 node 启动全局安装的 rea-agents 6.7.0（没有用 npx，因为 npx 启动太慢会超时）。原来的配置备份在 `~/.claude.json.bak-rea`。
- 分析 APK 的 Java 层用 jadx：`C:\tools\jadx-mcp\jadx-headless-mcp-0.7.1-all.jar`（SHA-256 已核对）。已在 `~/.claude.json` 的 rea 设定里加上 `REA_JADX_MCP_JAR` 和 `JAVA_HOME`（Android Studio 的 jbr），改之前的备份是 `~/.claude.json.bak-jadx`。另外， Xmind 的编辑器是 WebView 里的 JS，在 APK 里的 `assets/composeResources/.../files/snowdance/`，用 REA 的 JS 分析工具就够了。
- 可以从 `Xmind-27.01.05467-261110-gp-release.apk`（在项目根目录，没有提交）重新解出这些 JS。

## 还没确定的细节（等以后和 Xmind 截图对比再调）
- 自由主题的 `position` 坐标，现在当成主题中心处理，不确定对不对。
- 间距、字号、颜色、连线弯曲的程度，都是估计值。
- 左边分支的顺序和根主题的大小，可能和 Xmind 不一样。

## Day Planner（Obsidian 插件，2026-12-04）

- 代码：`obsidian-plugin/src/planner/`（model / store / circle / gesture / editors / view），样式在 `obsidian-plugin/styles.css`。数据：vault 根目录 `planner/YYYY-MM-DD.json`。
- 打开：侧边栏时钟图标或命令 "Open day planner"。推到手机要带上 `styles.css`。
- Git Bash 里 adb 路径要 `MSYS_NO_PATHCONV=1`。手机 Obsidian 的 webview 能远程调试：`adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>`，再用 CDP `Runtime.evaluate`。
- 偏差和测试记录：`docs/planner-deviations.md`。
