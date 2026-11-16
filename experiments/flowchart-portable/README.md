# Flowchart 跨文件来源实验

## 目标与状态

消费者文件中不存在 Kit 节点时，插件仍可插入原生流程和条件 Text Shape；消费者无需复制源节点、填 key 或启用指定团队库。

**当前只准备了独立实验。没有公开发布的模板 key，不能宣称跨文件或所有账号已经支持。主插件仍保留现有 Kit 实现。**

## 候选路径

1. 开发者在 Kit 中运行“准备模板组件”，使用已验证的分组克隆方法复制两个原生源图层，放入一个专用种子组件；原稿保持原样。
2. 将这个组件复制到仅含模板的专用文件，再发布组件，并核对该文件对目标用户可访问。不把整个 Kit 公开。
3. 在专用文件中选中组件，读取该组件自己的 key，写入本目录 `seed-config.json` 后重新构建。该配置仅供开发者打包，不进入终端用户流程。
4. 在空白消费者文件调用 `importComponentByKeyAsync`，创建实例并解除实例，再保留指定的原生 Text Shape，解除外层，选中结果。

只导入组件，不读取 Kit 文件或 Kit 的本地节点 ID。没有 PAT、个人令牌、匿名内部接口或插件运行时的额外域名权限。组件库导入 API 使用 Figma 当前用户权限。

## 官方依据与待验证条件

- [Plugin API 的组件访问范围](https://developers.figma.com/docs/plugins/)：插件可访问当前文件内或通过组件导入 API 引入的内容。
- [importComponentByKeyAsync](https://developers.figma.com/docs/plugins/api/figma/#importcomponentbykeyasync)：需要已发布组件，不能将本地 key 等同于已发布资源。
- [Publish a library](https://help.figma.com/hc/en-us/articles/360025508373-Publish-a-library)：发布需要相应计划和文件位置；使用者需能访问来源文件。
- [createShapeWithText](https://developers.figma.com/docs/plugins/api/properties/figma-createshapewithtext/)：公开创建 API 仅支持 FigJam。

待核对：公开组件是否可以由组织外账号导入；Starter 消费账号是否可用；导入、解除实例后是否保留 `SHAPE_WITH_TEXT`；是否留下主组件或其他用户不可见的资源；源文件删除或撤回权限时的行为。单账号跨文件成功不能证明所有用户可用。

## 构建与运行

```sh
node --import tsx --test experiments/flowchart-portable/portable.test.ts
npx tsc -p experiments/flowchart-portable/tsconfig.json
node experiments/flowchart-portable/build.mjs
```

导入本目录 `manifest.json`，运行 **UE Interaction Kit — Flowchart Portable Probe**。

- 准备模板只在 Kit 中执行，结果显示组件 id / key 及两个原生子节点。
- 本地组件获得 key 不代表已经发布。复制至新文件后读取新文件中的组件 key，不能继续使用 Kit 本地 key。
- 公开发布模板与创建、操作其他测试文件需取得用户授权；不得自行公开 Kit 或其他文档。
- 发布并配置之后，消费者验证必须在没有 Kit 节点的文件中运行，并使用另一个可访问公开资源、但不是源文件成员的账号验证。
- 两个选项均应返回 `SHAPE_WITH_TEXT`，仅保留选中种类，没有额外副本容器，文字与源样式正确。

## 记录（2026-11-12）

- 已完成候选路径的独立代码与构建入口。
- 模拟测试覆盖不查 Kit 节点、两类原生节点选择、未配置 key、库权限失败、过期选择取消及异常清理。
- 尚未准备或公开发布真实模板组件，也未进行跨文件或跨账号实测。正在等待用户选择专用模板文件的创建及发布方式。
- 验证通过前，不接入主插件，不用普通图形或向量代替原生 Text Shape。
