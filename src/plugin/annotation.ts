import { captureGestureTarget } from './gesture';
import { validateFoundation, type Foundation } from './foundation';

export const annotationComponentKey = '16d1288239717179825058c8078a749f9a2bf2ee';
export const captureAnnotationTarget = captureGestureTarget;

export async function insertAnnotations(api: PluginAPI, snapshot: ReturnType<typeof captureAnnotationTarget>, foundation: Foundation, assertActive: () => void = () => {}) {
  const { page, nodes, center } = snapshot;
  const selectionKey = () => page.selection.map(node => node.id).sort().join(',');
  const assertCurrent = () => {
    assertActive();
    if (api.currentPage.id !== page.id || selectionKey() !== snapshot.selection || nodes.some(node => node.removed)) {
      throw new Error('页面或选择已变化，未插入标注，请重试。');
    }
  };
  assertCurrent();
  const component = await api.importComponentByKeyAsync(annotationComponentKey);
  assertCurrent();
  if (component.key !== annotationComponentKey) throw new Error('导入的标注组件与选项不匹配。');
  if (foundation.root.removed) throw new Error('Foundation 已丢失，请重新初始化。');
  validateFoundation(foundation.root);

  function writable(node: BaseNode, destination = false) {
    let current: BaseNode | null = node;
    while (current && current.type !== 'PAGE') {
      if (current.id === foundation.root.id) throw new Error('Foundation 是资源模板，请返回工作图层操作。');
      if ('locked' in current && current.locked) throw new Error('选中图层或其容器已锁定，请先解锁。');
      if (destination && ['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(current.type)) throw new Error('无法在组件内部添加标注，请选择组件外的目标。');
      current = current.parent;
    }
  }
  const plans = nodes.map(node => {
    writable(node);
    if (['CONNECTOR', 'SLICE'].includes(node.type)) throw new Error('请选择普通图层或组件实例。');
    const bounds = node.absoluteBoundingBox;
    if (!bounds) throw new Error('选中图层缺少有效边界，无法放置标注。');
    let parent: FrameNode | PageNode = page;
    let current: BaseNode | null = node;
    while (current && current.type !== 'PAGE') {
      if (current.type === 'FRAME') parent = current;
      current = current.parent;
    }
    writable(parent, true);
    const x = node.absoluteTransform[0][2], y = node.absoluteTransform[1][2];
    if (parent.type === 'PAGE') return { parent, point: { x, y } };
    const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
    const determinant = a * d - b * c;
    if (Math.abs(determinant) < 1e-8) throw new Error('目标容器的变换不可逆，无法放置标注。');
    return { parent, point: { x: (d * (x - e) - c * (y - f)) / determinant, y: (-b * (x - e) + a * (y - f)) / determinant } };
  });
  const insertions = plans.length ? plans : [{ parent: page, point: center }];
  const anchorOffset = nodes.length ? 1 : .5;
  const results: InstanceNode[] = [];
  let changed = false;
  api.commitUndo();
  try {
    for (const plan of insertions) {
      const node = component.createInstance();
      changed = true;
      plan.parent.appendChild(node);
      if (plan.parent.type === 'FRAME' && plan.parent.layoutMode !== 'NONE') node.layoutPositioning = 'ABSOLUTE';
      node.x = plan.point.x - node.width * anchorOffset;
      node.y = plan.point.y - node.height * anchorOffset;
      results.push(node);
    }
    api.commitUndo();
    return results;
  } catch (error) {
    if (changed) api.triggerUndo();
    throw error;
  }
}
