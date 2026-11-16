# Team Library 跨文件导入实验

## 问题与边界

用现有已发布手势组件验证普通 Figma Design 开发插件能否按 Key 从团队库导入、创建实例、解除副本实例及关闭后保留结果。不修改 Library，不发布任何内容，不接入主插件。此实验不证明原生 Connector / Text Shape 能通过同一链路。

- 只读来源：[UE Interaction Library / 单指单击](https://www.figma.com/design/a5e4KMPtzlA3k18SxpTWUN/UE-Interaction-Library-V1.0.0?node-id=44103-509)。
- 指定运行位置：[Kit / Test](https://www.figma.com/design/CCyBxZhUwZ8zSEUoG7TBMt/UE-Interaction-Kit?node-id=47-11997)。
- 来源 key：`2a7299403aa3a25333b19be0365b37654ebdadd7`，2026-11-12 通过只读查询获得，随后由用户手动运行普通插件验证导入。
- 不读取或修改源组件内容；不创建主组件。测试区包含一个保留关联的手势实例和一个解除实例的副本。
- 所有运行入口先检查 Kit 名称和 Test 页面。清理只删除本实验记录且名称、父页面均匹配的测试区。

## 构建

```sh
node_modules/.bin/tsc -p experiments/team-library/tsconfig.json
node experiments/team-library/build.mjs
```

## 普通插件运行

1. 打开指定 Kit 文件。Plugins → Development → Import plugin from manifest，选择本目录 `manifest.json`。
2. 运行 **UE Interaction Kit — Team Library Probe**，点击“导入并验证手势组件”。
3. 预期面板显示 `success: true`、`stage: import + instance + detach`，`main.key` 与上述 key 相同、`main.remote: true`、左侧节点为 `INSTANCE`、右侧副本为 `FRAME`。同时目视检查两者手势外观正确。
4. 关闭插件，再次运行，点击“检查上次结果”。预期返回 `success: true`、`stage: persistence inspection`，同一个测试区和组件关联仍在。
5. 如需移除测试副本，点击“清理本实验结果”。不会删除来源 Library 组件或其他画布内容。

导入失败时保留面板完整错误；不以本地复制、MCP 运行或浏览器模拟代替成功结果。无库权限、未发布组件、网络失败需分别根据实际错误调查，不自动视为代码缺陷。

## 结果记录（2026-11-12）

- 环境：macOS、Figma Desktop、普通 Design 开发插件；当前账号在指定 Kit 中调用成功。
- 只读获取来源信息成功：`44103:509`、`COMPONENT`、`单指单击` 及上面的 key；Library 未发生写入。
- 实验类型检查、esbuild 构建及根项目 `npm run build` 通过。没有修改主插件源码或入口。
- 自动导入受到文件选择窗口反复关闭的阻碍，随后用户手动导入、运行并提供普通插件面板 JSON，返回 `success: true`、`stage: import + instance + detach`。
- 实测测试区 `50:11998`；实例 `50:11999`，类型 `INSTANCE`、名称“单指单击”、160 × 160；其远程主组件 `30:4225`，`remote: true`，key 与来源匹配。
- 解除副本实例后的节点 `50:12009` 为 `FRAME`，子节点为 `ELLIPSE / touch_single` 和 `FRAME / hand_finger1`。确认当前账号、当前 Kit 的组件导入、实例创建和解除副本实例通过；外观尚无单独目视反馈。
- 尚未返回关闭重开后的 `persistence inspection` 结果；不标记持久化通过。也未验证其他成员、未预先引用该库的全新文件或原生 Connector / Text Shape。
- 原生 Connector / Text Shape 后续需专门的已发布模板才能验证；用户明确要求不修改 Library，因此本轮不添加模板。
