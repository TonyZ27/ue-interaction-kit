import { createNote, type NoteBounds } from './note-component';
import { noteSize, type NoteDraft } from '../notes';

type Destination = FrameNode | SectionNode | PageNode;
function ancestors(node: BaseNode) {
  const result: BaseNode[] = [];
  let current = node.parent;
  while (current) { result.push(current); current = current.parent; }
  return result;
}
function writable(node: BaseNode, resourceId: string) {
  for (const current of [node, ...ancestors(node)]) {
    if (current.type === 'PAGE' && current.name === 'UE Kit · Resources' || current.id === resourceId || current.name === 'UE Interaction Kit · Foundation v1') throw new Error('请选择工作 Frames，不操作资源模板。');
    if ('locked' in current && current.locked) throw new Error('选中 Frame 或其容器已锁定，请先解锁。');
    if (['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(current.type)) throw new Error('请选择组件外的 Frames。');
  }
}
function selectionKey(page: PageNode) { return page.selection.map(node => node.id).sort().join(','); }
function geometry(nodes: readonly FrameNode[]) {
  return JSON.stringify(nodes.map(node => ({ id: node.id, parent: node.parent?.id, bounds: node.absoluteBoundingBox, transform: node.absoluteTransform })));
}

export function captureNoteTarget(api: PluginAPI) {
  const page = api.currentPage;
  if (!page.selection.length || page.selection.some(node => node.type !== 'FRAME')) throw new Error('Select frames to add notes');
  const nodes = [...page.selection] as FrameNode[];
  const resourceId = api.root.getPluginData('ue-foundation-v1');
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const node of nodes) {
    writable(node, resourceId);
    const box = node.absoluteBoundingBox;
    if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) throw new Error('选中 Frame 缺少有效边界。');
    left = Math.min(left, box.x); top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
  }
  const paths = nodes.map(node => new Set(ancestors(node).map(parent => parent.id)));
  const parent = ancestors(nodes[0]).find(node => ['PAGE', 'FRAME', 'SECTION'].includes(node.type) && paths.every(path => path.has(node.id))) as Destination | undefined;
  if (!parent) throw new Error('选中 Frames 没有可写的共同容器。');
  writable(parent, resourceId);
  const size = noteSize(right - left);
  const extra = { Small: 200, Medium: 400, Large: 800 }[size];
  const bounds: NoteBounds = { x: left - extra / 2, y: top - extra / 2, width: right - left + extra, height: bottom - top + extra };
  if (parent.type !== 'PAGE') {
    const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-8) throw new Error('共同容器的变换不可逆。');
    bounds.transform = [[d / det, -c / det, (d * (bounds.x - e) - c * (bounds.y - f)) / det], [-b / det, a / det, (-b * (bounds.x - e) + a * (bounds.y - f)) / det]];
  }
  return { page, nodes, parent, bounds, size, selection: selectionKey(page), geometry: geometry(nodes) };
}

export async function insertNote(api: PluginAPI, snapshot: ReturnType<typeof captureNoteTarget>, draft: NoteDraft, assertRevision: () => void = () => {}) {
  const assertCurrent = () => {
    assertRevision();
    if (api.currentPage.id !== snapshot.page.id || selectionKey(snapshot.page) !== snapshot.selection || snapshot.nodes.some(node => node.removed) || snapshot.parent.removed || geometry(snapshot.nodes) !== snapshot.geometry) throw new Error('页面、选择或 Frame 位置已变化，未添加 Note，请重试。');
    const current = captureNoteTarget(api);
    if (current.parent.id !== snapshot.parent.id) throw new Error('目标容器已变化，请重试。');
  };
  return createNote(api, snapshot.parent, snapshot.bounds, snapshot.size, draft, assertCurrent);
}
