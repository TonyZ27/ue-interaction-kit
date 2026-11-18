# UE Interaction Kit

Figma Design 插件开发版：面板框架和第一个 Connectors 场景。

已实现逐个选择或鼠标框选两个 Frame、自动 / 手动创建与编辑、同向防重复、可空编号与内容，以及三个个人自定义颜色。逐个选择按先后确定方向；框选按主要布局方向默认左到右或上到下。连线字体统一为 Noto Sans SC Medium 32。面板以 Kit 中的 360 × 560 设计为依据，Figma 自带标题栏不在 iframe 内重复绘制。

## 运行

```sh
npm ci
npm test
npm run build
```

在 Figma 桌面端通过 **Plugins → Development → Import plugin from manifest** 导入项目根目录的 [manifest.json](manifest.json)，运行 **UE Interaction Kit**。构建产物为 `dist/code.js` 与 `dist/index.html`。这与 `experiments/native-connector` 中的能力验证插件是两个独立入口。

支持在 Design 文件中通过一次 Foundation 粘贴初始化；本轮手测使用已授权的专用消费者文件。步骤见 [手动验证清单](docs/manual-verification.md)。

## 当前边界

- Connector 和 Text Shape 使用当前文件的 Foundation 原生模板，无需访问 Kit 源节点。首次点击任意功能时进入 Copy Foundation 引导；点击画布粘贴后自动移到 `UE Kit · Resources`，工作页保持不变。
- Foundation 被删除或失效时显示全局 toast 并返回初始化页，重新粘贴即可恢复。资源页也放置 Tutorial 待办占位。
- 跨文件原生链路的独立普通插件实验已由用户确认通过；主插件新增引导、资源页和恢复流程仍需按清单手测。
- 端点绑定后，若原生 Connector 已离开克隆容器且容器为空，自动删除该空 Frame；不会主动提取 Connector 或删除仍有内容的容器。
- 自定义色板和自动模式写入 `figma.clientStorage`；连线字段写入对应节点的 `pluginData`。没有网络请求。
- 选中非本插件创建的 Connector 时，现有标签整体读入内容；没有可靠字段记录时不猜测编号。原生标签被手动改写后同样按完整内容读取。
- 本次没有调用 `use_figma` 做运行验证。自动化通过不代表真实 Figma 已通过验收。

## 检查

```sh
npm run typecheck
npm test
npm run test:ui
npm run build
```

UI 测试使用已安装的 Google Chrome，仅启动 localhost 页面和 IPC 测试桩，不访问 Figma。`npm run dev` 只供面板开发，不包含真实画布能力。

实现分为 `src/plugin`（Figma 操作）、`src/ui`（React 面板）、`src/shared.ts`（消息及数据类型）。端点 SVG 来自 Kit 原始资源，随单文件 UI 一起打包。

## Flow 分类与 Flowchart

主面板分类为 **Flow**，Flowchart 卡片位于 Connector 卡片下方。流程和条件分别复制 Foundation 内按角色标记的模板；直接克隆受限时改用已通过普通插件验证的分组复制路径，保留原生 Text Shape，不生成额外分组。

选中单个 Frame 时插入其中并居中，否则插入当前页面视口中心。源文字、字体、填充及尺寸不由 Connector 的设置覆盖。Foundation 的原生复制、Frame 内插入、文字更新及插件重开已在独立普通插件通过；集成后的流程单独验收。

```sh
npm run build:flowchart
npm run test:flowchart
```

运行入口为 `experiments/flowchart/manifest.json`，操作与通过标准见 [Flowchart 验证说明](experiments/flowchart/README.md)。

## Gesture

四张卡片互斥使用：首次及重开仅展开 Connector。展开另一张卡片会自动折叠并停用其他卡片，也可以全部收起。切换保留表单草稿和 Auto connect 设置；仅 Connector 展开时执行自动连接，旧卡片未完成的异步写入会取消。Gesture 内边距 16px，每行五个选项，间距 6px。

按钮禁用态统一为 35% opacity。Handoff Notes 位于 Gesture 之后，默认收起。选择一个或多个图层并填写版本后，可生成一个包围全部所选图层的锁定远程 Note；支持五种 Type、可选说明及有效 http(s) 链接。尺寸按组合宽度选择 Small/Medium/Large，总宽高分别外扩 200/400/800px。普通插件重开检查已由用户确认通过，主面板端到端仍需单独验收；实验记录见 [Handoff Notes 实验](experiments/handoff-notes/README.md)。

Flowchart 下方新增 Gesture 卡片，按 Library 顺序提供 39 种手势。预览 SVG 本地打包，画布插入使用已发布组件 key 并保留远程实例关联。首次尺寸跟随组件默认尺寸，当前为 160×160。

无选中时放在视口中心；普通目标旁的手势中心对齐其右下角，放入最外层 Frame 或 Section，两者都没有时才放 Page。Auto layout 中使用 absolute；不修改 Clip content。选中已有手势时原位替换，保留身份、尺寸、变换及父级；多选和混选分别执行新增/替换，失败整批撤回。完成后选中结果并避免触发 Connector 自动连线。

组件目录与资源采集记录见 [Gesture 记录](experiments/gesture/README.md)。自动化与构建已通过；39 个选项的普通插件导入、原生 swap/undo、跨 Frame 放置及保存重开按 [验收清单](docs/manual-verification.md) 手动验证，不能仅凭 Library 搜索或浏览器结果视为通过。

Flowchart 首位为“标注”：新增关联 Library 的 120×120 实例，按 Gesture 的容器规则放置，标注右下角 `(120,120)` 对齐目标左上角 `(0,0)`，始终新增、不替换。普通插件远程实例证据见 [标注实验](experiments/annotation/README.md)；主插件端到端操作仍按验收清单手测。

Gesture 展开时将 Flowchart 底部定位到面板顶部 16px，保留呼吸空间。Header 下尺寸输入默认为 160，仅影响后续新增手势，使用原生 Scale 等比缩放；替换已有手势仍保留原尺寸。尺寸在当前插件会话内保留。
