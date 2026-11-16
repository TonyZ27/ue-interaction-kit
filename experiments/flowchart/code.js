// Independent ordinary-plugin capability check, not part of the main runtime.
figma.showUI(__html__, { width: 360, height: 320, title: 'Flowchart · 原生 Text Shape 验证' });
const templates = { process: '30:3869', condition: '30:3868' };
const created = [];
let running = false;

function send(message) { figma.ui.postMessage(message); }
function selectionKey(page) { return page.selection.map(n => n.id).sort().join(','); }

function cloneNativeShape(source) {
  try { return { node: source.clone(), method: 'shape.clone' }; }
  catch (error) {
    if (!String(error).includes('Cloning SHAPE_WITH_TEXT nodes is not supported')) throw error;
  }
  send({ type: 'progress', phase: '直接克隆受限，尝试分组克隆' });
  const parent = source.parent;
  const index = parent.children.findIndex(n => n.id === source.id);
  const locked = source.locked;
  let originalGroup;
  let copyGroup;
  try {
    source.locked = false;
    try {
      originalGroup = figma.group([source], parent, index);
      copyGroup = originalGroup.clone();
    } finally {
      // Restore the original even when the clone operation fails.
      if (originalGroup && !originalGroup.removed) figma.ungroup(originalGroup);
      source.locked = locked;
    }
    if (source.parent.id !== parent.id || parent.children.findIndex(n => n.id === source.id) !== index) {
      throw new Error('源图层层级未正确恢复，已停止插入。');
    }
    const copies = figma.ungroup(copyGroup);
    const node = copies.find(n => n.type === 'SHAPE_WITH_TEXT');
    if (!node) throw new Error('分组克隆未保留原生 Text Shape。');
    return { node, method: 'group.clone + ungroup' };
  } catch (error) {
    if (copyGroup && !copyGroup.removed) copyGroup.remove();
    throw error;
  }
}

async function insert(kind) {
  const page = figma.currentPage;
  const selection = selectionKey(page);
  const selected = page.selection;
  const target = selected.length === 1 && selected[0].type === 'FRAME' ? selected[0] : page;
  const center = { ...figma.viewport.center };
  let clone;
  let sourceInfo;
  try {
    send({ type: 'progress', phase: '读取 Kit 源图层' });
    const [document, source] = await Promise.all([
      figma.getNodeByIdAsync('7:509'), figma.getNodeByIdAsync(templates[kind]),
    ]);
    if (!document || document.name !== '产品交互文档') throw new Error('请只在指定的 Kit 文档运行。');
    if (!source || source.type !== 'SHAPE_WITH_TEXT') throw new Error('源图层不存在或不是原生 SHAPE_WITH_TEXT。');
    sourceInfo = { id: source.id, type: source.type, name: source.name, parentId: source.parent?.id };
    if (figma.currentPage.id !== page.id || selectionKey(page) !== selection || target.removed) {
      throw new Error('读取期间选择或页面发生变化，未插入，请重试。');
    }
    send({ type: 'progress', phase: '克隆原生 Text Shape' });
    const copied = cloneNativeShape(source);
    clone = copied.node;
    if (clone.removed || clone.type !== 'SHAPE_WITH_TEXT') throw new Error('未保留有效的原生 Text Shape。');
    target.appendChild(clone);
    clone.locked = false;
    if (target.type === 'FRAME') {
      clone.x = (target.width - clone.width) / 2;
      clone.y = (target.height - clone.height) / 2;
    } else {
      clone.x = center.x - clone.width / 2;
      clone.y = center.y - clone.height / 2;
    }
    // No text/font/style mutations: copy the specified native source as-is.
    figma.currentPage.selection = [clone];
    figma.viewport.scrollAndZoomIntoView([clone]);
    figma.commitUndo();
    created.push(clone);
    send({ type: 'result', build: 'flowchart-probe-2', method: copied.method, success: true, kind, source: sourceInfo, node: {
      id: clone.id, type: clone.type, parentId: clone.parent.id,
      shapeType: clone.shapeType, width: clone.width, height: clone.height,
      text: clone.text.characters,
    } });
  } catch (error) {
    if (clone && !clone.removed) clone.remove();
    send({ type: 'result', build: 'flowchart-probe-2', success: false, kind, source: sourceInfo, error: String(error) });
  }
}

figma.ui.onmessage = async message => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'close') return figma.closePlugin();
  if (running) return;
  if (message.type === 'cleanup') {
    for (const node of created) if (!node.removed) node.remove();
    created.length = 0;
    send({ type: 'result', success: true, cleaned: true });
    return;
  }
  if (message.type !== 'insert' || !Object.prototype.hasOwnProperty.call(templates, message.kind)) return;
  running = true;
  try { await insert(message.kind); } finally { running = false; }
};
