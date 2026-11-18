import { annotationComponentKey } from '../../src/plugin/annotation';
import { validateFoundation } from '../../src/plugin/foundation';

const pageId = '47:11997';
const resourceName = 'UE Kit · Resources';
const areaName = '[UE Kit 实验] Annotation Link · 可删除';
const recordKey = 'annotation-link-probe-record';
const font = { family: 'Noto Sans SC', style: 'Medium' };
const content = '实验正文 · 保持不变';
type Probe = { frameId: string; annotationId: string; connectorId: string; startId: string; endId: string; watchKey?: string; number?: string; events?: string[] };
let watch: { page: PageNode; callback: (event: NodeChangeEvent) => void } | undefined;

figma.showUI(__html__, { width: 475, height: 380 });
function testPage() {
  const page = figma.currentPage;
  if (page.id !== pageId || page.name !== 'Test' || !figma.root.name.includes('Kit')) throw new Error('请切到指定 Kit / Test 页。');
  return page;
}
function stopWatch() {
  if (watch) watch.page.off('nodechange', watch.callback);
  watch = undefined;
}
function properties(annotation: InstanceNode) {
  return Object.fromEntries(Object.entries(annotation.componentProperties).filter(([, p]) => p.type === 'TEXT' || p.type === 'VARIANT').map(([key, p]) => [key, { type: p.type, value: String(p.value) }]));
}
async function lookup() {
  const page = testPage();
  const row = await figma.clientStorage.getAsync(recordKey) as Probe | undefined;
  if (!row) throw new Error('请先 Prepare。');
  const [frame, annotation, connector] = await Promise.all([row.frameId, row.annotationId, row.connectorId].map(id => figma.getNodeByIdAsync(id)));
  if (page !== testPage() || frame?.type !== 'FRAME' || frame.name !== areaName || frame.parent?.id !== page.id ||
      annotation?.type !== 'INSTANCE' || annotation.parent?.id !== frame.id || connector?.type !== 'CONNECTOR' ||
      !('endpointNodeId' in connector.connectorStart) || connector.connectorStart.endpointNodeId !== row.startId ||
      !('endpointNodeId' in connector.connectorEnd) || connector.connectorEnd.endpointNodeId !== row.endId ||
      ![row.startId, row.endId].every(id => frame.children.some(n => n.id === id))) throw new Error('实验节点或端点已变化，请勿对原稿运行。');
  const saved = connector.getPluginData(recordKey);
  return { page, frame, annotation, connector, record: saved ? JSON.parse(saved) as Probe : row };
}
function write(connector: ConnectorNode, number: string) {
  const text = number ? number + ' · ' + content : content;
  connector.text.characters = text;
  connector.text.setRangeListOptions(0, text.length, { type: 'NONE' });
}
async function inspect() {
  const { annotation, connector, record } = await lookup();
  const props = properties(annotation);
  return { phase: 'inspect', evidence: record, properties: props, text: connector.text.characters, nativeType: connector.type,
    matched: !!record.watchKey && props[record.watchKey]?.value === record.number &&
      connector.text.characters === (record.number ? record.number + ' · ' + content : content),
    selection: figma.currentPage.selection.map(n => n.id) };
}
async function prepare() {
  const page = testPage();
  if (page.children.some(n => n.name === areaName)) throw new Error('已有实验区，请用 Inspect 或按说明撤销上一次创建。');
  const resources = figma.root.children.find(p => p.name === resourceName);
  if (!resources) throw new Error('需要已有 Kit Foundation。');
  await resources.loadAsync();
  const source = validateFoundation(resources.children.find(n => n.name === 'UE Interaction Kit · Foundation v1')!).carrier;
  const component = await figma.importComponentByKeyAsync(annotationComponentKey);
  if (!component.remote || component.key !== annotationComponentKey) throw new Error('标注不是预期的远程组件。');
  const sourceText = source.children[0] as ConnectorNode;
  const fonts = sourceText.text.characters ? sourceText.text.getRangeAllFontNames(0, sourceText.text.characters.length) : [];
  await Promise.all([...fonts, font].map(f => figma.loadFontAsync(f)));
  if (page.id !== testPage().id) throw new Error('页面已切换。');
  const frame = figma.createFrame();
  frame.name = areaName; frame.resize(720, 300); frame.clipsContent = false;
  frame.x = page.children.reduce((right, n) => n === frame ? right : Math.max(right, n.x + n.width), 0) + 160;
  const created: SceneNode[] = [frame];
  try {
    const endpoint = (name: string, x: number) => {
      const node = figma.createFrame(); frame.appendChild(node); node.name = name; node.resize(160, 100); node.x = x; node.y = 130; return node;
    };
    const start = endpoint('Probe start', 110), end = endpoint('Probe end', 450);
    const annotation = component.createInstance(); frame.appendChild(annotation); annotation.x = 20; annotation.y = 20;
    const carrier = source.clone(); created.push(carrier); page.appendChild(carrier); carrier.locked = false; carrier.fills = []; carrier.clipsContent = false; carrier.x = frame.x; carrier.y = frame.y;
    const node = carrier.children[0];
    if (node?.type !== 'CONNECTOR') throw new Error('无法克隆原生 Connector。');
    created.push(node);
    node.name = 'Probe native Connector'; node.locked = false;
    node.connectorStart = { endpointNodeId: start.id, magnet: 'RIGHT' };
    node.connectorEnd = { endpointNodeId: end.id, magnet: 'LEFT' };
    node.text.fontName = font; write(node, '02');
    if (!carrier.children.length) carrier.remove();
    const row: Probe = { frameId: frame.id, annotationId: annotation.id, connectorId: node.id, startId: start.id, endId: end.id };
    node.setPluginData(recordKey, JSON.stringify(row));
    await figma.clientStorage.setAsync(recordKey, row);
    figma.commitUndo();
    page.selection = [annotation]; figma.viewport.scrollAndZoomIntoView([frame]);
    return { phase: 'prepared', evidence: row, properties: properties(annotation), text: node.text.characters };
  } catch (error) {
    for (const node of created.reverse()) if (!node.removed) node.remove();
    throw error;
  }
}
async function arm() {
  stopWatch();
  const { page, annotation, connector, record } = await lookup();
  await figma.loadFontAsync(font);
  if (testPage().id !== page.id || annotation.removed || connector.removed) throw new Error('测试对象已失效。');
  let previous = properties(annotation);
  page.selection = [annotation];
  const callback = ({ nodeChanges }: NodeChangeEvent) => {
    if (figma.currentPage.id !== page.id || annotation.removed || connector.removed) return;
    try {
      const relevant = nodeChanges.filter(change => change.id === annotation.id || ('parent' in change.node && change.node.parent?.id === annotation.id));
      if (!relevant.length) return;
      const next = properties(annotation);
      const changed = Object.keys(next).filter(key => next[key].value !== previous[key]?.value);
      previous = next;
      if (changed.length !== 1 || (record.watchKey && record.watchKey !== changed[0])) return;
      record.watchKey = changed[0];
      record.number = next[changed[0]].value;
      record.events = relevant.map(change => change.type === 'PROPERTY_CHANGE' ? change.properties.join(',') : change.type);
      write(connector, record.number);
      connector.setPluginData(recordKey, JSON.stringify(record));
      figma.ui.postMessage({ phase: 'synchronized', evidence: record, properties: next, text: connector.text.characters });
    } catch (error) { figma.ui.postMessage({ phase: 'error', error: String(error) }); }
  };
  page.on('nodechange', callback);
  watch = { page, callback };
  return { phase: 'armed', properties: previous, text: connector.text.characters };
}
let busy = false;
figma.ui.onmessage = async (action: string) => {
  if (busy) return;
  busy = true;
  try {
    if (action === 'prepare') figma.ui.postMessage(await prepare());
    if (action === 'arm') figma.ui.postMessage(await arm());
    if (action === 'inspect') figma.ui.postMessage(await inspect());
  } catch (error) { figma.ui.postMessage({ phase: 'error', error: String(error) }); }
  finally { busy = false; }
};
