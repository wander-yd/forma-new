# Kanban PR 2 · MapHost 的状态归属与写入路径

> Links to `wander-yd/forma` and PR numbers up to #166 point to an earlier private repository and do not open for others. They are history.

[0.4.4 · d215ec0](https://github.com/wander-yd/forma/commit/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e) · 2026-12-13 · 重构前的源码审阅。下图和表格记录原版行为。

**状态主要在 `XmindView`。** [buildModules()](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L363-L416) 把它的字段和方法转接到 [MapHost](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/host.ts#L52-L98)。同一文件切换模式时，应继续使用同一份文档、选中和历史。下图实线表示调用或写入，虚线表示读取或通知。

```mermaid
flowchart TD
  M["菜单、工具栏、复制粘贴快捷键"] --> B["Bus.command"]
  B --> R["XmindView.run"]
  B --> P["PasteTool"]
  K["手势、方向键、右键"] --> S["XmindView 选中与落点"]
  P -->|直接写入| S
  P -->|图片经 pasteFiles| A["AttachTool"]
  A -->|匹配当前笔记| E["笔记编辑器"]
  R -->|编辑| E
  E -->|保存已有笔记| C["XmindView.change"]
  R -->|内容修改| C
  P -->|剪切、粘贴| C
  A -->|追加或新建| C
  C -->|更新选中| S
  C -->|记录快照| H["History"]
  C --> D["重绘、保存"]
  D --> L["布局与尺寸 boxes"]
  L --> T["applyTransform"]
  V["视口 tx / ty / scale"] -.-> T
  T -.->|moved 通知| P
```

| 状态 | 谁持有，谁直接改 |
|---|---|
| 选中 | [XmindView.selectedIds](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L92-L106) 按选中顺序排列，末项是 `selected`。写 `selected` 会替换整个列表。点选、框选、拖动、右键、键盘可直接写。手机的 `multiMode` 独立于选中数量，重绘也能开启它。 |
| 视口 | `tx / ty / scale` 由视图的首次适配、平移、缩放、拖动到边缘和 [reveal()](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L551-L611) 直接改。[applyTransform()](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L1023-L1053) 应用结果并同步编辑器、粘贴按钮和工具栏。通过 MapHost 只能读取视口坐标。容器大小由 ResizeObserver 更新。 |
| 尺寸 | `layoutTree` 生成 `boxes`。[NoteRenderer](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/noterender.ts#L134-L150) 测显示大小，纯文本尺寸用于定位。[输入预览](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L855-L894) 临时改内容再还原，[拖宽预览](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L1551-L1605) 临时写 `topic.customWidth`，松手先还原，再经 `change` 提交一次。 |
| 剪贴板 | [TopicClipboard](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/clipboard.ts#L20-L76) 跨视图共享，系统剪贴板传文本，默认模式存本机。每个 `PasteTool` 持有自己的粘贴选项。手机空白处粘贴清 `blankTapAt`，分段粘贴清 `selected`。[更换粘贴方式](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/clipboard.ts#L341-L358) 先构造新内容，成功才撤销，再清选中、写回 `floatingPoint`、原位重贴。 |
| 菜单 | [menus.ts](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/menus.ts#L70-L138) 生成条目并绑定命令。[XmindView](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L617-L650) 在右键菜单打开前调整选中或落点，记录手机菜单开关和关闭时间。[Toolbar](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/toolbar.ts#L147-L198) 管按钮和位置，只读状态、发送命令。 |
| 编辑与撤销 | 视图持有桌面 `NoteEditor` 和手机文本框的编辑会话。[附件](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/attachtool.ts#L108-L134) 可直接插入匹配的富文本编辑器。[新笔记](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L1667-L1696) 留空丢弃并恢复原多选，[首次提交](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L1975-L1988) 单独记一次历史。[普通修改和历史恢复](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/view.ts#L2005-L2065) 分开处理。历史仅恢复文档和活动项，不恢复完整多选。 |

## PR 2 的拆分边界

- **[ViewHost](../../obsidian-plugin/src/viewhost.ts)** 共用文档、选中、变更与保存、撤销与重做、命令分发，以及剪贴板、菜单、笔记编辑的操作入口。保留现有[模块依赖限制](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/mapview/mapview.test.ts#L168-L189)。
- **[MapHost](../../obsidian-plugin/src/mapview/host.ts) 专属** 保留 SVG、布局、命中判断、手势、浮动粘贴落点和编辑框定位。新增视口和尺寸写入只走统一接口。沿用 [preserveFloatingPositions](https://github.com/wander-yd/forma/blob/d215ec0b4aa2d08e9511bcd3b4fecacd119d202e/obsidian-plugin/src/layout.ts#L298-L315) 保持旧对象位置和笔记左上角。
- **先锁住行为** 按[漂移规则](viewport-drift.md)核对操作前、立即及 450 ms 后的位置和缩放，参照物误差小于 1 px。覆盖更换粘贴方式、剪切、删除、撤销重做、拖宽和取消。保留导航、手势和光标被遮挡时的移动。200 ms 后会复核文档、选中数组引用、编辑器和按压状态，不能原地改选中数组。
