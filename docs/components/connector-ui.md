# 面板组件

- `App`：Flow 场景、统一 Foundation 前置检查和 IPC 状态。选择变化丢弃手动草稿；自动更新保留正在输入的新内容，成功回执推进保存基线。
- `ColorPalette`：四个固定预设（含条件色）与最多三个个人颜色；管理色板只保存设置，不写画布。Tooltip 支持悬停与键盘聚焦。
- `EndpointPreview`：复用原稿的两个固定端点及下拉图标。首版禁用，不提供样式选择。
- `FlowchartCard`：Connector 下方的两个原生形状插入选项。独立处理插入忙碌与错误状态，使用原稿条件 SVG；不编辑源图层的文字或样式。

未引入通用组件库。三张 Flow 卡片复用同一 CSS 规则和 tokens；输入和按钮保持本场景样式。静态 SVG 保留原始尺寸，动态色板由颜色数据渲染。

- `FoundationSetup`：首次使用与丢失恢复的单独视图。复用已验证原生 HTML 剪贴板机制，复制成功与失败使用全局 toast；粘贴后自动检查、归档并返回面板，归档错误显示实际原因。依赖 App 的文档初始化状态。Tutorial 待办记录在工作文档中，不在插件 UI 显示 TODO。

## 共享基础规则

- `src/ui/style.css` 的 `:root` 定义正文色、控件边框色、焦点色、错误色及卡片背景、边框、圆角、内边距和间距。修改重复视觉值优先调整这些 tokens；动态色板仍用 `--swatch`，画布连线预设仍由 `src/shared.ts` 管理，避免将 UI 主题与输出颜色耦合。
- `.connector-card, .flowchart-card, .gesture-card` 共用浅紫背景、1px 边框、20px 圆角、12px 内边距和 10px 内容间距。Flowchart 与 Gesture 保留卡片之间的上边距；内容和交互仍由各自组件管理，不新增通用 Card 或 Button API。
- `src/ui/ipc.ts` 的 `postToPlugin(message: ToPlugin)` 统一封装发送信封。面板操作与 toast 均使用此入口；它只负责传输，不管理请求编号、目标身份或异步状态，这些仍归 App 所有。
- 全局通知使用 `src/ui/toast.ts` 的 `toast(message, error?)`，经 IPC 交给 `src/plugin/toast.ts` 的 `showToast()` 调用 Figma 原生通知。默认普通提示，`error: true` 表示错误；与需要持续展示的行内操作错误分开。

- 条件上下文：有效双选含原生菱形 Text Shape 时默认选择条件色 `#905EFF`，并禁用除条件色外的其他预设与自定义颜色入口。内容框内的 `.condition-tag` 是本场景的类型提示，颜色复用 `conditionColor`，不进入 Draft 文案；输入聚焦高亮作用于整个 `.content-field.with-condition` 容器而非内层 `<input>`。`condition-context` 仅补充当前 revision 的端点类型，不重置输入、颜色、错误或中文 IME 状态。已有 Connector 的实际颜色始终优先。

## Gesture

- `GestureCard` 位于 Flowchart 下方，展示 `src/gestures.ts` 的 39 个选项，沿用 `.flowchart-option` 的尺寸、背景、圆角、hover、focus 和 disabled 样式；选项组按 8px 间距五列换行，增加 40px 完整预览与 6px 名称。预览 SVG 原始尺寸 160px，40px 是明确的缩略图显示尺寸，不影响实例插入大小。
- `src/ui/gesture-previews.ts` 仅供 UI 使用，加载本地 SVG；`src/gestures.ts` 仅包含源组件身份、名称与默认尺寸，可供运行端使用，避免将图片带入运行端。
- `src/plugin/gesture.ts` 管理导入、身份识别、最外层 Frame 定位及批量原生 swap。所有 await 与校验在写入前完成；撤销边界后的同步批量操作失败时整体回滚。
- App 管理 requestId 和忙碌状态，统一 Foundation 前置检查，使用全局 toast。Controller 用 `gesture` 选择类型标记程序选中的结果，避免触发自动连线；用户重新选择普通对象后恢复原选择逻辑。
- 不增加独立尺寸设置、搜索、分类或自动解除裁剪；实际 Figma 的 undo、swap 和布局行为需手动验收。
