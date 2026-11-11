# 原生 Connector：方式 A 技术验证

这是独立实验，不是插件产品框架。只在指定的 [Kit 文档](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/Kit?node-id=7-509) 内验证。代码通过产品交互文档节点及其后代 Connector 校验目标，网络访问关闭。

## 当前证据（2026-11-11）

| 检查 | 结果 | 适用边界 |
| --- | --- | --- |
| 原样例 `11:1556` | `CONNECTOR`，不是矢量仿制 | Figma MCP 读取 |
| 直接 `connector.clone()` | 成功 | Figma MCP 执行环境 |
| `parentFrame.clone()` 保留 Connector | 成功；瞬时副本已清理 | Figma MCP 执行环境 |
| 绑定两个独立 Frame | 成功，端点读回为 Frame ID + RIGHT/LEFT | Figma MCP 执行环境 |
| 编号及文案 | 可用普通文本前缀 `A-01 · 原生连接测试` | Figma MCP 执行环境 |
| 字体及线宽 | Noto Sans SC Regular / 32px / 4px，读回一致 | Figma MCP 执行环境 |
| 移动 Frame B | 仅改 Frame 坐标后，连线几何及渲染随之变化 | 两次独立 MCP 调用；没有重绘监听代码 |
| 普通插件 `figma.createConnector()` | 不可调用：`TypeError: not a function` | Kit 桌面端 probe-2 实测 |
| 普通插件直接克隆 Connector | 被拒绝：`Cloning CONNECTOR nodes is not supported in the current editor` | Kit 桌面端 probe-2 实测 |
| 普通插件克隆父 Frame 并提取 Connector | 容器克隆返回成功，但后续访问 Connector 父层级时报节点不存在 | Kit 桌面端 probe-2 实测；不算原生创建通过 |
| 普通插件克隆父 Frame 并保留容器 | **成功**；生成原生 CONNECTOR 并绑定两个测试 Frame | Kit 桌面端 probe-3 实测；依赖当前文件的现有样例 |
| 关闭普通插件后拖动 Frame | **待实测** | 本地验证通过后执行 |
| 剪贴板创建路径 | 找到作者一手实现说明，未自行验证 | 不承诺可免除用户粘贴操作 |

原文档示例中的 `1.` 来自原生 `ORDERED` 列表，正文实际为“交互说明文案”。列表自动编号与用户自由输入编号是不同规则；实验采用普通文本前缀并清除列表样式，未据此决定产品规则。

## Kit 中的测试区域

- 测试区：[17:104](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/Kit?node-id=17-104)，位于现有画布内容右侧。
- Connector：`17:100`；Frame A：`17:105`；Frame B：`17:107`。
- 移动前连线：`x=320, y=227.5, width=353.5, height=65`。
- Frame B 从 `y=180` 移动至 `y=300` 后：`x=320, y=260, width=353.5, height=120`。
- 原样例及产品文档未修改。只保留一个命名为 `[UE Kit 实验] 原生 Connector / 可删除` 的实验区。
- `after-move.png` 为实际 Figma MCP 渲染截图。

### 普通插件 v3 的成功结果

桌面端重新启动已导入的探针并运行，面板正常返回 `success: true`，按钮恢复可用：

- [测试区 `21:2050`](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/Kit?node-id=21-2050)。
- 原生 Connector：`21:2046`；克隆容器：`21:2045`。
- 起点：`21:2051 / RIGHT`；终点：`21:2053 / LEFT`。
- 文案：`A-01 · 原生连接测试`；Noto Sans SC Regular，32px，线宽 4px。
- 此结果来自普通开发插件运行，不是 MCP 代执行。v3 保留父 Frame 克隆路径的容器，让 Connector 在绑定时保留原生层级行为。
- 已关闭探针；关闭后移动 Frame 的跟随检查尚未完成，不记为通过。后续 MCP 读回请求出现连接失败，未用于补足该证据。
- 全新文件中的零配置 Connector 来源尚未验证；本实验依然使用 Kit 现有样例，不代表首版零配置验收已通过。

## 本地插件验证

本实验使用直接可运行的 JavaScript，没有依赖安装或编译步骤。

1. 在 **Figma 桌面端**打开上述 Kit 文档。
2. 通过 Plugins → Development → Import plugin from manifest，选择本目录的 `manifest.json`。
3. 运行 `UE Interaction Kit — Native Connector Probe`，点击“运行验证”。
4. 确认标题包含 `v3`。面板依次测试直接创建、直接克隆、父 Frame 克隆。最后一种路径保留克隆容器，不提取其中的 Connector。如果全部失败，会显示失败结果，不生成矢量替代物。
5. 成功后核对结果中的 `type: CONNECTOR`、端点 Frame ID、字体和线宽。测试区自动放在内容右侧。
6. 关闭插件，再拖动实验区的 Frame A / B，核对连接跟随。此项不能由静态截图代替。

“清理本次测试节点”只清理当前插件会话创建的节点，包括单独的原生连线容器。关闭后如需清理，可删除自己刚生成的命名实验区及连线容器。此按钮不会删除此前 MCP 创建的实验区或原文档节点。

## 正在验证不结束的修复

- UI 按 Figma 官方 `event.data.pluginMessage` 格式接收回执，不额外要求 `event.source === parent`。回归测试复现了有效回执被旧判断忽略的问题。
- 每个操作阶段即时回传。最终结果优先显示 `success`、`error`，并包含阶段和创建路径尝试记录。
- 20 秒未结束时显示超时及最后阶段，不将其记作成功，也不允许在旧请求未结束时重复创建。
- “关闭插件”在等待期间仍可处理。清理操作在运行期间禁用，避免与创建互相干扰。
- 直接创建的 Connector 留在页面层；父 Frame 克隆路径保留原容器。二者都不把原生 Connector 移入测试背景 Frame。
- 用户提供的 console 截图中只有 Figma vendor 的 LaunchDarkly 连接失败信息；探针没有网络请求，不将此日志当作 Connector 失败原因。

`manifest.json` 中的 ID 是本地实验标识，不是 Figma 分配的发布 ID。

## 路径依据

- [官方 createConnector 文档](https://developers.figma.com/docs/plugins/api/properties/figma-createconnector/)：公开 API 标注仅适用于 FigJam。
- [Figma 官方关于 2025 年克隆限制的说明](https://forum.figma.com/ask-the-community-7/has-figma-changed-or-restricted-its-clone-function-api-43505)。
- [SimpleFlow 作者的实现说明](https://notes.designtips.today/simpleflow)：使用内嵌 `fig-kiwi` 数据的 HTML 剪贴板内容，经原生粘贴创建 Connector。采用内部格式，需要验证实际兼容性。
- [用户提供的 Lazy Flow](https://www.figma.com/community/plugin/1603454529247987827)：参考其实际操作；尚未确认其内部实现。
- [公开组件导入 API](https://developers.figma.com/docs/plugins/api/figma/#importcomponentbykeyasynckey-string-promisecomponentnode)：导入的是已发布组件。普通 Public 文档里的任意 Connector 不直接属于该 API 的导入对象；组件包装方式尚未验证。

## 已完成的本地检查

Manifest JSON、文件引用、主脚本及 UI 脚本语法、UI 操作入口检查通过。`node --test experiments/native-connector/probe.test.cjs` 的 8 项回归测试通过，覆盖回执、超时、异常、父容器保留及运行中关闭。模拟测试仅验证程序行为，没有把它们或 MCP 结果记作普通插件创建通过。
