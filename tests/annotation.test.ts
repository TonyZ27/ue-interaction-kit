import test from 'node:test';
import assert from 'node:assert/strict';
import { annotationComponentKey, captureAnnotationTarget, insertAnnotations, numberComponentKey } from '../src/plugin/annotation.ts';
import { markerNumberProperty } from '../src/plugin/annotation-link.ts';
import { validateFoundation } from '../src/plugin/foundation.ts';

function fixture() {
  const all: any[] = [];
  let baseline: any[] = [];
  let undos = 0;
  let creates = 0;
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
  target.absoluteTransform = [[1, 0, 130], [0, 1, 240]];
  function instance(id: string, key: string, parent: any = frame) {
    const node: any = { type: 'INSTANCE', id, name: id, parent: null, locked: false, removed: false, width: 120, height: 120,
      main: { key }, relativeTransform: [[1, 0, 0], [0, 1, 0]], layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED', layoutPositioning: 'AUTO',
      absoluteBoundingBox: { x: 20, y: 30, width: 160, height: 160 },
      absoluteTransform: [[1, 0, 20], [0, 1, 30]],
      get x() { return this.relativeTransform[0][2]; }, set x(value: number) { this.relativeTransform[0][2] = value; },
      get y() { return this.relativeTransform[1][2]; }, set y(value: number) { this.relativeTransform[1][2] = value; },
      async getMainComponentAsync() { return this.main; },
      remove() { this.removed = true; this.parent.children = this.parent.children.filter((item: any) => item !== this); },
    };
    all.push(node); parent.appendChild(node); return node;
  }
  const component: any = { key: annotationComponentKey, name: 'Marking', createInstance() { return instance('created-' + ++creates, component.key, page); } };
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
  async function run() { return insertAnnotations(api, captureAnnotationTarget(api), foundation); }
  return { api, page, frame, inner, target, instance, component, foundation, all, run, get undos() { return undos; }, get creates() { return creates; } };
}


test('no selection inserts linked 120px annotation at viewport center', async () => {
  const f = fixture(); const [node] = await f.run();
  assert.equal(node.parent, f.page); assert.equal(node.x, 940); assert.equal(node.y, 440);
  assert.equal(node.main.key, annotationComponentKey);
});

test('clicking the number option imports the Library component and adds an unpaired 00 instance', async () => {
  const f = fixture();
  const mark = f.instance('mark', annotationComponentKey);
  f.page.selection = [mark];
  const number = f.instance('number', numberComponentKey, f.page);
  number.width = number.height = 72;
  number.componentProperties = { [markerNumberProperty]: { type: 'TEXT', value: '1' } };
  number.setProperties = (properties: Record<string, string>) => {
    number.componentProperties[markerNumberProperty].value = properties[markerNumberProperty];
  };
  f.api.importComponentByKeyAsync = async (key: string) => {
    assert.equal(key, numberComponentKey);
    return { key, createInstance: () => number };
  };
  const result = await insertAnnotations(f.api, captureAnnotationTarget(f.api), f.foundation, undefined, 'number');
  assert.deepEqual(result, [number]);
  assert.deepEqual([number.width, number.height, number.x, number.y], [72, 72, -152, -242]);
  assert.equal(number.parent, f.frame);
  assert.equal(number.componentProperties[markerNumberProperty].value, '00');
});

test('annotation bottom-right aligns to nested target origin inside outermost Frame', async () => {
  const f = fixture(); f.page.selection = [f.target]; f.frame.layoutMode = 'HORIZONTAL';
  const [node] = await f.run();
  assert.equal(node.parent, f.frame); assert.equal(node.x, -90); assert.equal(node.y, -80);
  assert.equal(node.layoutPositioning, 'ABSOLUTE'); assert.equal(f.frame.children.at(-1), node);
});

test('transformed container maps target top-left through inverse transform', async () => {
  const f = fixture(); f.page.selection = [f.target];
  f.frame.absoluteTransform = [[0, -1, 500], [1, 0, 100]];
  f.target.absoluteBoundingBox = { x: 300, y: 300, width: 50, height: 80 };
  f.target.absoluteTransform = [[1, 0, 300], [0, 1, 300]];
  const [node] = await f.run(); assert.equal(node.x, 80); assert.equal(node.y, 80);
});

test('selecting annotation or Gesture always inserts without swapping the original', async () => {
  const f = fixture(); const original = f.instance('old', annotationComponentKey);
  const originalTransform = structuredClone(original.relativeTransform);
  f.page.selection = [original, f.target]; const nodes = await f.run();
  assert.equal(nodes.length, 2); assert.equal(f.creates, 2);
  assert.ok(nodes.every(node => node.id !== original.id));
  assert.equal(original.main.key, annotationComponentKey); assert.equal(original.removed, false);
  assert.deepEqual(original.relativeTransform, originalTransform);
});

test('page targets remain on Page; selected outer Frame contains its annotation', async () => {
  const f = fixture(); f.page.appendChild(f.target); f.page.selection = [f.target];
  const [loose] = await f.run(); assert.equal(loose.parent, f.page); assert.equal(loose.x, 10); assert.equal(loose.y, 120);
  f.page.selection = [f.frame]; const [inside] = await f.run();
  assert.equal(inside.parent, f.frame); assert.equal(inside.x, -120); assert.equal(inside.y, -120);
});

test('locked batch rejects before any canvas write', async () => {
  const f = fixture(); f.inner.locked = true; f.page.selection = [f.frame, f.target];
  await assert.rejects(f.run(), /锁定/); assert.equal(f.creates, 0);
});

test('selection or page changing during import rejects before creating instances', async () => {
  for (const changePage of [false, true]) {
    const f = fixture(); f.page.selection = [f.target];
    f.api.importComponentByKeyAsync = async () => {
      if (changePage) f.api.currentPage = { id: 'other' }; else f.page.selection = [];
      return f.component;
    };
    await assert.rejects(f.run(), /选择已变化/); assert.equal(f.creates, 0);
  }
});

test('wrong library identity and deleted Foundation reject before writing', async () => {
  const wrong = fixture(); wrong.component.key = 'wrong';
  await assert.rejects(wrong.run(), /不匹配/); assert.equal(wrong.creates, 0);
  const removed = fixture(); removed.foundation.root.removed = true;
  await assert.rejects(removed.run(), /丢失/); assert.equal(removed.creates, 0);
});

test('a partial batch placement failure rolls back all new results and keeps targets', async () => {
  const f = fixture(); f.page.selection = [f.frame, f.target];
  const append = f.frame.appendChild;
  let calls = 0;
  f.frame.appendChild = function(node: any) { if (++calls === 2) throw new Error('placement failure'); append.call(this, node); };
  await assert.rejects(f.run(), /placement failure/);
  assert.equal(f.undos, 1); assert.ok(f.all.filter((node: any) => node.id.startsWith('created-')).every((node: any) => node.removed));
  assert.equal(f.target.removed, false); assert.equal(f.target.parent, f.inner);
});


test('rotated targets anchor to local origin rather than bounding-box top-left', async () => {
  const f = fixture(); f.page.selection = [f.target];
  f.target.absoluteTransform = [[0, -1, 210], [1, 0, 240]];
  f.target.absoluteBoundingBox = { x: 170, y: 240, width: 40, height: 80 };
  const [node] = await f.run();
  assert.equal(node.x + node.width, 110);
  assert.equal(node.y + node.height, 40);
});
