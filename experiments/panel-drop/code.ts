import { gestures } from '../../src/gestures';
import { annotationComponentKey } from '../../src/plugin/annotation';
import { findFoundation, validateFoundation } from '../../src/plugin/foundation';
import { cloneNativeShape } from '../../src/plugin/native-shape';

declare const DROP_UI: string;
figma.showUI(DROP_UI, { width: 360, height: 526 });
figma.ui.onmessage = message => {
  if (message?.type === 'ready') figma.ui.postMessage({ type: 'catalog', gestures });
};
let operations = Promise.resolve();

async function insert(event: DropEvent) {
  const page = figma.currentPage;
  const metadata = event.dropMetadata;
  let parent: BaseNode | null = event.node;
  while (parent && !['PAGE', 'FRAME', 'SECTION'].includes(parent.type)) {
    if (['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(parent.type)) throw new Error('请拖到组件外。');
    parent = parent.parent;
  }
  if (!parent || !('appendChild' in parent)) throw new Error('落点无法添加节点。');
  const destination = parent as PageNode | FrameNode | SectionNode;
  const foundation = await findFoundation(figma);
  const assertCurrent = () => {
    if (figma.currentPage !== page || destination.removed) throw new Error('页面或落点已变化。');
    validateFoundation(foundation.root);
    let ancestor: BaseNode | null = destination;
    while (ancestor && ancestor !== page) {
      if (ancestor === foundation.root || ['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(ancestor.type) ||
          ('locked' in ancestor && ancestor.locked)) throw new Error('落点为资源、组件或锁定容器。');
      ancestor = ancestor.parent;
    }
    if (ancestor !== page) throw new Error('落点已移至其他页面。');
  };
  assertCurrent();
  let node: ShapeWithTextNode | InstanceNode | undefined;
  let carrier: FrameNode | undefined;
  try {
    if (metadata.kind === 'process' || metadata.kind === 'condition') {
      node = cloneNativeShape(figma, foundation[metadata.kind as 'process' | 'condition']);
    } else {
      const key = metadata.kind === 'annotation' ? annotationComponentKey :
        gestures.find(item => item.id === metadata.gestureId)?.componentKey;
      if (!key) throw new Error('未知项目。');
      const component = await figma.importComponentByKeyAsync(key);
      assertCurrent();
      if (component.key !== key) throw new Error('组件身份不匹配。');
      node = component.createInstance();
      if (metadata.kind === 'gesture') {
        const size = metadata.size;
        if (!Number.isFinite(size) || size < 1.6) throw new Error('尺寸至少为 1.6px。');
        node.rescale(size / node.width);
      }
    }
    assertCurrent();
    // Native shapes expose no layoutPositioning in the Plugin API.
    // Test an absolute, transparent carrier while retaining the native child.
    if (node.type === 'SHAPE_WITH_TEXT' && destination.type === 'FRAME' && destination.layoutMode !== 'NONE') {
      carrier = figma.createFrame();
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
      if (node.type === 'INSTANCE' && destination.type === 'FRAME' && destination.layoutMode !== 'NONE') node.layoutPositioning = 'ABSOLUTE';
    }
    const placed = carrier ?? node;
    const point = destination === event.node ? { x: event.x, y: event.y } : localPoint(destination, event.absoluteX, event.absoluteY);
    placed.x = point.x - placed.width / 2;
    placed.y = point.y - placed.height / 2;
    figma.currentPage.selection = [node];
    figma.commitUndo();
    figma.ui.postMessage({
      type: 'result',
      id: node.id,
      typeName: node.type,
      parentId: node.parent?.id,
      carrierId: carrier?.id,
      coords: {
        ui: metadata.debug,
        eventNode: event.node.type,
        eventLocal: { x: Math.round(event.x), y: Math.round(event.y) },
        eventAbs: { x: Math.round(event.absoluteX), y: Math.round(event.absoluteY) },
        uiPos: figma.ui.getPosition(),
        zoom: Number(figma.viewport.zoom.toFixed(3)),
        placed: { x: Math.round(placed.x), y: Math.round(placed.y), w: Math.round(placed.width), h: Math.round(placed.height) },
      },
    });
  } catch (error) {
    if (node && !node.removed) node.remove();
    if (carrier && !carrier.removed) carrier.remove();
    throw error;
  }
}

function localPoint(parent: PageNode | FrameNode | SectionNode, x: number, y: number) {
  if (parent.type === 'PAGE') return { x, y };
  const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-8) throw new Error('容器变换不可逆。');
  return { x: (d * (x - e) - c * (y - f)) / determinant, y: (-b * (x - e) + a * (y - f)) / determinant };
}

figma.on('drop', event => {
  if (event.dropMetadata?.source !== 'ue-panel-drop') {
    figma.ui.postMessage({
      type: 'status',
      message: `收到非本插件 drop 事件: ${JSON.stringify({ hasMetadata: Boolean(event.dropMetadata), items: event.items.length, files: event.files.length })}`,
    });
    return true;
  }
  operations = operations.then(() => insert(event)).catch(error => {
    const message = String(error instanceof Error ? error.message : error);
    figma.ui.postMessage({ type: 'status', message: `错误: ${message}` });
    figma.notify(message, { error: true });
  });
  return false;
});
