import { cloneNativeShape } from '../../src/plugin/flowchart';

export const seedName = 'UE Interaction Kit / Flowchart Seed v1';
const names = { process: 'UE Flowchart / process', condition: 'UE Flowchart / condition' };
type Kind = keyof typeof names;

export async function prepareSeed(api: PluginAPI) {
  const page = api.currentPage;
  const [document, process, condition] = await Promise.all([
    api.getNodeByIdAsync('7:509'), api.getNodeByIdAsync('30:3869'), api.getNodeByIdAsync('30:3868'),
  ]);
  if (!document || document.name !== '产品交互文档' || process?.type !== 'SHAPE_WITH_TEXT' || condition?.type !== 'SHAPE_WITH_TEXT') {
    throw new Error('准备模板仅能在 Kit 中进行，未找到两个指定原生源节点。');
  }
  if (api.currentPage.id !== page.id) throw new Error('页面已变化，未创建模板。');
  const right = Math.max(0, ...page.children.map(n => n.x + n.width));
  const copies: ShapeWithTextNode[] = [];
  let component: ComponentNode | undefined;
  try {
    component = api.createComponent();
    component.name = seedName;
    component.resize(500, 180);
    component.fills = [];
    component.x = right + 200;
    component.y = 0;
    for (const [index, source] of [process, condition].entries()) {
      const copy = cloneNativeShape(api, source);
      copies.push(copy);
      component.appendChild(copy);
      copy.locked = false;
      copy.name = index === 0 ? names.process : names.condition;
      copy.x = index * 260;
      copy.y = 0;
    }
    api.currentPage.selection = [component];
    api.viewport.scrollAndZoomIntoView([component]);
    api.commitUndo();
    return { id: component.id, key: component.key, name: component.name, children: copies.map(n => ({ id: n.id, type: n.type, name: n.name })) };
  } catch (error) {
    for (const copy of copies) if (!copy.removed) copy.remove();
    if (component && !component.removed) component.remove();
    throw error;
  }
}

export async function importShape(api: PluginAPI, key: string, kind: Kind) {
  if (!/^[a-f0-9]{40}$/i.test(key)) throw new Error('尚未配置已公开发布的模板组件 key；不能把本地 key 或文件 URL 当作已发布来源。');
  const page = api.currentPage;
  const selection = page.selection.map(n => n.id).sort().join(',');
  const center = { ...api.viewport.center };
  let instance: InstanceNode | undefined;
  let frame: FrameNode | undefined;
  const component = await api.importComponentByKeyAsync(key);
  if (api.currentPage.id !== page.id || page.selection.map(n => n.id).sort().join(',') !== selection) {
    throw new Error('导入期间页面或选择已变化，未插入图层。');
  }
  try {
    instance = component.createInstance();
    frame = instance.detachInstance();
    instance = undefined;
    const shape = frame.findOne((n): n is ShapeWithTextNode => n.type === 'SHAPE_WITH_TEXT' && n.name === names[kind]);
    if (!shape) throw new Error('已导入组件未包含预期的原生 Text Shape。');
    // Keep only the chosen shape inside the detached copy before ungrouping.
    // This never writes into the imported main component or the published source.
    for (const child of frame.children) if (child.id !== shape.id) child.remove();
    const released = api.ungroup(frame);
    frame = undefined;
    const node = released.find((n): n is ShapeWithTextNode => n.type === 'SHAPE_WITH_TEXT');
    if (!node) throw new Error('解除模板外层后未保留原生 Text Shape。');
    try {
      node.locked = false;
      node.x = center.x - node.width / 2;
      node.y = center.y - node.height / 2;
      page.selection = [node];
      api.viewport.scrollAndZoomIntoView([node]);
      api.commitUndo();
      return { id: node.id, type: node.type, shapeType: node.shapeType, text: node.text.characters, parentId: node.parent!.id };
    } catch (error) {
      if (!node.removed) node.remove();
      throw error;
    }
  } catch (error) {
    if (instance && !instance.removed) instance.remove();
    if (frame && !frame.removed) frame.remove();
    throw error;
  }
}
