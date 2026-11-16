import type { FlowchartKind, FlowchartNodeInfo } from '../shared';

import { findFoundation, validateFoundation } from './foundation';
import { cloneNativeShape } from './native-shape';
export { cloneNativeShape } from './native-shape';
const selectionKey = (page: PageNode) => page.selection.map(n => n.id).sort().join(',');

export function captureFlowchartTarget(api: PluginAPI) {
  const page = api.currentPage;
  const selected = page.selection;
  return {
    page, selection: selectionKey(page), center: { ...api.viewport.center },
    target: selected.length === 1 && selected[0].type === 'FRAME' ? selected[0] : page,
  };
}


export async function insertFlowchart(api: PluginAPI, kind: FlowchartKind, snapshot = captureFlowchartTarget(api), assertActive: () => void = () => {}): Promise<FlowchartNodeInfo> {
  const { page, selection, center, target } = snapshot;
  let clone: ShapeWithTextNode | undefined;
  try {
    assertActive();
    const foundation = await findFoundation(api);
    const source = foundation[kind];
    const fonts = source.text.fontName === api.mixed
      ? (source.text.characters.length ? source.text.getRangeAllFontNames(0, source.text.characters.length) : [])
      : [source.text.fontName];
    await Promise.all(fonts.map(font => api.loadFontAsync(font)));
    assertActive();
    if (foundation.root.removed || source.removed) throw new Error('Foundation 已丢失，请重新初始化。');
    validateFoundation(foundation.root);
    let ancestor: BaseNode | null = target;
    while (ancestor) {
      if (ancestor.id === foundation.root.id) throw new Error('Foundation 是资源模板，请返回工作画布操作。');
      ancestor = ancestor.parent;
    }
    if (api.currentPage.id !== page.id || selectionKey(page) !== selection || target.removed) {
      throw new Error('页面或选择已变化，未插入，请重试。');
    }
    clone = cloneNativeShape(api, source);
    target.appendChild(clone);
    clone.locked = false;
    if (target.type === 'FRAME') {
      clone.x = (target.width - clone.width) / 2;
      clone.y = (target.height - clone.height) / 2;
    } else {
      clone.x = center.x - clone.width / 2;
      clone.y = center.y - clone.height / 2;
    }
    api.currentPage.selection = [clone];
    api.viewport.scrollAndZoomIntoView([clone]);
    api.commitUndo();
    return { id: clone.id, type: clone.type, name: clone.name, parentId: clone.parent!.id };
  } catch (error) {
    if (clone && !clone.removed) clone.remove();
    throw error;
  }
}
