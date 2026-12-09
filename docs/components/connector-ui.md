# 面板组件

- `App`：Flow 场景、统一 Foundation 前置检查和 IPC 状态。选择变化丢弃手动草稿；自动更新保留正在输入的新内容，成功回执推进保存基线。
- `ColorPalette`：四个固定预设（含条件色）与最多三个个人颜色；管理色板只保存设置，不写画布。Tooltip 支持悬停与键盘聚焦。
- `EndpointPreview`：复用原稿的两个固定端点及下拉图标。首版禁用，不提供样式选择。
- `FlowchartCard`：Connector 下方依次提供标注、数字编号、流程、条件。数字编号选区显示 Sync、定位或解除关联，复用 Connector 编号关联区样式和 Flowchart 的忙碌状态。

未引入通用组件库。三张 Flow 卡片复用同一 CSS 规则和 tokens；输入和按钮保持本场景样式。静态 SVG 保留原始尺寸，动态色板由颜色数据渲染。

- `FoundationSetup`：首次使用与丢失恢复的单独视图。复用已验证原生 HTML 剪贴板机制，复制成功与失败使用全局 toast；粘贴后自动检查、归档并返回面板，归档错误显示实际原因。依赖 App 的文档初始化状态。Tutorial 待办记录在工作文档中，不在插件 UI 显示 TODO。

## 共享基础规则

- `src/ui/style.css` 的 `:root` 定义正文色、控件边框色、焦点色、错误色及卡片背景、边框、圆角、内边距和间距。修改重复视觉值优先调整这些 tokens；动态色板仍用 `--swatch`，画布连线预设仍由 `src/shared.ts` 管理，避免将 UI 主题与输出颜色耦合。
- `.connector-card, .flowchart-card, .gesture-card, .notes-card` 共用 #FBFBFB 背景、1px #EBE6F1 边框、20px 圆角、16px 内边距（展开与收起一致）和 10px 内容间距。Flowchart 与 Gesture 保留卡片之间的上边距；内容和交互仍由各自组件管理，通过最小 `Card` 组件统一折叠行为，不新增 Button API。
- `src/ui/ipc.ts` 的 `postToPlugin(message: ToPlugin)` 统一封装发送信封。面板操作与 toast 均使用此入口；它只负责传输，不管理请求编号、目标身份或异步状态，这些仍归 App 所有。
- 全局通知使用 `src/ui/toast.ts` 的 `toast(message, error?)`，经 IPC 交给 `src/plugin/toast.ts` 的 `showToast()` 调用 Figma 原生通知。默认普通提示，`error: true` 表示错误。**交互提示原则：不再面板内提示，优先考虑 Toast**（如 Href 校验错误在失去焦点时通过 Toast 提示，异步操作结果与错误优先使用 Toast）。

- 条件上下文：有效双选含原生菱形 Text Shape 时默认选择条件色 `#905EFF`，并禁用除条件色外的其他预设与自定义颜色入口。内容框内的 `.condition-tag` 是本场景的类型提示，颜色复用 `conditionColor`，不进入 Draft 文案；输入聚焦高亮作用于整个 `.content-field.with-condition` 容器而非内层 `<input>`。`condition-context` 仅补充当前 revision 的端点类型，不重置输入、颜色、错误或中文 IME 状态。已有 Connector 的实际颜色始终优先。

## Gesture

- `GestureCard` 位于 Flowchart 下方，展示 `src/gestures.ts` 的 39 个选项，沿用 `.flowchart-option` 的尺寸、背景、圆角、hover、focus 和 disabled 样式；选项组按 6px 间距五列换行，增加 40px 完整预览与 7px 名称。预览 SVG 原始尺寸 160px，40px 是明确的缩略图显示尺寸，不影响实例插入大小。
- `src/ui/gesture-previews.ts` 仅供 UI 使用，加载本地 SVG；`src/gestures.ts` 仅包含源组件身份、名称与默认尺寸，可供运行端使用，避免将图片带入运行端。
- `src/plugin/gesture.ts` 管理导入、身份识别、最外层 Frame 或 Section 定位及批量原生 swap。所有 await 与校验在写入前完成；撤销边界后的同步批量操作失败时整体回滚。
- App 管理 requestId 和忙碌状态，统一 Foundation 前置检查，使用全局 toast。Controller 用 `gesture` 选择类型标记程序选中的结果，避免触发自动连线；用户重新选择普通对象后恢复原选择逻辑。
- 尺寸输入只影响后续新增手势，使用原生 rescale，替换仍保留当前尺寸；不增加搜索、分类或自动解除裁剪；实际 Figma 的 undo、swap 和布局行为需手动验收。


## Card 折叠（2026-11-16）

- `src/ui/Card.tsx`：四张功能卡片的 Header、箭头与内容容器。`title`/`id` 标识标题和 aria-controls，`className` 保留现有卡片样式，`pending` 标识忙碌，`expanded` / `onExpandedChange` 接受 App 控制；独立实验的 `defaultExpanded` 仅决定初始状态；`anchorPrevious` 仅供 Gesture 展开后定位至前一张卡片底部，顶部留白 16px；内容通过 children 传入。
- App 统一管理 `activeCard`，首次仅 Connector 展开；展开其他卡片会收起其余卡片，可全部关闭。每个 Card 保留会话内输入状态，不写 clientStorage、不销毁内部内容或输入草稿。Header 支持鼠标及 Enter/Space；收起内容 inert、aria-hidden，内部 fieldset disabled，不可通过 Tab 聚焦。
- 展开 Header 后的 18px 空间对应参考的 8px 下 padding + 10px 内容间距。200ms CSS grid 高度/透明度过渡与箭头旋转同步；reduced motion 不启用过渡，无动画库依赖。
- Header 切换不触发 Foundation 引导，卡片内原功能按钮仍使用 App 的统一检查。不得将卡片收起作为关闭 Auto connect 或取消操作的信号。
- `experiments/card-collapse/` 保留独立可运行页面与验证说明。`experiments/annotation/` 保留普通插件验证入口；用户回传远程实例检查后，标注已接入主 Flowchart 首位。

- `src/plugin/annotation.ts` 负责 120px 标注实例的批量新增，标注右下角 `(120,120)` 对齐目标图层原点 `(0,0)`，插入容器与 Gesture 共用最外层 Frame 或 Section 规则，始终新增而不 swap。App 复用 Flowchart 的忙碌状态；`insert-annotation` / `annotation-result` 为独立 IPC，错误通过全局 toast；Controller 的 `annotation` 结果选择类型隔离自动连接。


## Gesture 尺寸与展开定位

- Header 与选项之间的 70×28 输入沿用现有边框和圆角，图标来自 Kit `83:3983`。默认源尺寸 160；编辑值由 GestureCard 保留在当前面板会话，支持小数与中文合成，不写入存储。空值、非数字和小于 1.6 的值显示行内错误并禁用选项。
- `insert-gesture.size` 为可选目标宽度；未修改或恢复默认时不传。Controller 原样传递至 `insertGestures`。只有新实例调用 `rescale(size / node.width)`，再以最终宽高计算原有目标右下角中心落点；替换路径保持原规则，Scale 错误复用整批回滚和全局 toast。
- Card 等待本次展开过渡完成，再将 Flowchart 底部滚动到面板顶部 16px；通过 DOM 的动画完成信号处理，不写死延迟。快速收起或卸载取消待执行定位。仅用户展开触发，不抢焦点，尺寸输入和 IPC 回执不触发定位；reduced motion 使用即时滚动。
- 所有 39 项仍保持五列。列表高于面板时继续使用面板滚动，不新增内部滚动区或窗口自动扩高。

## Handoff Notes 与卡片展开

- `src/ui/HandoffNotesCard.tsx` 管理 Type、版本、说明和 Href 草稿，保留 IME；有效目标（所选图层或单个已有 Note）、版本及启用后的有效链接齐全才允许提交。Href 非空无效时在 `onBlur` 触发 Toast 提示，不在面板内展示报错。
- `src/notes.ts` 保存类型、尺寸阈值、组件 key 和输入校验；`src/plugin/notes.ts` 捕获组合边界、共同父级或单个已有 Note 实例；`note-component.ts` 创建、读取并原地更新远程实例（保留位置与尺寸，更新时临时解锁并恢复锁定），不修改源组件。
- `active-cards` IPC 同步展开集合。Connector、Flowchart、Gesture 可同时展开，Handoff Notes 单独展开。画布写入检查各卡片会话和目标，收起再打开也会取消旧请求并发送匹配回执。Connector 展开且启用 Auto connect 时按当前选择自动运行。
- `note-selection` 提供当前 revision 的目标合法性、`mode: 'add' | 'update'` 及单个 Note 的回填草稿；`insert-note` / `update-note` 带 requestId、revision、draft；`note-result` 匹配请求后释放忙碌态，过期选择的错误不覆盖新目标，有效错误通过 Toast 提示。操作完成后保持原选择。
- 普通插件可行性及重开证据见 `experiments/handoff-notes/user-inspection-result.json`，用户已确认来自重开检查。原实验转为复用 src 中相同实现，保留独立 manifest。

## Type 下拉样式

Handoff Notes 内的 `NoteTypeSelector` 使用单用途自定义 combobox／listbox，复用现有色值、边框、焦点、间距和卡片圆角 Token。白色浮层覆盖下方控件，类型色块、选中行和主色胶囊保持同步；无新增分类管理入口。方向键／Home／End 移动候选，Enter／Space 确认，Esc 取消；Tab、点击外部或切换卡片关闭。忙碌及禁用态不打开。仅更改 UI，不修改 Note 类型定义及运行端。

## Annotation 编号关联

- Connector 卡片在编号／内容行与颜色选择之间渲染关联区。未绑定的单选连线仅在编号区域获得焦点后临时展开，无独立文字入口；选中标注、配对或查看已绑定连线时，由选区状态决定显示。
- `src/plugin/annotation-link.ts` 识别 Kit 标注的 TEXT 编号属性及其子层选区，记录关联实例和拥有关系的 Connector ID；复制出的连线不会继承原关联。Connector controller 校验当前选择、页面、Foundation 与活动卡片后执行配对、定位、解除。
- 运行端监听本页属性变化，Connector 卡片启用时只更新关联编号；折叠时暂停写入。IPC 以当前 revision 更新编号及关联状态，保留正文草稿和输入法合成。
