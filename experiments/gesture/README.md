# Gesture 资源采集与实现验证

## 问题与边界

为主插件提供全部手势的真实组件身份、离线预览，验证新增/替换、最外层 Frame 定位、Auto layout absolute 和整批回滚的代码逻辑。用户最初计划交接给无 Figma 访问权限的 Agent，随后明确要求本 Agent 直接完成开发。

- Library 只读：`a5e4KMPtzlA3k18SxpTWUN` / `44103:1389`，所在页 `44103:500`。没有修改、发布或创建源节点。
- 卡片参考：Kit `36:11336`；选项参考：Kit `75:3377`。共享卡片背景以当前产品 tokens 为准，不恢复旧参考的灰白背景。
- 本目录保存资源与采集证据，不新增普通插件入口；单指手势的独立普通插件导入证据复用 `../team-library/README.md`。新功能主插件验收详见 `../../docs/manual-verification.md` 的 Gesture 节。

## 2026-11-16 采集结果

- `catalog.json`：39 个源组件的 child order、名称、key、节点 ID 和 160×160 默认尺寸。
- `library-search-evidence.json`：39/39 key 均匹配已连接 Library 组件搜索；仅证明搜索可见及 key 一致，不证明所有账号均可导入。
- `design-spec.json`：卡片、56×56 选项、40×40 缩略图和标签的离线规格。
- `references/*-reference.png`：由原始 get_design_context 返回的 Figma 截图保存。截图下载链接因本机 TLS 失败未使用，直接保存工具已返回的原始 PNG；无第三方素材替代。
- `references/local-preview.html`：离线资源联系表，只用于查看图标与名称，不代表功能交互实现。
- 39 个完整 SVG 已移至 `../../src/ui/assets/gestures/`；`catalog.json` 的 `previewFile` 为相对本目录的实际资源路径。
- 主插件运行端目录为 `../../src/gestures.ts`，UI 图片映射为 `../../src/ui/gesture-previews.ts`；二者分别引用，运行端不包含 SVG。

## 可重复自动检查

```sh
node --import tsx --test tests/gesture.test.ts
npm test
npm run test:ui -- tests/ui/panel.spec.ts
npm run build
```

环境：macOS、本地 Node/npm；React/TypeScript/Vite；浏览器检查使用 Playwright 与本机 Chrome。mock 测试不执行 Figma API。新 Gesture 样式、导入与几何测试与现有 Connector、Flowchart 回归共同检查。

通过标准：39 项身份唯一、资源完整；零/单/多/混选正确；替换保留节点身份和变换；最外层及旋转容器坐标正确；锁定、失效或过期目标不写入；中途失败撤回所有本次修改；程序选中多个结果不触发 Connector 自动连接；39 个本地图像在 360px 面板正确渲染。

## 验证限度

既有普通插件单指组件导入成功可复用。本次 Figma 仅做只读采集和搜索，未在真实插件内执行 39 个选项的导入、swap、triggerUndo、跨 Frame 坐标、保存/重开。自动测试通过不能将这些项目标为真实验收通过；全部按手动清单继续检查。

## 本轮开发检查结果

- `npm test`：56 项主项目测试与 8 项原生 Connector 探针回归通过。
- `npm run test:ui`：26 项通过，包含全部 39 个本地预览的加载、40px 显示尺寸、五列布局、Foundation 入口、忙碌状态和程序选择不自动连线。
- `npm run build`：类型检查与单文件插件构建通过；`test-results/gesture-card.png` 的完整面板截图已目视检查。
- 以上均为本机代码/浏览器证据；新增普通插件验收尚未执行。
