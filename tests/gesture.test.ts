import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gestures } from '../src/gestures.ts';
import { captureGestureTarget, insertGestures } from '../src/plugin/gesture.ts';
import { validateFoundation } from '../src/plugin/foundation.ts';

function fixture() {
  const all: any[] = [];
  let baseline: any[] = [];
  let undos = 0;
  let creates = 0;
  let failSwap = false;
  let failScale = false;
  function container(type: string, id: string, parent?: any) {
    const node: any = { type, id, name: id, parent: null, locked: false, removed: false, children: [], layoutMode: 'NONE',
      absoluteTransform: [[1, 0, 100], [0, 1, 200]], absoluteBoundingBox: { x: 100, y: 200, width: 500, height: 400 },
      appendChild(child: any) {
        if (child.parent) child.parent.children = child.parent.children.filter((item: any) => item !== child);
        child.parent = this; this.children.push(child);
      },
    };
    all.push(node); if (parent) parent.appendChild(node); return node;
  }
  const page = container('PAGE', 'page'); page.selection = [];
  const frame = container('FRAME', 'outer', page);
  const inner = container('FRAME', 'inner', frame);
  const target = container('RECTANGLE', 'target', inner);
  target.absoluteBoundingBox = { x: 130, y: 240, width: 80, height: 40 };
  function instance(id: string, key: string, parent: any = frame) {
    const node: any = { type: 'INSTANCE', id, name: id, parent: null, locked: false, removed: false, width: 160, height: 160,
      main: { key }, relativeTransform: [[1, 0, 0], [0, 1, 0]], layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED', layoutPositioning: 'AUTO',
      absoluteBoundingBox: { x: 20, y: 30, width: 160, height: 160 },
      get x() { return this.relativeTransform[0][2]; }, set x(value: number) { this.relativeTransform[0][2] = value; },
      get y() { return this.relativeTransform[1][2]; }, set y(value: number) { this.relativeTransform[1][2] = value; },
      strokeWeight: 4, childWidth: 80, scales: [] as number[],
      rescale(scale: number) { this.scales.push(scale); this.width *= scale; this.height *= scale; this.strokeWeight *= scale; this.childWidth *= scale; if (failScale) throw new Error('scale failed'); },
      async getMainComponentAsync() { return this.main; },
      swapComponent(component: any) { this.main = component; if (failSwap) throw new Error('swap failed'); this.width = 160; this.height = 160; },
      resize(width: number, height: number) { this.width = width; this.height = height; },
      remove() { this.removed = true; this.parent.children = this.parent.children.filter((item: any) => item !== this); },
    };
    all.push(node); parent.appendChild(node); return node;
  }
  const component: any = { key: gestures[0].componentKey, name: gestures[0].name, createInstance() { return instance('created-' + ++creates, component.key, page); } };
  const api: any = {
    currentPage: page, viewport: { center: { x: 1000, y: 500 } }, importComponentByKeyAsync: async () => component,
    commitUndo() { baseline = all.filter(node => !node.removed).map(node => ({ node, saved: { ...node, ...(node.children ? { children: [...node.children] } : {}), ...(node.relativeTransform ? { relativeTransform: node.relativeTransform.map((row: number[]) => [...row]) } : {}) } })); },
    triggerUndo() {
      undos++;
      const ids = new Set(baseline.map(item => item.node.id));
      for (const node of all) if (!ids.has(node.id)) node.removed = true;
      for (const { node, saved } of baseline) Object.assign(node, saved);
    },
  };
  const foundation = validateFoundation({ type: 'FRAME', id: 'foundation', name: 'UE Interaction Kit · Foundation v1', removed: false, children: [
    { type: 'SHAPE_WITH_TEXT', name: 'ue-kit:process:v1' }, { type: 'SHAPE_WITH_TEXT', name: 'ue-kit:condition:v1' },
    { type: 'FRAME', id: 'carrier', name: 'ue-kit:connector-carrier:v1', children: [{ type: 'CONNECTOR', name: 'ue-kit:connector:v1', connectorStart: {}, connectorEnd: {} }] },
  ] } as any);
  async function run(size?: number) { return insertGestures(api, gestures[0].id, captureGestureTarget(api), foundation, size); }
  return { api, page, frame, inner, target, instance, component, foundation, all, run, failSwap() { failSwap = true; }, failScale() { failScale = true; }, get undos() { return undos; }, get creates() { return creates; } };
}

test('catalog contains 39 unique Library keys and complete local SVGs', () => {
  assert.equal(gestures.length, 39);
  assert.equal(new Set(gestures.map(item => item.componentKey)).size, 39);
  for (const item of gestures) {
    assert.match(item.componentKey, /^[a-f0-9]{40}$/);
    assert.equal(item.width, 160); assert.equal(item.height, 160);
    const svg = readFileSync(new URL(`../src/ui/assets/gestures/${item.id}.svg`, import.meta.url), 'utf8');
    assert.match(svg, /<svg[^>]+width="160"[^>]+height="160"/);
    assert.doesNotMatch(svg, /<script|https?:\/\/(?!www\.w3\.org)/);
  }
});

test('zero selection inserts a remote component at viewport center', async () => {
  const f = fixture(); const [node] = await f.run();
  assert.equal(node.parent, f.page); assert.equal(node.x, 920); assert.equal(node.y, 420);
  assert.equal(node.main.key, gestures[0].componentKey); assert.equal(f.page.children.filter((n: any) => n.type === 'INSTANCE').length, 1);
});

test('nested targets insert into the outermost Frame with absolute positioning', async () => {
  const f = fixture(); f.page.selection = [f.target]; f.frame.layoutMode = 'HORIZONTAL';
  const [node] = await f.run();
  assert.equal(node.parent, f.frame); assert.equal(node.x, 30); assert.equal(node.y, 0);
  assert.equal(node.layoutPositioning, 'ABSOLUTE'); assert.equal(f.frame.children.at(-1), node);
  assert.equal(f.target.parent, f.inner); assert.equal(f.frame.layoutMode, 'HORIZONTAL');
});

test('selecting an outer Frame inserts inside that same Frame', async () => {
  const f = fixture(); f.page.selection = [f.frame];
  const [node] = await f.run(); assert.equal(node.parent, f.frame); assert.equal(node.x, 420); assert.equal(node.y, 320);
});

test('transformed containers use inverse canvas coordinates', async () => {
  const f = fixture(); f.page.selection = [f.target];
  f.frame.absoluteTransform = [[0, -1, 500], [1, 0, 100]];
  f.target.absoluteBoundingBox = { x: 300, y: 300, width: 50, height: 80 };
  const [node] = await f.run(); assert.equal(node.x, 200); assert.equal(node.y, 70);
});

test('mixed selection replaces a manually inserted known gesture in place and adds another', async () => {
  const f = fixture(); const old = f.instance('manual', gestures[1].componentKey);
  old.width = 80; old.height = 100; old.relativeTransform = [[0, -1, 70], [1, 0, 90]];
  const index = f.frame.children.indexOf(old); f.page.selection = [old, f.target];
  const results = await f.run();
  assert.equal(results[0], old); assert.equal(old.parent, f.frame); assert.equal(f.frame.children[index], old);
  assert.equal(old.width, 80); assert.equal(old.height, 100); assert.deepEqual(old.relativeTransform, [[0, -1, 70], [1, 0, 90]]);
  assert.equal(old.main.key, gestures[0].componentKey); assert.equal(results.length, 2);
});

test('unknown component instances are ordinary targets; names do not identify gestures', async () => {
  const f = fixture(); const ordinary = f.instance('gesture-named-frame', 'not-gesture');
  f.page.selection = [ordinary]; const [node] = await f.run();
  assert.notEqual(node.id, ordinary.id); assert.equal(ordinary.main.key, 'not-gesture');
});

test('any mutation failure rolls back the entire batch, including an earlier successful insertion', async () => {
  const f = fixture(); const old = f.instance('old', gestures[1].componentKey);
  old.width = 73; f.page.selection = [f.target, old]; f.failSwap();
  const originalChildren = [...f.frame.children];
  await assert.rejects(f.run(), /swap failed/);
  assert.equal(f.undos, 1); assert.equal(old.main.key, gestures[1].componentKey); assert.equal(old.width, 73);
  assert.deepEqual(f.frame.children, originalChildren); assert.ok(f.all.filter(node => node.id.startsWith('created-')).every(node => node.removed));
});

test('locked and unsupported targets fail before any instance is created', async () => {
  const f = fixture(); f.page.selection = [f.target]; f.inner.locked = true;
  await assert.rejects(f.run(), /锁定/); assert.equal(f.creates, 0); assert.equal(f.undos, 0);
});

test('selection changes during component import cancel the operation', async () => {
  const f = fixture(); f.page.selection = [f.target];
  f.api.importComponentByKeyAsync = async () => { f.page.selection = []; return f.component; };
  await assert.rejects(f.run(), /选择已变化/); assert.equal(f.creates, 0); assert.equal(f.undos, 0);
});

test('invalid options and missing Foundation cannot mutate the canvas', async () => {
  const f = fixture();
  await assert.rejects(insertGestures(f.api, 'unknown', captureGestureTarget(f.api), f.foundation), /未知/);
  (f.foundation.root as any).removed = true;
  await assert.rejects(f.run(), /Foundation 已丢失/); assert.equal(f.creates, 0);
});


test('custom size uses Scale for internal geometry and final viewport placement', async () => {
  const f = fixture(); const [node] = await f.run(80);
  assert.equal(node.width, 80); assert.equal(node.height, 80);
  assert.deepEqual(node.scales, [.5]); assert.equal(node.childWidth, 40); assert.equal(node.strokeWeight, 2);
  assert.equal(node.x, 960); assert.equal(node.y, 460);
});

test('custom size applies to new members of a mixed batch and preserves replacement size', async () => {
  const f = fixture(); const existing = f.instance('existing', gestures[1].componentKey);
  existing.resize(240, 240); f.page.selection = [existing, f.target];
  const [replacement, inserted] = await f.run(320);
  assert.equal(replacement.id, existing.id); assert.equal(replacement.width, 240);
  assert.deepEqual(replacement.scales, []);
  assert.equal(inserted.width, 320); assert.equal(inserted.height, 320);
  assert.equal(inserted.parent, f.frame); assert.equal(inserted.x, -50); assert.equal(inserted.y, -80);
});

test('invalid custom size rejects before importing or writing a node', async () => {
  for (const size of [NaN, Infinity, -1, 0, 1]) {
    const f = fixture(); let imports = 0;
    f.api.importComponentByKeyAsync = async () => { imports++; return f.component; };
    await assert.rejects(f.run(size), /尺寸/); assert.equal(imports, 0); assert.equal(f.creates, 0);
  }
});

test('a Scale failure rolls back the new instance', async () => {
  const f = fixture(); f.failScale();
  await assert.rejects(f.run(80), /scale failed/);
  assert.equal(f.undos, 1); assert.ok(f.all.filter((node: any) => node.id.startsWith('created-')).every((node: any) => node.removed));
});
