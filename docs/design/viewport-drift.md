# Forma space 飘移审查

> Links to `wander-yd/forma` and PR numbers up to #166 point to an earlier private repository and do not open for others. They are history.

**待审阅 · 2026-12-13 · 0.4.1 · [7efa532](https://github.com/wander-yd/forma/commit/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4)**　范围为 Obsidian 插件。仅设计，未修改代码。

**剪切整个笔记框和删除浮动导图共用同一条跳转路径。** 操作把选中项交给中央节点，200 ms 后，程序为显示它而平移整个画面。中央节点已在可视区内时，跳转可能完全看不出来。另有两种局部位移，即笔记尺寸变化和旧对象缺少坐标。

## 位移从哪里来

屏幕位置 = 空间坐标 × 缩放比例 + 画面偏移。[render](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L803-L857) 每次重排，但[中央节点中心始终在原点](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/layout.ts#L225-L284)，有坐标的浮动导图按各自中心定位。导图内部的分支可以正常重排。

| 操作 | 0.4.1 的行为 |
|---|---|
| Delete、混选删除、整框 Ctrl+X | [删除浮动对象](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/edit.ts#L79-L88)返回父节点。[Delete](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L1995-L2003) 仅在全为笔记时保留画面。[剪切](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/mapview/clipboard.ts#L115-L131)用副本推算下一选中项，再剪切原件。两者都可经 [change](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L1964-L1982) → [reveal](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L552-L600) 改写偏移。编辑框内剪切文字走编辑器。 |
| 编辑、清空、关闭 | [桌面长笔记](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L1848-L1918)跟随光标，预览固定左上角，保存时重算中心。清空、关闭已受保护。手机纯文本编辑器仍按整框计算，超高时会居中。键盘开合也会请求显示选中项。 |
| 粘贴、附件、宽度 | [追加文本](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/note/convert.ts#L177-L185)、[追加附件](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/mapview/attachtool.ts#L124-L135)和[重置宽度](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/edit.ts#L207-L213)未补偿尺寸变化，左上角会动。[拖宽](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L1537-L1565)已补偿，提交后仍可平移。空白处粘贴、改粘贴方式、转换会给新对象排位并可能跟随选中项。 |
| 撤销、重做及其他编辑 | [恢复历史](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L2005-L2022)后主动显示恢复的选中项。新增、改标题、折叠、复制副本、移动分支也默认跟随。快速记录、状态和优先级跳过新请求，但旧计时器仍能读取新选中项。 |
| 重绘、容器和手势 | [容器变化](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L324-L355)在用户尚未移动时可重新[适配全图](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/view.ts#L972-L984)。图片和主题刷新只请求重绘。平移、缩放和拖至边缘会直接改视口。[缺少位置的旧对象](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/layout.ts#L262-L291)用数组序号定位，删除前一项会使其上移 60 个空间单位。 |

## 验证结果与统一修法

从该版本提取编辑、布局、历史和视口函数，在内存中模拟计时器、文字测量及界面。视口 1200 × 800，缩放 1.5 倍，中央节点 100 × 40。剪切笔记、删除浮动导图和混选删除后，偏移均从 `(-3600, -1650)` 跳至 `(135, 70)`，有坐标的参照物在空间中未动。仅删除笔记时偏移不变。向选中笔记追加一行后，偏移不变，笔记上移 9.1 个空间单位。以上为逻辑复现，未在 Obsidian 真机验证。

1. **选中与移动视口分开。** 去掉 `keepView` 同时控制两者的职责。内容变更和历史恢复默认不移动视口。保留原有选中规则。只有用户导航、手势、首次适配和光标被遮挡时才允许移动。光标只需移动到可见位置，手机也一样。
2. **取消过期跳转。** 延时请求记录目标、文件和编辑会话。发生新操作、切换文件或关闭编辑器时取消。回调再次核对目标。键盘收起后不追踪整个笔记框。
3. **固定笔记左上角。** 修改已有笔记前记下左上角，测量后统一用 [centreFor](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/src/layout.ts#L54-L64) 回算中心。复用现有文件格式。旧对象缺坐标时，在改变列表顺序前保留原落点。允许显式拖动、新对象避让和导图内部重排。

## 修复前先补回归测试

沿用[现有桌面测试](https://github.com/wander-yd/forma/blob/7efa5322b8d8efd7c7e61a12e62f38c62e3b66b4/obsidian-plugin/smoke/map.mjs#L1228-L1273)。中央节点分别放在屏内和屏外，记录操作前、操作后及 450 ms 后的偏移、缩放、参照物屏幕位置和笔记左上角。检查内容、选中项和剪贴板，防止操作没生效却通过测试。

- **先复现失败**　整框 Ctrl+X、删除浮动导图、混选、撤销及重做、200 ms 内切换选中项或手动平移、追加粘贴、附件、重置宽度、缺坐标对象。补测空白粘贴与改粘贴方式。
- **保留正常行为**　长笔记首行、清空、关闭、拖宽、文本剪切、方向键导航、触屏缩放、边缘拖动。桌面测 1× 和 1.5×，手机竖屏测键盘开合。视口应保持不变时，参照物屏幕误差小于 1 px。

本次止于设计审阅。编号列表转换和根节点选择留给 PR A。整框 Ctrl+X 归入飘移修复。
