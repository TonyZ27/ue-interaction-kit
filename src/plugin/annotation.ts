import type { FlowchartInstanceOption } from '../shared';
import { markerNumberProperty } from './annotation-link';
import { captureGestureTarget, outermostPlacementContainer } from './gesture';
import { validateFoundation, type Foundation } from './foundation';

export const annotationComponentKey = '16d1288239717179825058c8078a749f9a2bf2ee';
export const numberComponentKey = 'bf3917393fff7eb1e8d52f506539e5efa42b86a5';
export const captureAnnotationTarget = captureGestureTarget;

export async function importFlowchartInstance(api: PluginAPI, kind: FlowchartInstanceOption) {
  const key = kind === 'number' ? numberComponentKey : annotationComponentKey;
  const component = await api.importComponentByKeyAsync(key);
  if (component.key !== key) throw new Error('导入的组件与 Flowchart 选项不匹配。');
  return component;
}

export function initializeFlowchartInstance(node: InstanceNode, kind: FlowchartInstanceOption) {
  if (kind === 'number') node.setProperties({ [markerNumberProperty]: '00' });
}

export async function insertAnnotations(api: PluginAPI, snapshot: ReturnType<typeof captureAnnotationTarget>, foundation: Foundation, assertActive: () => void = () => {}, kind: FlowchartInstanceOption = 'annotation') {
  const { page, nodes, center } = snapshot;
  const label = kind === 'number' ? '数字编号' : '标注';
  const selectionKey = () => page.selection.map(node => node.id).sort().join(',');
  const assertCurrent = () => {
    assertActive();
    if (api.currentPage.id !== page.id || selectionKey() !== snapshot.selection || nodes.some(node => node.removed)) {
      throw new Error(`页面或选择已变化，未插入${label}，请重试。`);
    }
  };
  assertCurrent();
  const component = await importFlowchartInstance(api, kind);
  assertCurrent();
  if (foundation.root.removed) throw new Error('Foundation 已丢失，请重新初始化。');
  validateFoundation(foundation.root);

  function writable(node: BaseNode, destination = false) {
    let current: BaseNode | null = node;
    while (current && current.type !== 'PAGE') {
      if (current.id === foundation.root.id) throw new Error('Foundation 是资源模板，请返回工作图层操作。');
      if ('locked' in current && current.locked) throw new Error('选中图层或其容器已锁定，请先解锁。');
      if (destination && ['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(current.type)) throw new Error(`无法在组件内部添加${label}，请选择组件外的目标。`);
      current = current.parent;
    }
  }
  const plans = nodes.map(node => {
    writable(node);
    if (['CONNECTOR', 'SLICE'].includes(node.type)) throw new Error('请选择普通图层或组件实例。');
    const bounds = node.absoluteBoundingBox;
    if (!bounds) throw new Error(`选中图层缺少有效边界，无法放置${label}。`);
    const parent = outermostPlacementContainer(node, page);
    writable(parent, true);
    const x = node.absoluteTransform[0][2], y = node.absoluteTransform[1][2];
    if (parent.type === 'PAGE') return { parent, point: { x, y } };
    const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
    const determinant = a * d - b * c;
    if (Math.abs(determinant) < 1e-8) throw new Error(`目标容器的变换不可逆，无法放置${label}。`);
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
      initializeFlowchartInstance(node, kind);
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
