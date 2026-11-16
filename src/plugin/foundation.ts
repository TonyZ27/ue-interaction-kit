export const foundationName = 'UE Interaction Kit · Foundation v1';
const cacheKey = 'ue-foundation-v1';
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
  if (!unique.length) throw new FoundationError('MISSING', '此文件尚未初始化 Foundation。请复制 Foundation，在画布粘贴后继续。');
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


const resourceKey = 'ue-resources-page-v1';
const tutorialKey = 'ue-tutorial-v1';
export const resourcePageName = 'UE Kit · Resources';

// Only the validated Foundation is moved; the user's current page stays active.
export async function archiveFoundation(api: PluginAPI, foundation: Foundation) {
  const page = api.currentPage;
  const resourceId = api.root.getPluginData(resourceKey);
  const cached = resourceId ? await api.getNodeByIdAsync(resourceId) : null;
  const resource = cached?.type === 'PAGE' ? cached : undefined;
  if (resource) await resource.loadAsync();
  if (api.currentPage.id !== page.id) throw new FoundationError('STALE', '页面已切换，请重新检查。');
  if (resource && foundation.root.parent?.id === resource.id && resource.children.some(n => n.getPluginData(tutorialKey) === 'v1')) return;
  await api.loadFontAsync({ family: 'Inter', style: 'Regular' });
  if (api.currentPage.id !== page.id || foundation.root.removed) throw new FoundationError('STALE', '页面或 Foundation 已变化，请重新检查。');
  validateFoundation(foundation.root);
  const destination = resource ?? api.createPage();
  if (!resource) {
    destination.name = resourcePageName;
    api.root.setPluginData(resourceKey, destination.id);
  }
  const root = foundation.root;
  if (root.parent?.id !== destination.id) {
    const locked = root.locked;
    try {
      root.locked = false;
      destination.appendChild(root);
      root.x = 0; root.y = 200;
    } finally { root.locked = locked; }
  }
  if (!destination.children.some(n => n.getPluginData(tutorialKey) === 'v1')) {
    const tutorial = api.createText();
    destination.appendChild(tutorial);
    tutorial.name = 'UE Kit · Tutorial · TODO';
    tutorial.fontName = { family: 'Inter', style: 'Regular' };
    tutorial.fontSize = 16;
    tutorial.characters = 'UE Interaction Kit · Foundation & Tutorial\n\nTODO: Tutorial content and walkthrough.\nKeep this page to use Connector and Flowchart throughout this file.';
    tutorial.x = 0; tutorial.y = 0;
    tutorial.setPluginData(tutorialKey, 'v1');
  }
  api.commitUndo();
}
