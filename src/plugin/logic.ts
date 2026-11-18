import { type Draft, type SelectionState } from '../shared';
type Bounds = { x: number; y: number; width: number; height: number };
type Selected = { id: string; type: string; name: string; shapeType?: string; absoluteBoundingBox?: Bounds | null };
const NON_CONNECTABLE_TYPES = new Set(['CONNECTOR', 'GROUP', 'SLICE', 'PAGE', 'DOCUMENT']);

export function isConnectableType(type: string): boolean {
  return !NON_CONNECTABLE_TYPES.has(type);
}

export function isConditionNode(node: { type: string; shapeType?: string }): boolean {
  return node.type === 'SHAPE_WITH_TEXT' && node.shapeType === 'DIAMOND';
}

export function selectionState(nodes: readonly Selected[], previous: SelectionState | undefined, revision: number): SelectionState {
  const base = { revision, ids: nodes.map(n => n.id) };
  if (nodes.length === 0) return { ...base, kind: 'empty', label: '选择两个对象，可框选或 Shift 追加选择' };
  const connectors = nodes.filter(n => n.type === 'CONNECTOR');
  if (connectors.length > 0) {
    return {
      ...base,
      kind: 'connector',
      connectorIds: connectors.map(c => c.id),
      label: connectors.length === 1 ? '编辑选中的 Connector' : `编辑选中的 ${connectors.length} 个 Connector`,
    };
  }
  if (nodes.length === 1 && isConnectableType(nodes[0].type)) return { ...base, kind: 'one', condition: isConditionNode(nodes[0]), label: `起点：${nodes[0].name} · Shift 选择终点` };
  if (nodes.length === 2 && nodes.every(n => isConnectableType(n.type))) {
    const condition = nodes.some(isConditionNode);
    if (previous?.kind === 'one' && base.ids.includes(previous.ids[0])) {
      const start = previous.ids[0];
      return { ...base, ids: [start, base.ids.find(id => id !== start)!], kind: 'pair', condition, label: '已选择起点和终点' };
    }
    const [a, b] = nodes;
    const from = a.absoluteBoundingBox;
    const to = b.absoluteBoundingBox;
    let ordered = [a, b];
    if (from && to) {
      const dx = to.x + to.width / 2 - from.x - from.width / 2;
      const dy = to.y + to.height / 2 - from.y - from.height / 2;
      if ((Math.abs(dx) >= Math.abs(dy) ? dx : dy) < 0) ordered = [b, a];
    }
    return { ...base, ids: ordered.map(n => n.id), kind: 'pair', condition, label: `${ordered[0].name} → ${ordered[1].name}` };
  }
  return { ...base, kind: 'invalid', label: '仅支持两个对象，或原生 Connector' };
}
export function magnets(start: Bounds, end: Bounds): ['LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM', 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM'] {
  const dx = end.x + end.width / 2 - start.x - start.width / 2;
  const dy = end.y + end.height / 2 - start.y - start.height / 2;
  if (Math.abs(dx) / (start.width + end.width || 1) >= Math.abs(dy) / (start.height + end.height || 1)) {
    return dx >= 0 ? ['RIGHT', 'LEFT'] : ['LEFT', 'RIGHT'];
  }
  return dy >= 0 ? ['BOTTOM', 'TOP'] : ['TOP', 'BOTTOM'];
}
export function labelText(draft: Draft): string {
  return [draft.number.trim(), draft.content.trim()].filter(Boolean).join(' · ');
}
export function readLabel(text: string, saved?: Draft): Pick<Draft, 'number' | 'content'> {
  if (saved && labelText(saved) === text) return { number: saved.number, content: saved.content };
  return { number: '', content: text };
}
