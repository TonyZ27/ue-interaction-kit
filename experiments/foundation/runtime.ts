import { cloneNativeShape } from '../../src/plugin/flowchart';
import { labelText, magnets } from '../../src/plugin/logic';

export const foundationName = 'UE Interaction Kit · Foundation v1';
const cacheKey = 'ue-foundation-v1';
const font = { family: 'Noto Sans SC', style: 'Medium' };
const identity = (api: PluginAPI) => JSON.stringify([api.currentPage.id, api.currentPage.selection.map(n => n.id)]);
export class FoundationError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export function validateFoundation(root: BaseNode) {
  const invalid = () => new FoundationError('INVALID', 'Foundation 模板不完整或版本不兼容。请删除损坏的旧模板，重新粘贴完整 Foundation。');
  if (root.type !== 'FRAME' || root.name !== foundationName) throw invalid();
  const one = (name: string) => {
    const matches = root.children.filter(n => n.name === name);
    if (matches.length !== 1) throw invalid();
    return matches[0];
  };
  const process = one('ue-kit:process:v1');
  const condition = one('ue-kit:condition:v1');
  const carrier = one('ue-kit:connector-carrier:v1');
  if (process.type !== 'SHAPE_WITH_TEXT' || condition.type !== 'SHAPE_WITH_TEXT' || carrier.type !== 'FRAME') throw invalid();
  const connector = carrier.children[0];
  if (carrier.children.length !== 1 || connector?.type !== 'CONNECTOR' || connector.name !== 'ue-kit:connector:v1') throw invalid();
  for (const endpoint of [connector.connectorStart, connector.connectorEnd]) {
    if ('endpointNodeId' in endpoint && endpoint.endpointNodeId && endpoint.endpointNodeId !== carrier.id) throw invalid();
  }
  return { root, process, condition, carrier, connector };
}
export type Foundation = ReturnType<typeof validateFoundation>;

export function chooseFoundation(candidates: BaseNode[]) {
  const unique = [...new Map(candidates.map(n => [n.id, n])).values()];
  if (!unique.length) throw new FoundationError('MISSING', '此文件尚未初始化 Foundation。请复制 Foundation，在画布粘贴后重新检查。');
  if (unique.length > 1) throw new FoundationError('MULTIPLE', '发现多份 Foundation。请保留一份完整模板，再重新检查。');
  return validateFoundation(unique[0]);
}

export async function findFoundation(api: PluginAPI) {
  const page = api.currentPage;
  const cachedId = api.root.getPluginData(cacheKey);
  const cached = cachedId ? await api.getNodeByIdAsync(cachedId) : null;
  if (api.currentPage.id !== page.id) throw new FoundationError('STALE', '页面已切换，请重新检查。');
  const candidates: BaseNode[] = page.findAllWithCriteria({ types: ['FRAME'] })
    .filter(n => n.name.startsWith('UE Interaction Kit · Foundation'));
  if (cached && !cached.removed) candidates.push(cached);
  else {
    // First use (or a deleted cache): discover once across the file, without
    // changing the visible page. Later calls use the document's cached root.
    for (const other of api.root.children) {
      if (other.id === page.id) continue;
      await other.loadAsync();
      if (api.currentPage.id !== page.id) throw new FoundationError('STALE', '页面已切换，请重新检查。');
      candidates.push(...other.findAllWithCriteria({ types: ['FRAME'] }).filter(n => n.name.startsWith('UE Interaction Kit · Foundation')));
    }
  }
  const foundation = chooseFoundation(candidates);
  api.root.setPluginData(cacheKey, foundation.root.id);
  return foundation;
}

async function loadFonts(api: PluginAPI, text: TextSublayerNode) {
  const fonts = text.fontName === api.mixed
    ? (text.characters.length ? text.getRangeAllFontNames(0, text.characters.length) : [])
    : [text.fontName];
  await Promise.all([...fonts, font].map(f => api.loadFontAsync(f)));
}

export async function updateConnector(api: PluginAPI, node: ConnectorNode, number = '', content = '') {
  const request = identity(api);
  // Clearing native Connector text can restore Figma's default Inter Medium.
  await Promise.all([loadFonts(api, node.text), api.loadFontAsync({ family: 'Inter', style: 'Medium' })]);
  if (node.removed || identity(api) !== request) throw new FoundationError('STALE', '选区已变化或连线已删除。');
  const locked = node.locked;
  node.locked = false;
  try {
    const value = labelText({ number, content, color: '#3259FF' });
    if (!node.text.characters.length) node.text.characters = ' ';
    node.text.setRangeListOptions(0, node.text.characters.length, { type: 'NONE' });
    node.text.characters = value;
    node.text.fontName = font;
    node.text.fontSize = 32;
    node.connectorLineType = 'ELBOWED';
    node.connectorStartStrokeCap = 'CIRCLE_FILLED';
    node.connectorEndStrokeCap = 'ARROW_LINES';
    node.strokeWeight = 4;
    node.strokes = [{ type: 'SOLID', color: { r: 50 / 255, g: 89 / 255, b: 1 } }];
    if (value.length) {
      node.text.setRangeListOptions(0, value.length, { type: 'NONE' });
      node.text.setRangeFontName(0, value.length, font);
      node.text.setRangeFontSize(0, value.length, 32);
      node.text.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
      node.text.setRangeFills(0, value.length, [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]);
    }
    node.textBackground.fills = value.length ? [...node.strokes] : [];
  } finally { node.locked = locked; }
}

export async function connect(api: PluginAPI, foundation: Foundation, start: FrameNode, end: FrameNode) {
  const page = api.currentPage;
  const request = identity(api);
  await loadFonts(api, foundation.connector.text);
  if (identity(api) !== request || start.removed || end.removed) throw new FoundationError('STALE', '目标已变化，请重新连接。');
  const duplicate = page.findAllWithCriteria({ types: ['CONNECTOR'] }).find(n =>
    'endpointNodeId' in n.connectorStart && n.connectorStart.endpointNodeId === start.id &&
    'endpointNodeId' in n.connectorEnd && n.connectorEnd.endpointNodeId === end.id);
  if (duplicate) return duplicate;
  let carrier: FrameNode | undefined;
  let node: ConnectorNode | undefined;
  try {
    carrier = foundation.carrier.clone();
    page.appendChild(carrier);
    const copy = carrier.children[0];
    if (copy?.type !== 'CONNECTOR') throw new FoundationError('INVALID', '模板复制后没有原生 Connector。');
    node = copy;
    node.locked = false;
    const [from, to] = magnets(start.absoluteBoundingBox!, end.absoluteBoundingBox!);
    node.connectorStart = { endpointNodeId: start.id, magnet: from };
    node.connectorEnd = { endpointNodeId: end.id, magnet: to };
    await updateConnector(api, node);
    if (!carrier.children.length && node.parent?.id !== carrier.id) carrier.remove();
    return node;
  } catch (error) {
    if (node && !node.removed) node.remove();
    if (carrier && !carrier.removed) carrier.remove();
    throw error;
  }
}

export async function insertShape(api: PluginAPI, foundation: Foundation, kind: 'process' | 'condition', target: PageNode | FrameNode, center = api.viewport.center) {
  const request = identity(api);
  const source = foundation[kind];
  await loadFonts(api, source.text);
  if (identity(api) !== request || target.removed) throw new FoundationError('STALE', '目标已变化，请重新插入。');
  const copy = cloneNativeShape(api, source);
  try {
    target.appendChild(copy);
    copy.locked = false;
    copy.x = target.type === 'FRAME' ? (target.width - copy.width) / 2 : center.x - copy.width / 2;
    copy.y = target.type === 'FRAME' ? (target.height - copy.height) / 2 : center.y - copy.height / 2;
    return copy;
  } catch (error) { if (!copy.removed) copy.remove(); throw error; }
}
