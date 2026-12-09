# Foundation + Team Library 混合来源验证

## 范围与证据等级

用户在 2026-11-12 明确允许使用 `use_figma` 验证。本记录为 **MCP 操作实测**，不是普通开发插件的最终验收；未修改主插件代码、Library 或发布内容。

问题：Connector / Text Shape 能否使用文件内 Foundation 的原生模板，组件同时来自团队 Library，从而不必把 FigJam 原生节点包装为已发布组件？

本轮验证的是 Foundation 已在文件内时的后续复制与修改。没有实现插件内的 Copy Foundation，没有生成或测试剪贴板数据，也没有证明无源节点的新文件可完成初始化。

## 只读观察

- 用户提供的 Lazy Flow Foundation：Kit `44:11681`，`SECTION / Flow_Foundation`，位于 Page `0:1`。
- 其中有 4 个原生 `CONNECTOR`：`44:11761`、`44:11762`、`44:11868`、`44:11964`；没有发现 `SHAPE_WITH_TEXT`。
- Note `44:11962` 为 `INSTANCE / Note_Design`。其主组件 `1:83 / State=UI`，key `b29a86a709ae874791a732a58672f5356fc55181`，`remote: true`。
- 这证明已粘贴的 Foundation 包含原生 Connector 和远程关联的组件实例；不能据此判断 Lazy Flow 后续使用组件导入 API 还是复制本地实例。没有读取其源码或修改其 Foundation。

## 实验位置与来源

- 仅在 [Kit / Test](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/UE-Interaction-Kit?node-id=47-11997) 创建副本。
- [实验区 `57:2440`](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/UE-Interaction-Kit?node-id=57-2440)：`[UE Kit 实验] Foundation + Library · 可删除`。
- 自有原生来源：Connector `11:1556`（复制父 Frame `11:1555`）；流程 `30:3869`；条件 `30:3868`。未使用 Lazy Flow 模板作为实现资产。
- 本地 Foundation `57:2441` 为隐藏的普通 Frame，包含两个原生 Text Shape 及一个保留原生 Connector 的 Frame，不是组件。
- 组件来源：用户 Library 中手势“单指单击”，key `2a7299403aa3a25333b19be0365b37654ebdadd7`。通过 `importComponentByKeyAsync` 创建实例，不解除其关联。

## 操作结果

| 检查 | MCP 实测结果 |
| --- | --- |
| 原生 Connector 副本 | `58:2453 / CONNECTOR` |
| 绑定两个 Frame | 起点 `57:2453` RIGHT，终点 `57:2454` LEFT |
| 移动终点 Frame | 连线 bounding box 从 `{x:1020,y:77.5,width:473.5,height:65}` 变为 `{x:1020,y:106.41712951660156,width:473.5,height:83.58287048339844}` |
| 文案清空后再次更新 | 空字符串读取通过，再写入“Foundation 验证”通过 |
| 清除源模板列表编号 | `getRangeListOptions` 返回 `{type:'NONE'}`；最终截图无继承编号 |
| 文案样式 | 按主插件现有写入顺序，清空后重新设置 Noto Sans SC Medium 32 与标签填充，回读通过 |
| 流程副本 | `58:2459 / SHAPE_WITH_TEXT`，文字“流程验证”，Noto Sans SC Medium |
| 条件副本 | `58:2464 / SHAPE_WITH_TEXT`，文字“条件验证”，Noto Sans SC Medium |
| 团队库手势 | `58:2467 / INSTANCE`，主组件 key 匹配，`remote:true` |
| 独立调用重新读取 | Connector、两种 Shape、手势关联及种子节点仍存在；不等同于用户关闭重开文件或普通插件持久化验收 |
| 原稿保护 | 原生来源的父节点、子节点顺序、位置和文字前后相同；没有对 Library 执行写操作 |
| 空副本容器 | 绑定后的空 carrier 已删除；种子 carrier 保留原生节点 |

已视觉检查最终实验区截图，原生连线、两种图形及手势实例可见。绑定目标 Frame 为白色背景，截图中轮廓不明显；通过节点类型、端点 ID 与移动后的连线几何确认绑定。

## 发现的约束

第一次操作失败于 `Output connector missing`：对模板 Connector 设置位置端点时，节点自动离开种子 Frame，随后复制该 Frame 得到空容器。已只清理本轮创建的失败副本 `57:2442`、`57:2455`、`57:2443`。

修正为：种子 Frame 不修改 Connector 端点；每次先复制种子 Frame，再对生成的 Connector 设置端点。绑定后可能发生自动 reparent，只删除已经为空的副本容器。修正轮次删除空 carrier `58:2452`。

Text Shape 使用临时 group → group.clone → ungroup；恢复原种子的父节点和顺序。此方式此前有普通插件证据，本轮又在 MCP 中验证。原始样例没有永久分组或改写文字。

清空 Connector 文案后，标签可能恢复默认文字样式。因此重新写入文案后应重新设置字体、字号、文字填充和背景；主插件已有此写入逻辑，本轮没有改动该实现。

## 初始验证计划（历史，最新结果见下文）

1. 使用自有模板制作剪贴板 Foundation 数据，不依赖 Lazy Flow 资产。
2. 在获授权的无源节点消费者文件中，通过 Copy Foundation → Cmd/Ctrl+V 初始化；检查类型、识别标记和字体是否完整保留。
3. 在普通开发插件中验证模板发现、两类 Shape 复制、Connector 绑定、空文案更新、关闭重开及重复调用。MCP 不替代这些验收。
4. Foundation 被删除或缺少模板时，提示重新初始化；当前只是待设计的行为，未实现。
5. 团队库组件仍受使用者权限约束；当前账号成功不代表其他成员或外部用户均可导入。

Library 无需为本地 Foundation 方案新增 Connector / Text Shape 组件包装。只有改回组件传递路线时才涉及该包装。

## 独立运行实验（2026-11-12，未接入主插件）

用户随后授权完成主插件接入前的所有验证，并允许在 Volvo 空间创建专用空白消费者文件。

- [自有可移植 Foundation `63:2458`](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/UE-Interaction-Kit?node-id=63-2458) 已在 Kit / Test 准备。包含三个原生模板，Connector 两端只引用模板内 carrier，不引用外部原稿。
- [专用消费者文件](https://www.figma.com/design/CLRj2qn0CX48vG5kUnrXvN/UE-Kit-Foundation-Validation) 已创建。MCP 初始读取确认 Page 1 `0:1` 没有子节点，四个 Kit 源 ID 均不存在。
- 桌面自动操作在用户停止切换窗口后仍出现窗口绑定错误；不能把原因仅归于用户切换。用户随后手动复制自有 Foundation 并粘贴至本地采集页，已生成真实 `payload.html`，63041 bytes。figmeta 的 source fileKey 为 Kit、selectedNodeData 为 `63:2458|4|0|0`、imageHashes 为空。
- payload SHA-256：`4c613561fc1f4f70b31529a78b2ba02151b4ef189e9b9c35027dc52949ee5edf`。使用自有模板数据，不复用 Lazy Flow 资产。
- `runtime.ts` 按版本和角色名称发现 Foundation，将 root ID 缓存到当前文档 pluginData。首次或缓存失效时异步逐页发现，不切换可见页面；后续缓存支持其他页面定位。原 ID 不在任何消费者运行逻辑中写死。缺失、重复、损坏、版本不兼容及异步选区变化均返回明确状态。
- `probe.ts` 提供自动套件及手动插入、连接、更新。`ui.html` 将打包 HTML 写入复制事件，由用户在画布粘贴。未采集 payload 时复制按钮明确禁用，不能将该状态当作可用模板。
- 独立 `manifest.json` 可导入运行。已注册的 Team Library 实验新增“打开 Foundation 独立验证”，复用同一实验代码，原手势实验保留。主插件源码和入口未变。

### 构建和检查

```sh
node experiments/foundation/capture.mjs
node --import tsx --test experiments/foundation/runtime.test.ts
node_modules/.bin/tsc -p experiments/foundation/tsconfig.json
node experiments/foundation/build.mjs
node experiments/team-library/build.mjs
```

采集服务只在 `127.0.0.1:4174` 接收主动粘贴的内容，写入本机实验目录，不读取系统剪贴板或向外部服务上传数据。构建生成内嵌面板的 `dist/code.js` 和预览 `dist/ui.html`；实际运行使用普通开发插件。

11 项运行逻辑检查通过，覆盖粘贴后 ID 改变、缺失、重复、损坏、外部端点、不兼容版本、跨页首次发现/缓存、缓存失效、字体失败、空文字及异步目标改变。其中“字体加载期间选区改变”和“无缓存时从其他页首次发现”先复现失败，再修复。实验类型检查、独立构建、Team Library 实验构建通过；既有 `npm test` 26 + 8 项通过。

构建产物检查通过：面板嵌入的 payload 与采集文件逐字一致；独立 `dist/code.js` 不包含 Kit 四个固定源 ID（`11:1556`、`30:3869`、`30:3868`、`63:2458`）。这只证明打包和来源解耦，不能替代粘贴验收。

### 普通插件首次反馈与修复（2026-11-13）

用户在专用消费者文件运行完整验证，返回 `success: false`、`checks: []`。已发现 Foundation `4:6`，创建自动验证根节点 `4:19` 后，首次 Connector 设置字体时报 `Cannot write to node with unloaded font "Inter Medium"`。此结果确认普通插件已识别跨文件粘贴后的 Foundation，但不能视为 Connector 或 Shape 验收通过。

新增回归用例，模拟清空原生 Connector 标签后字体恢复为 Inter Medium；修复前复现同样的未加载字体错误。`updateConnector` 现于修改文字前预加载 Inter Medium，最终仍使用 Noto Sans SC Medium。12 项实验测试、两个实验类型检查及项目构建通过；独立实验和 Team Library 入口均重新构建。未修改主插件源码。

用户随后关闭重开并返回成功的完整套件结果，见下节。

### 普通插件完整套件通过（2026-11-13，用户回传）

在专用消费者文件运行普通开发插件，返回 `success: true`、`stage: ordinary plugin foundation suite`，17 项检查全部通过：初始空文案/无背景、同向去重、反向独立、编号与中文更新、Medium/无列表编号、再次清空、端点绑定、移动后几何变化、流程插入页面、条件插入 Frame 居中、两类 Text Shape 文字更新、Library 远程实例关联、种子未移动或耗尽、无副本空容器、重复 Foundation 拒绝、不兼容版本拒绝、损坏模板拒绝。

结果节点：Foundation `4:6`，自动验证根节点 `5:28`，正向 Connector `5:33`，反向 Connector `6:38`，流程 `6:44`，条件 `6:49`，手势实例 `6:60`。正向连线包围盒由 `(1306.5, 100, 517, 0)` 变为 `(1306.5, 100, 517, 80)`，对应终点移动后的几何变化。

这份普通插件结果证明跨文件 Foundation 的核心调用链路成立，并证明它可与 Library 远程实例共存。用户回传 JSON 未单独记录 Copy 按钮交互、初始 MISSING、重开文件、跨页、删除恢复及撤销/重做；这些项目仍需按下表验证。Library 保持只读，主插件尚未接入。

### 重复运行与插件重开通过（2026-11-13，用户回传）

第二轮完整套件再次返回 `success: true`，17 项全部通过，仍使用 Foundation `4:6`。新结果根节点 `7:77`、正向 Connector `7:82`、反向 Connector `7:87`、流程 `7:93`、条件 `7:98`、手势实例 `7:101`；连线包围盒变化与首轮一致。重复调用未耗尽种子。套件运行前执行已登记结果清理，但此 JSON 没有单独枚举旧节点是否已删除，旧结果清理的目视确认仍待反馈。

关闭重开插件后的 `persistence inspection` 返回 `success: true`：保存的结果记录与第二轮一致，两条连线仍为 CONNECTOR，两种形状仍为 SHAPE_WITH_TEXT，手势仍为 INSTANCE；主组件 `remote: true`、key 为 `2a7299403aa3a25333b19be0365b37654ebdadd7`。这是插件重开持久化证据，不等于关闭重开 Figma 文件或跨账号验证。

### 普通插件验收清单（部分已完成）

1. 打开专用消费者文件，运行 **Team Library Probe → 打开 Foundation 独立验证**，或导入本目录 manifest。
2. 粘贴前“检查初始化状态”应返回 `MISSING`，不创建节点。
3. 点击 **Copy Foundation**，点击空白画布按 Cmd/Ctrl+V，再检查初始化：应识别原生 Connector 和两种 Text Shape。
4. 点击“运行完整验证”，保存完整结果并目视检查。套件覆盖同向去重、反向独立连线、空文字/再次清空、Medium、端点移动、页面/Frame 插入、两类原生文字编辑、Library 实例共存、种子保留及重复/损坏/版本拒绝。
5. 再次运行套件，检查种子不耗尽、不保留上次自动结果。关闭重开插件后点击“关闭重开后检查结果”，检查节点类型及远程主组件关联。
6. 手动框选两个实验 Frame、Shift 追加选择分别连接；更新空编号/内容与中文输入；无选择插入流程，单选 Frame 插入条件。自动布局 Frame 另行检查。
7. 在消费者文件另一个页面检查缓存；关闭重开文件检查保留；检查一次撤销/重做和移动绑定。
8. 仅在专用文件删除本实验粘贴的 Foundation，检查 `MISSING`；重新复制粘贴应恢复，已有输出不应被误认或删除。

清理按钮仅清理自动套件已登记且带本实验标记的结果，不删除 Foundation、手动插入结果、Library 或原稿。

**两轮普通插件完整套件各 17 项及插件重开持久化已通过。仍待确认初始化复制交互、旧结果清理、文件重开、手动操作、跨页、删除恢复及撤销/重做。跨账号 Library 权限尚未验收；当前账号的结果不代表其他成员均有访问权限。主插件暂不接入。**

参考：[SimpleFlow 作者的剪贴板机制说明](https://notes.designtips.today/simpleflow)。

## 主插件接入授权（2026-11-13）

用户确认上述剩余手测通过，并明确授权接入主插件；同时新增统一首次使用引导、粘贴后移入专用资源页、Tutorial 待办及 Foundation 丢失时全局 toast / 重入引导要求。主插件已移除 Kit 固定源 ID。独立实验保留，新增主插件归档与恢复流程需要另行手测，见 `docs/manual-verification.md`。

## 2026-11-20 Copy Foundation payload replacement

The plugin copy payload now comes from Kit node `205:5528`, named `UE Kit · Foundation & Tutorial`, captured through the existing local clipboard receiver. It contains the complete tutorial and native example nodes. The main runtime recognizes its uniquely named native Process/Condition shapes and the first empty-label Connector example, and archives the complete Frame. Connector creation removes other layers only from its cloned example container. Legacy Foundation v1 remains supported.

The source payload replaces the previous `63:2458` capture. Earlier byte counts, hashes and acceptance evidence above describe that older capture. Tests and native acceptance were skipped at the user's request for this replacement.
