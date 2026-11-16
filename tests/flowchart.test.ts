import test from 'node:test';
import assert from 'node:assert/strict';
import { captureFlowchartTarget, insertFlowchart } from '../src/plugin/flowchart.ts';

function fixture() {
  const groups: any[] = [];
  const copies: any[] = [];
  const page: any = { id: 'page', type: 'PAGE', selection: [], children: [], appendChild(node: any) {
    node.parent.children = node.parent.children.filter((n: any) => n !== node);
    this.children.push(node); node.parent = this;
  } };
  const frame: any = { ...page, id: 'frame', type: 'FRAME', width: 600, height: 400, layoutMode: 'HORIZONTAL', children: [] };
  const sources = new Map<string, any>();
  for (const [id, name, shapeType, height] of [['process-seed', '流程', 'SQUARE', 91], ['condition-seed', '条件', 'DIAMOND', 147]] as const) {
    const source = { id, name, shapeType, height, type: 'SHAPE_WITH_TEXT', width: 220, locked: true, parent: page,
      text: { characters: name, fontName: { family: 'Noto Sans SC', style: 'Medium' } }, clone() { throw new Error('Cloning SHAPE_WITH_TEXT nodes is not supported in the current editor'); } };
    sources.set(id, source); page.children.push(source);
  }
  const foundation = { id: 'foundation', type: 'FRAME', name: 'UE Interaction Kit · Foundation v1', children: [
    Object.assign(sources.get('process-seed'), { name: 'ue-kit:process:v1' }),
    Object.assign(sources.get('condition-seed'), { name: 'ue-kit:condition:v1' }),
    { id: 'carrier', name: 'ue-kit:connector-carrier:v1', type: 'FRAME', children: [
      { type: 'CONNECTOR', name: 'ue-kit:connector:v1', connectorStart: {}, connectorEnd: {} },
    ] },
  ] };
  sources.set('foundation', foundation);
  page.findAllWithCriteria = () => [foundation];
  let failClone = false;
  const api: any = {
    currentPage: page,
    root: { getPluginData: () => 'foundation', setPluginData() {} },
    loadFontAsync: async () => {},
    getNodeByIdAsync: async (id: string) => sources.get(id),
    viewport: { center: { x: 1000, y: 500 }, scrollAndZoomIntoView() {} }, commitUndo() {},
    group(nodes: any[], parent: any, index: number) {
      const group: any = { id: 'group-' + groups.length, type: 'GROUP', parent, children: nodes.slice(), removed: false,
        clone() {
          if (failClone) throw new Error('group clone failed');
          const copy = { ...nodes[0], id: 'copy-' + copies.length, removed: false, remove() { this.removed = true; } };
          copies.push(copy); return api.group([copy], parent, parent.children.length);
        },
        remove() { this.removed = true; this.children.forEach((n: any) => { n.removed = true; }); },
      };
      groups.push(group);
      parent.children = parent.children.filter((n: any) => !nodes.includes(n));
      parent.children.splice(index, 0, group); nodes.forEach(n => { n.parent = group; });
      return group;
    },
    ungroup(group: any) {
      const { parent, children } = group;
      parent.children.splice(parent.children.indexOf(group), 1, ...children);
      children.forEach((n: any) => { n.parent = parent; });
      group.children = []; group.removed = true; return children;
    },
  };
  return { api: api as PluginAPI, page, frame, sources, groups, copies, failClone() { failClone = true; } };
}

for (const [kind, sourceId] of [['process', 'process-seed'], ['condition', 'condition-seed']] as const) {
  test(`integrated ${kind} uses native group cloning, restores its source and leaves no group`, async () => {
    const f = fixture(); const originals = f.page.children.slice();
    const result = await insertFlowchart(f.api, kind);
    assert.equal(result.type, 'SHAPE_WITH_TEXT');
    assert.equal(result.parentId, f.page.id);
    assert.equal(f.copies[0].text.characters, f.sources.get(sourceId).text.characters);
    assert.equal(f.copies[0].x, 890);
    assert.equal(f.sources.get(sourceId).locked, true);
    assert.equal(f.sources.get(sourceId).parent, f.page);
    assert.deepEqual(f.page.children.slice(0, 2), originals);
    assert.ok(f.groups.every(g => g.removed));
  });
}

test('integrated insertion targets the captured Frame without changing its layout configuration', async () => {
  const f = fixture(); f.page.selection = [f.frame];
  await insertFlowchart(f.api, 'process');
  assert.equal(f.copies[0].parent, f.frame);
  assert.equal(f.frame.layoutMode, 'HORIZONTAL');
  assert.equal(f.copies[0].x, 190); assert.equal(f.copies[0].y, 154.5);
});

test('integrated insertion cancels a stale target before source mutation', async () => {
  const f = fixture(); const target = captureFlowchartTarget(f.api);
  f.page.selection = [f.frame];
  await assert.rejects(insertFlowchart(f.api, 'condition', target), /选择已变化/);
  assert.equal(f.groups.length, 0);
});

test('integrated group-clone failure restores the original hierarchy and lock state', async () => {
  const f = fixture(); const original = f.page.children.slice(); f.failClone();
  await assert.rejects(insertFlowchart(f.api, 'condition'), /group clone failed/);
  assert.deepEqual(f.page.children, original);
  assert.equal(f.sources.get('condition-seed').locked, true);
  assert.ok(f.groups.every(g => g.removed));
});
