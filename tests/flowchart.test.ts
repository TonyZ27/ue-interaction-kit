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
    const source = { id, name, shapeType, height, type: 'SHAPE_WITH_TEXT', width: 220, strokeWeight: 2, locked: true, parent: page,
      text: { characters: name, fontName: { family: 'Noto Sans SC', style: 'Medium' }, fontSize: 16, lineHeight: { unit: 'AUTO' } },
      clone() { throw new Error('Cloning SHAPE_WITH_TEXT nodes is not supported in the current editor'); } };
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
          const copy: any = {
            ...nodes[0],
            id: 'copy-' + copies.length,
            removed: false,
            text: {
              ...nodes[0].text,
              setRangeFontSize(_start: number, _end: number, size: number) { this.fontSize = size; },
              setRangeLineHeight(_start: number, _end: number, lh: any) { this.lineHeight = lh; },
            },
            rescale(factor: number) {
              this.width *= factor;
              this.height *= factor;
              if (typeof this.strokeWeight === 'number') this.strokeWeight *= factor;
              if (typeof this.text.fontSize === 'number') this.text.fontSize *= factor;
            },
            resize(w: number, h: number) { this.width = w; this.height = h; },
            remove() { this.removed = true; },
          };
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
    assert.equal(f.copies[0].width, 660);
    assert.equal(f.copies[0].height, f.sources.get(sourceId).height * 3);
    assert.equal(f.copies[0].text.fontSize, 48);
    assert.equal(f.sources.get(sourceId).width, 220);
    assert.equal(f.sources.get(sourceId).text.fontSize, 16);
    assert.equal(f.copies[0].x, 670);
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
  assert.equal(f.copies[0].width, 660); assert.equal(f.copies[0].height, 273);
  assert.equal(f.copies[0].x, -30); assert.equal(f.copies[0].y, 63.5);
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

test('scaleNativeShape falls back to resize, strokeWeight, fontSize, and pixel lineHeight when rescale is unsupported or leaves text unscaled', async () => {
  const { scaleNativeShape } = await import('../src/plugin/native-shape.ts');
  const mixed = Symbol('mixed');
  const api = { mixed } as unknown as PluginAPI;

  // Case 1: rescale throws "not supported" -> falls back to resize + strokeWeight + text fontSize + pixel lineHeight
  const unsupported: any = {
    width: 100, height: 50, strokeWeight: 2,
    text: {
      characters: '条件', fontSize: 16, lineHeight: { unit: 'PIXELS', value: 24 },
      setRangeFontSize(_s: number, _e: number, v: number) { this.fontSize = v; },
      setRangeLineHeight(_s: number, _e: number, v: any) { this.lineHeight = v; },
    },
    rescale() { throw new Error('Rescaling SHAPE_WITH_TEXT nodes is not supported'); },
    resize(w: number, h: number) { this.width = w; this.height = h; },
  };
  scaleNativeShape(api, unsupported, 3);
  assert.equal(unsupported.width, 300);
  assert.equal(unsupported.height, 150);
  assert.equal(unsupported.strokeWeight, 6);
  assert.equal(unsupported.text.fontSize, 48);
  assert.deepEqual(unsupported.text.lineHeight, { unit: 'PIXELS', value: 72 });

  // Case 2: rescale scales box only, leaves mixed range fontSizes unscaled -> scales ranges without double-scaling box
  const rangeSizes = [14, 14, 18];
  const boxOnly: any = {
    width: 200, height: 100,
    text: {
      characters: '流程A', fontSize: mixed, lineHeight: { unit: 'AUTO' },
      getRangeFontSize(s: number, e: number) {
        const set = new Set(rangeSizes.slice(s, e));
        return set.size === 1 ? [...set][0] : mixed;
      },
      setRangeFontSize(s: number, e: number, v: number) {
        for (let i = s; i < e; i++) rangeSizes[i] = v;
      },
    },
    rescale(factor: number) { this.width *= factor; this.height *= factor; },
    resize(w: number, h: number) { this.width = w; this.height = h; },
  };
  scaleNativeShape(api, boxOnly, 3);
  assert.equal(boxOnly.width, 600);
  assert.equal(boxOnly.height, 300);
  assert.deepEqual(rangeSizes, [42, 42, 54]);
});
