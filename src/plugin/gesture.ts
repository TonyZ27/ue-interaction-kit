import { gestures } from '../gestures';
import { validateFoundation, type Foundation } from './foundation';

const keys = new Set<string>(gestures.map(item => item.componentKey));
const selectionKey = (page: PageNode) => page.selection.map(node => node.id).sort().join(',');

export function captureGestureTarget(api: PluginAPI) {
  const page = api.currentPage;
  return { page, nodes: [...page.selection], selection: selectionKey(page), center: { ...api.viewport.center } };
}

export function outermostPlacementContainer(node: SceneNode, page: PageNode): FrameNode | SectionNode | PageNode {
  let result: FrameNode | SectionNode | PageNode = page;
  let current: BaseNode | null = node;
  while (current && current.type !== 'PAGE') {
    if (current.type === 'FRAME' || current.type === 'SECTION') result = current;
    current = current.parent;
  }
  return result;
}

function writable(node: BaseNode, foundationId: string, destination = false) {
  let current: BaseNode | null = node;
  while (current && current.type !== 'PAGE') {
    if (current.id === foundationId) throw new Error('Foundation 是资源模板，请返回工作图层操作。');
    if ('locked' in current && current.locked) throw new Error('选中图层或其容器已锁定，请先解锁。');
    if (destination && ['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(current.type)) {
      throw new Error('无法在组件内部添加 Gesture，请选择组件外的目标。');
    }
    current = current.parent;
  }
}

function localPoint(parent: FrameNode | SectionNode | PageNode, x: number, y: number) {
  if (parent.type === 'PAGE') return { x, y };
  const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-8) throw new Error('目标容器的变换不可逆，无法放置 Gesture。');
  return { x: (d * (x - e) - c * (y - f)) / determinant, y: (-b * (x - e) + a * (y - f)) / determinant };
}

export async function insertGestures(api: PluginAPI, id: string, snapshot: ReturnType<typeof captureGestureTarget>, foundation: Foundation, size?: number, assertActive: () => void = () => {}) {
  const item = gestures.find(candidate => candidate.id === id);
  if (!item) throw new Error('未知 Gesture 选项，请重新打开插件。');
  if (size !== undefined && (!Number.isFinite(size) || size < item.width * .01)) throw new Error(`Gesture 尺寸必须至少为 ${item.width * .01}px。`);
  const { page, nodes, center } = snapshot;
  const current = () => api.currentPage.id === page.id && selectionKey(page) === snapshot.selection && nodes.every(node => !node.removed);
  const assertCurrent = () => { assertActive(); if (!current()) throw new Error('页面或选择已变化，未修改 Gesture，请重试。'); };
  assertCurrent();
  const mains = await Promise.all(nodes.map(node => node.type === 'INSTANCE' ? node.getMainComponentAsync() : null));
  assertCurrent();
  const component = await api.importComponentByKeyAsync(item.componentKey);
  assertCurrent();
  if (component.key !== item.componentKey) throw new Error('导入的 Gesture 组件与选项不匹配。');
  if (foundation.root.removed) throw new Error('Foundation 已丢失，请重新初始化。');
  validateFoundation(foundation.root);

  // Finish every asynchronous lookup and placement check before any canvas write.
  const plans = nodes.map((node, index) => {
    writable(node, foundation.root.id);
    if (node.type === 'INSTANCE' && mains[index] && keys.has(mains[index]!.key)) return { kind: 'replace' as const, node };
    if (['CONNECTOR', 'SLICE'].includes(node.type)) throw new Error('请选择普通图层或 Gesture 实例。');
    const bounds = node.absoluteBoundingBox;
    if (!bounds) throw new Error('选中图层缺少有效边界，无法放置 Gesture。');
    const parent = outermostPlacementContainer(node, page);
    writable(parent, foundation.root.id, true);
    return { kind: 'insert' as const, parent, point: localPoint(parent, bounds.x + bounds.width, bounds.y + bounds.height) };
  });
  const insertions = plans.length ? plans : [{ kind: 'insert' as const, parent: page, point: center }];
  const results: InstanceNode[] = [];
  let spare: InstanceNode | undefined;
  let changed = false;
  api.commitUndo();
  try {
    // A real instance also establishes a non-empty transaction before a swap
    // can fail. Consume it for the first insertion, or remove it after swaps.
    spare = component.createInstance();
    changed = true;
    for (const plan of insertions) {
      if (plan.kind === 'replace') {
        const node = plan.node;
        const { width, height, layoutSizingHorizontal, layoutSizingVertical } = node;
        const transform = node.relativeTransform.map(row => [...row]) as Transform;
        node.swapComponent(component);
        node.resize(width, height);
        node.layoutSizingHorizontal = layoutSizingHorizontal;
        node.layoutSizingVertical = layoutSizingVertical;
        node.relativeTransform = transform;
        node.name = component.name;
        results.push(node);
      } else {
        const node = spare ?? component.createInstance();
        spare = undefined;
        plan.parent.appendChild(node);
        if (plan.parent.type === 'FRAME' && plan.parent.layoutMode !== 'NONE') node.layoutPositioning = 'ABSOLUTE';
        if (size !== undefined && size !== node.width) node.rescale(size / node.width);
        node.x = plan.point.x - node.width / 2;
        node.y = plan.point.y - node.height / 2;
        results.push(node);
      }
    }
    spare?.remove();
    api.commitUndo();
    return results;
  } catch (error) {
    if (changed) api.triggerUndo();
    throw error;
  }
}
