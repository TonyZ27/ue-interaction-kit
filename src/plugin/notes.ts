import { foundationName, foundationTutorialName, resourcePageName } from './foundation';
import { createNote, readNoteDraft, updateNoteInstance, type NoteBounds } from './note-component';
import { noteComponentKeys, noteSize, type NoteDraft } from '../notes';

const noteKeySet = new Set<string>(Object.values(noteComponentKeys));

type Destination = FrameNode | SectionNode | PageNode;
function ancestors(node: BaseNode) {
  const result: BaseNode[] = [];
  let current = node.parent;
  while (current) { result.push(current); current = current.parent; }
  return result;
}
const isComponentBoundary = (node: BaseNode) => ['INSTANCE', 'COMPONENT', 'COMPONENT_SET'].includes(node.type);

function writable(node: BaseNode, resourceId: string, mode: 'add-target' | 'destination' | 'update-note') {
  for (const current of [node, ...ancestors(node)]) {
    if (current.type === 'PAGE' && (current.name === resourcePageName || current.name === 'UE Kit · Resources') || current.id === resourceId || (current.name === foundationName || current.name === foundationTutorialName)) throw new Error(mode === 'update-note' ? '请选择工作 Note，不操作资源模板。' : '请选择工作图层，不操作资源模板。');
    if (mode === 'update-note' && current === node) continue;
    if ('locked' in current && current.locked) throw new Error('选中图层或其容器已锁定，请先解锁。');
    if (mode !== 'add-target' && isComponentBoundary(current)) throw new Error(mode === 'update-note' ? '请选择嵌套组件外的 Note。' : '无法在组件内部添加 Note。');
  }
}
function selectionKey(page: PageNode) { return page.selection.map(node => node.id).sort().join(','); }
function geometry(nodes: readonly SceneNode[]) {
  return JSON.stringify(nodes.map(node => ({ id: node.id, parent: node.parent?.id, bounds: node.absoluteBoundingBox, transform: node.absoluteTransform })));
}
async function isNoteInstance(node: SceneNode) {
  return node.type === 'INSTANCE' && typeof node.getMainComponentAsync === 'function' && noteKeySet.has((await node.getMainComponentAsync())?.key ?? '');
}

export function captureNoteTarget(api: PluginAPI) {
  const page = api.currentPage;
  if (!page.selection.length) throw new Error('Select layers to add notes');
  const nodes = [...page.selection];
  const resourceId = api.root.getPluginData('ue-foundation-v1');
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const node of nodes) {
    writable(node, resourceId, 'add-target');
    const box = node.absoluteBoundingBox;
    if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width < 0 || box.height < 0) throw new Error('选中图层缺少有效边界。');
    left = Math.min(left, box.x); top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
  }
  const paths = nodes.map(node => new Set(ancestors(node).map(parent => parent.id)));
  let parent: Destination | undefined;
  for (const candidate of ancestors(nodes[0]).reverse()) {
    if (isComponentBoundary(candidate)) break;
    if ((candidate.type === 'PAGE' || candidate.type === 'FRAME' || candidate.type === 'SECTION') &&
        paths.every(path => path.has(candidate.id))) parent = candidate;
  }
  if (!parent) throw new Error('选中图层没有可写的共同容器。');
  writable(parent, resourceId, 'destination');
  const size = noteSize(right - left);
  const extra = { Small: 200, Medium: 400, Large: 800 }[size];
  const bounds: NoteBounds = { x: left - extra / 2, y: top - extra / 2, width: right - left + extra, height: bottom - top + extra };
  if (parent.type !== 'PAGE') {
    const [[a, c, e], [b, d, f]] = parent.absoluteTransform;
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-8) throw new Error('共同容器的变换不可逆。');
    bounds.transform = [[d / det, -c / det, (d * (bounds.x - e) - c * (bounds.y - f)) / det], [-b / det, a / det, (-b * (bounds.x - e) + a * (bounds.y - f)) / det]];
  }
  return { kind: 'add' as const, page, nodes, parent, bounds, size, selection: selectionKey(page), geometry: geometry(nodes) };
}

export async function captureExistingNoteTarget(api: PluginAPI) {
  const page = api.currentPage;
  const node = page.selection[0];
  if (page.selection.length !== 1 || !node || !(await isNoteInstance(node))) throw new Error('请选择单个 Handoff Note 组件。');
  const instance = node as InstanceNode;
  const resourceId = api.root.getPluginData('ue-foundation-v1');
  writable(instance, resourceId, 'update-note');
  return { kind: 'update' as const, page, instance, parentId: instance.parent?.id, draft: readNoteDraft(instance), selection: selectionKey(page) };
}

export async function inspectNoteSelection(api: PluginAPI): Promise<{ valid: boolean; mode: 'add' | 'update'; reason: string; draft?: NoteDraft }> {
  const selection = api.currentPage.selection;
  if (selection.length === 1 && selection[0].type === 'INSTANCE' && await isNoteInstance(selection[0])) {
    try {
      const target = await captureExistingNoteTarget(api);
      return { valid: true, mode: 'update', reason: '', draft: target.draft };
    } catch (error) {
      return { valid: false, mode: 'update', reason: error instanceof Error ? error.message : String(error) };
    }
  }
  try {
    captureNoteTarget(api);
    return { valid: true, mode: 'add', reason: '' };
  } catch (error) {
    return { valid: false, mode: 'add', reason: error instanceof Error ? error.message : String(error) };
  }
}

export async function insertNote(api: PluginAPI, snapshot: ReturnType<typeof captureNoteTarget>, draft: NoteDraft, assertRevision: () => void = () => {}) {
  const assertCurrent = () => {
    assertRevision();
    if (api.currentPage.id !== snapshot.page.id || selectionKey(snapshot.page) !== snapshot.selection || snapshot.nodes.some(node => node.removed) || snapshot.parent.removed || geometry(snapshot.nodes) !== snapshot.geometry) throw new Error('页面、选择或图层位置已变化，未添加 Note，请重试。');
    const current = captureNoteTarget(api);
    if (current.parent.id !== snapshot.parent.id) throw new Error('目标容器已变化，请重试。');
  };
  return createNote(api, snapshot.parent, snapshot.bounds, snapshot.size, draft, assertCurrent);
}

export async function updateNote(api: PluginAPI, snapshot: Awaited<ReturnType<typeof captureExistingNoteTarget>>, draft: NoteDraft, assertRevision: () => void = () => {}) {
  const assertCurrent = () => {
    assertRevision();
    if (api.currentPage.id !== snapshot.page.id || selectionKey(snapshot.page) !== snapshot.selection || snapshot.instance.removed || snapshot.instance.parent?.id !== snapshot.parentId) throw new Error('页面或 Note 选择已变化，未更新 Note，请重试。');
    writable(snapshot.instance, api.root.getPluginData('ue-foundation-v1'), 'update-note');
  };
  return updateNoteInstance(api, snapshot.instance, draft, assertCurrent);
}
