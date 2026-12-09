import { gestures } from '../gestures';
import type { PanelDropMetadata } from '../shared';
import { importFlowchartInstance, initializeFlowchartInstance } from './annotation';
import { validateFoundation, type Foundation } from './foundation';
import { cloneNativeShape, loadShapeFonts, scaleNativeShape } from './native-shape';

function localPoint(parent: PageNode | FrameNode | SectionNode, x: number, y: number) {
  if (parent.type === 'PAGE') return { x, y };
  const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-8) throw new Error('容器变换不可逆。');
  return { x: (d * (x - e) - c * (y - f)) / determinant, y: (-b * (x - e) + a * (y - f)) / determinant };
}

export async function insertPanelDrop(
  api: PluginAPI,
  event: DropEvent,
  metadata: PanelDropMetadata,
  foundation: Foundation,
  assertActive: () => void = () => {},
): Promise<{ node: ShapeWithTextNode | InstanceNode; carrier?: FrameNode }> {
  const page = api.currentPage;
  let parent: BaseNode | null = event.node;
  while (parent && !['PAGE', 'FRAME', 'SECTION'].includes(parent.type)) {
    if (['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(parent.type)) throw new Error('请拖到组件外。');
    parent = parent.parent;
  }
  if (!parent || !('appendChild' in parent)) throw new Error('落点无法添加节点。');
  const destination = parent as PageNode | FrameNode | SectionNode;

  const assertCurrent = () => {
    assertActive();
    if (api.currentPage.id !== page.id || destination.removed) throw new Error('页面或落点已变化。');
    if (foundation.root.removed) throw new Error('Foundation 已丢失，请重新初始化。');
    validateFoundation(foundation.root);
    let ancestor: BaseNode | null = destination;
    while (ancestor && ancestor.id !== page.id) {
      if (
        ancestor.id === foundation.root.id ||
        ['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(ancestor.type) ||
        ('locked' in ancestor && ancestor.locked)
      ) {
        throw new Error('落点为资源、组件或锁定容器。');
      }
      ancestor = ancestor.parent;
    }
    if (!ancestor || ancestor.id !== page.id) throw new Error('落点已移至其他页面。');
  };

  assertCurrent();

  let node: ShapeWithTextNode | InstanceNode | undefined;
  let carrier: FrameNode | undefined;
  try {
    if (metadata.kind === 'process' || metadata.kind === 'condition') {
      const source = foundation[metadata.kind];
      if (source.removed) throw new Error('Foundation 已丢失，请重新初始化。');
      await loadShapeFonts(api, source);
      assertCurrent();
      if (source.removed) throw new Error('Foundation 已丢失，请重新初始化。');
      node = cloneNativeShape(api, source);
      node.locked = false;
      scaleNativeShape(api, node);
    } else if (metadata.card === 'flowchart') {
      const component = await importFlowchartInstance(api, metadata.kind);
      assertCurrent();
      node = component.createInstance();
      initializeFlowchartInstance(node, metadata.kind);
    } else {
      const item = gestures.find(candidate => candidate.id === metadata.gestureId);
      if (!item) throw new Error('未知 Gesture 选项，请重新打开插件。');
      const minimumSize = item.width * 0.01;
      if (metadata.size !== undefined && (!Number.isFinite(metadata.size) || metadata.size < minimumSize)) {
        throw new Error(`Gesture 尺寸必须至少为 ${minimumSize}px。`);
      }
      const component = await api.importComponentByKeyAsync(item.componentKey);
      assertCurrent();
      if (component.key !== item.componentKey) throw new Error('导入的 Gesture 组件与选项不匹配。');
      node = component.createInstance();
      if (metadata.size !== undefined && metadata.size !== node.width) {
        node.rescale(metadata.size / node.width);
      }
    }

    assertCurrent();
    // Native SHAPE_WITH_TEXT nodes expose no layoutPositioning in the Plugin API.
    // Inside Auto Layout, wrap in a transparent, unclipped absolute carrier frame.
    if (node.type === 'SHAPE_WITH_TEXT' && destination.type === 'FRAME' && destination.layoutMode !== 'NONE') {
      carrier = api.createFrame();
      carrier.name = 'UE Drop · absolute native shape';
      carrier.resize(node.width, node.height);
      carrier.fills = [];
      carrier.clipsContent = false;
      destination.appendChild(carrier);
      carrier.layoutPositioning = 'ABSOLUTE';
      carrier.appendChild(node);
      node.x = 0;
      node.y = 0;
    } else {
      destination.appendChild(node);
      if (node.type === 'INSTANCE' && destination.type === 'FRAME' && destination.layoutMode !== 'NONE') {
        node.layoutPositioning = 'ABSOLUTE';
      }
    }

    const placed = carrier ?? node;
    const point = destination.id === event.node.id
      ? { x: event.x, y: event.y }
      : localPoint(destination, event.absoluteX, event.absoluteY);
    placed.x = point.x - placed.width / 2;
    placed.y = point.y - placed.height / 2;
    api.commitUndo();
    return { node, carrier };
  } catch (error) {
    if (node && !node.removed) node.remove();
    if (carrier && !carrier.removed) carrier.remove();
    throw error;
  }
}
