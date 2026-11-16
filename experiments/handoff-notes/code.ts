import { noteComponentKeys, noteTypes, type NoteDraft, type NoteSize } from './notes';
import { captureNoteTarget, insertNote } from './runtime';

const testName = '[UE Kit 实验] Handoff Notes · 可删除';
const storageKey = 'handoff-notes-probe-v1';
const reportKey = 'handoff-notes-report-v1';
figma.showUI(__html__, { width: 360, height: 560 });
let revision = 0, busy = false;
function selection() {
  try { captureNoteTarget(figma); return { valid: true, reason: '', revision }; }
  catch (error) { return { valid: false, reason: error instanceof Error ? error.message : String(error), revision }; }
}
function refresh() { figma.ui.postMessage({ type: 'note-selection', target: selection() }); }
let watchedPage = figma.currentPage;
watchedPage.on('nodechange', refresh);
figma.on('selectionchange', () => { revision++; refresh(); });
figma.on('currentpagechange', () => {
  watchedPage.off('nodechange', refresh);
  watchedPage = figma.currentPage;
  watchedPage.on('nodechange', refresh);
  revision++; refresh();
});
async function testPage() {
  const page = await figma.getNodeByIdAsync('47:11997');
  if (!figma.root.name.includes('Kit') || page?.type !== 'PAGE' || page.name !== 'Test') throw new Error('本实验仅限指定 Kit / Test 页。');
  if (figma.currentPage.id !== page.id) await figma.setCurrentPageAsync(page);
  return page;
}
interface ExpectedNote { id: string; size: NoteSize; type: NoteDraft['type']; version: string; content: string; href: string; x: number; y: number; width: number; height: number; parentId: string }
const check = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
const close = (a: number, b: number) => Math.abs(a - b) < .1;

async function inspect(frame: FrameNode) {
  const expected = JSON.parse(frame.getPluginData(reportKey) || '[]') as ExpectedNote[];
  check(expected.length === 7, '测试记录不完整，需要重新运行套件。');
  const notes = [];
  for (const spec of expected) {
    const node = await figma.getNodeByIdAsync(spec.id);
    check(node?.type === 'INSTANCE', `缺少实例 ${spec.id}`);
    if (node?.type !== 'INSTANCE') throw new Error('实例已删除。');
    const main = await node.getMainComponentAsync();
    check(main?.key === noteComponentKeys[spec.size] && main.remote, '远程关联错误');
    check(node.locked && node.parent?.id === spec.parentId, '锁定或父级错误');
    check(close(node.width, spec.width) && close(node.height, spec.height), '宽高错误');
    check(close(node.absoluteTransform[0][2], spec.x) && close(node.absoluteTransform[1][2], spec.y), '画布位置错误');
    check(close(node.absoluteTransform[0][0], 1) && close(node.absoluteTransform[1][0], 0), '旋转容器的轴向未抵消');
    const text = (name: string) => node.findOne(child => child.type === 'TEXT' && child.name === name) as TextNode;
    check(text('title').characters === noteTypes.find(type => type.id === spec.type)!.label, 'Type 文案错误');
    check(text('Ver.').characters === `Ver.${spec.version}`, '版本号错误');
    check(text('content').characters === spec.content && text('content').visible === Boolean(spec.content), '说明内容错误');
    check(text('fill-link').parent?.type === 'FRAME' && (text('fill-link').parent as FrameNode).visible === Boolean(spec.href), 'Link 显隐错误');
    const hyperlink = text('fill-link').hyperlink;
    check(spec.href ? hyperlink !== figma.mixed && hyperlink?.type === 'URL' && hyperlink.value === spec.href : hyperlink === null, '链接丢失');
    const fills = node.fills;
    check(Array.isArray(fills) && fills[0]?.type === 'SOLID' && close(fills[0].opacity ?? 1, .16), '背景非 16%');
    if (Array.isArray(fills) && fills[0]?.type === 'SOLID') {
      const hex = noteTypes.find(type => type.id === spec.type)!.color;
      check(close(fills[0].color.r * 255, parseInt(hex.slice(1, 3), 16)) && close(fills[0].color.g * 255, parseInt(hex.slice(3, 5), 16)) && close(fills[0].color.b * 255, parseInt(hex.slice(5, 7), 16)), '背景主色错误');
    }
    notes.push({ ...spec, key: main!.key, remote: main!.remote, locked: node.locked, hyperlink });
  }
  return { success: true, frameId: frame.id, notes };
}

async function run() {
  const page = await testPage();
  // Resolve every size before creating fixtures, so a missing publication leaves no partial area.
  for (const key of Object.values(noteComponentKeys)) {
    const component = await figma.importComponentByKeyAsync(key);
    check(component.key === key, '导入的 Note 组件身份不匹配。');
  }
  const previous = await figma.clientStorage.getAsync(storageKey);
  if (typeof previous === 'string' && await figma.getNodeByIdAsync(previous)) throw new Error('已有本实验测试区（可能是上次失败留下的部分结果），请先点击 Clean probe nodes，再点击 Run native suite。');
  let right = 0;
  for (const node of page.children) { const box = node.absoluteBoundingBox; if (box) right = Math.max(right, box.x + box.width); }
  const frame = figma.createFrame(); frame.name = testName; frame.resize(11000, 16000); frame.x = right + 200; frame.y = 0; frame.clipsContent = false;
  await figma.clientStorage.setAsync(storageKey, frame.id);
  const expected: ExpectedNote[] = [];
  const fixture = (parent: FrameNode, x: number, y: number, width: number, height: number) => {
    const node = figma.createFrame(); parent.appendChild(node); node.x = x; node.y = y; node.resize(width, height); return node;
  };
  async function add(nodes: FrameNode[], draft: NoteDraft) {
    figma.currentPage.selection = nodes;
    const snapshot = captureNoteTarget(figma);
    const before = JSON.stringify(nodes.map(node => ({ id: node.id, parent: node.parent?.id, x: node.x, y: node.y, width: node.width, height: node.height })));
    const result = await insertNote(figma, snapshot, draft);
    check(before === JSON.stringify(nodes.map(node => ({ id: node.id, parent: node.parent?.id, x: node.x, y: node.y, width: node.width, height: node.height }))), '原 Frames 被修改');
    check(snapshot.parent.children[snapshot.parent.children.length - 1]?.id === result.id, 'Note 不是最上层');
    check(nodes.every(node => figma.currentPage.selection.some(selected => selected.id === node.id)), '原选择被改变');
    expected.push({ id: result.id, size: snapshot.size, ...draft, x: snapshot.bounds.x, y: snapshot.bounds.y, width: snapshot.bounds.width, height: snapshot.bounds.height, parentId: result.parent!.id });
    frame.setPluginData(reportKey, JSON.stringify(expected));
    return result;
  }
  const widths = [2560, 2561, 7679, 7680, 800];
  for (let index = 0; index < widths.length; index++) {
    const width = widths[index], y = 600 + index * 2200;
    const first = fixture(frame, 600, y, width / 2 - 100, 800);
    const last = fixture(frame, 600 + width / 2 + 100, y + 100, width / 2 - 100, 800);
    await add([first, last], { type: noteTypes[index].id, version: '1.2.3', content: index === 1 ? '' : '中文交付说明', href: index === 0 ? '' : 'https://www.figma.com/' });
  }
  const auto = fixture(frame, 600, 12000, 1600, 1000); auto.layoutMode = 'HORIZONTAL'; auto.itemSpacing = 100;
  const autoFirst = fixture(auto, 0, 0, 500, 500), autoLast = fixture(auto, 0, 0, 600, 600);
  const autoNote = await add([autoFirst, autoLast], { type: 'Update', version: '2', content: 'Auto layout', href: '' });
  check(autoNote.layoutPositioning === 'ABSOLUTE', 'Auto layout 没有 absolute');
  const rotated = fixture(frame, 4000, 12000, 1600, 1000); rotated.rotation = 30; rotated.clipsContent = false;
  const target = fixture(rotated, 300, 300, 800, 600);
  await add([target], { type: 'New', version: '3.1', content: '旋转容器', href: 'https://www.figma.com/' });
  figma.currentPage.selection = [target]; const stale = captureNoteTarget(figma); figma.currentPage.selection = [];
  let rejected = false;
  try { await insertNote(figma, stale, { type: 'Update', version: '1', content: '', href: '' }); } catch { rejected = true; }
  check(rejected, '过期选择没有拒绝');
  figma.currentPage.selection = [frame]; figma.viewport.scrollAndZoomIntoView([frame]); figma.commitUndo();
  return { ...await inspect(frame), checks: ['three sizes / 2560, 2561, 7679, 7680', 'one note per union', 'all five theme colors', 'empty content hidden', 'native URL / Href off', 'locked / front layer', 'original Frames unchanged', 'Auto layout absolute', 'rotated parent', 'stale selection rejected'] };
}

figma.ui.onmessage = async (message: { type: string; requestId: number; revision: number; draft: NoteDraft }) => {
  if (message.type === 'ready') { refresh(); return; }
  if (busy) return;
  busy = true;
  try {
    if (message.type === 'add-note') {
      await testPage();
      const snapshot = captureNoteTarget(figma), capturedRevision = revision;
      if (message.revision !== capturedRevision) throw new Error('选择已变化，请重试。');
      const node = await insertNote(figma, snapshot, message.draft, () => { if (revision !== capturedRevision) throw new Error('选择已变化，未添加 Note。'); });
      figma.notify('已添加 Handoff Note');
      figma.ui.postMessage({ type: 'note-result', requestId: message.requestId, revision: message.revision, nodeId: node.id, size: snapshot.size });
    } else {
      let result: unknown;
      if (message.type === 'run') result = await run();
      else {
        const page = await testPage(), id = await figma.clientStorage.getAsync(storageKey);
        const node = typeof id === 'string' ? await figma.getNodeByIdAsync(id) : null;
        if (node?.type !== 'FRAME' || node.name !== testName || node.parent !== page) throw new Error('未找到本次实验测试区。');
        if (message.type === 'cleanup') { node.remove(); await figma.clientStorage.deleteAsync(storageKey); figma.commitUndo(); result = { cleaned: id }; }
        else result = await inspect(node);
      }
      figma.ui.postMessage({ type: 'probe-result', requestId: message.requestId, result });
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    figma.ui.postMessage(message.type === 'add-note' ? { type: 'note-result', requestId: message.requestId, revision: message.revision, error: text } : { type: 'probe-result', requestId: message.requestId, result: { success: false, error: text } });
  } finally { busy = false; refresh(); }
};
