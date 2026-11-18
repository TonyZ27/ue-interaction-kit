# Annotation 编号关联：原生实验

验证普通 Figma Design 开发插件是否能捕获 Kit 标注右侧编号属性的修改，只更新关联原生 Connector 的编号，并在插件重开后读回该关系。实验不接入主插件；HTML demo 不是原生运行证据。

## 运行

1. 从仓库根目录运行 `node experiments/annotation-link/build.mjs`。在 Figma 桌面端通过 Plugins → Development → Import plugin from manifest 导入本目录的 `manifest.json`。
2. 在指定 UE Interaction Kit 的 **Test** 页（`47:11997`，已经初始化 Foundation）运行 **UE Interaction Kit — Annotation Link Probe**，点击 **Prepare**。工具只在该页新建命名实验区，克隆 Foundation Connector 并添加一个 Library 标注实例。请保留 Prepare 输出。
3. 点击 **Arm property watch**。保持实验打开，只在 Figma 右侧修改已选中标注的「编号」属性（换一个可用值）。保留 synchronized JSON；不要在实验期间修改同实例的其他属性。再修改一次，确认同一属性仍会同步。
4. 在 Figma 中撤销一次改号，观察标注和 Connector 是否恢复为一致编号，记录实际表现。关闭并重开实验插件，仍在 Test 页点击 **Inspect**，保留 JSON；检查 `matched: true`。
5. 实验区名为 `[UE Kit 实验] Annotation Link · 可删除`；验证后可手动删除本次创建的测试 Connector 和实验框。不要删除资源页或 Library 原稿。

## 通过标准与状态

- 右侧修改后得到 `phase: "synchronized"`，记录的组件属性键、属性类型、事件和原生标签一致。正文 `实验正文 · 保持不变` 不变。
- Inspect 返回原生 `CONNECTOR`、同一对端点、同一实例及 `matched: true`。普通插件重开后读取同样的关系；记录撤销是否在一次操作内恢复一致。
- 2026-11-17：独立构建及类型检查通过。macOS Figma 开发插件导入窗口已经选中本实验 manifest，但 Open 禁用，未运行 Prepare。没有普通开发插件证据；主面板和运行端保持未接入。关闭插件后的实时同步、徽标随线移动不属于该实验。

用户随后提供了普通开发插件的两份回执，见 `user-evidence.json`。事件为 `componentProperties`，编号属性 `##44376:3` 是 TEXT；现场回执中编号 4 已写入原生连线，Inspect 回执显示另一组实验节点恢复后编号 3 一致、正文不变。两组节点 ID 不同，不作为同一组节点前后对比；暂无撤销结果。
