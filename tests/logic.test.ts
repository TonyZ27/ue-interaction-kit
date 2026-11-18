import test from 'node:test';
import assert from 'node:assert/strict';
import { labelText, magnets, readLabel, selectionState } from '../src/plugin/logic.ts';
import { emptyDraft, validSettings } from '../src/shared.ts';

const a = { id: 'a', type: 'FRAME', name: 'A' };
const b = { id: 'b', type: 'FRAME', name: 'B' };
test('uses selection chronology even when Figma returns a different array order', () => {
  const first = selectionState([b], undefined, 1);
  assert.deepEqual(selectionState([a, b], first, 2).ids, ['b', 'a']);
});
test('accepts a mouse-selected pair, ordered left to right independently of selection array order', () => {
  const left = { ...a, absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 } };
  const right = { ...b, absoluteBoundingBox: { x: 300, y: 0, width: 100, height: 100 } };
  assert.equal(selectionState([right, left], undefined, 1).kind, 'pair');
  assert.deepEqual(selectionState([right, left], undefined, 1).ids, ['a', 'b']);
  assert.deepEqual(selectionState([right, left], selectionState([{ ...a, id: 'c' }], undefined, 1), 2).ids, ['a', 'b']);
});
test('orders a vertical mouse-selected pair from top to bottom', () => {
  const top = { ...b, absoluteBoundingBox: { x: 0, y: -300, width: 100, height: 100 } };
  const bottom = { ...a, absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 } };
  assert.deepEqual(selectionState([bottom, top], undefined, 1).ids, ['b', 'a']);
});
test('invalid selection never becomes a connectable pair', () => {
  assert.equal(selectionState([a, { ...b, type: 'GROUP' }], undefined, 1).kind, 'invalid');
  assert.equal(selectionState([a, { ...b, type: 'SLICE' }], undefined, 1).kind, 'invalid');
  assert.equal(selectionState([a, b, a], undefined, 1).kind, 'invalid');
  assert.equal(selectionState([], undefined, 1).kind, 'empty');
});
test('accepts TextShape, Text, and other connectable canvas nodes as endpoints', () => {
  const shape = { id: 's1', type: 'SHAPE_WITH_TEXT', name: '流程', absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 60 } };
  const text = { id: 't1', type: 'TEXT', name: '文案', absoluteBoundingBox: { x: 240, y: 0, width: 80, height: 24 } };
  const rect = { id: 'r1', type: 'RECTANGLE', name: '矩形' };
  const instance = { id: 'i1', type: 'INSTANCE', name: '组件实例' };
  assert.equal(selectionState([shape], undefined, 1).kind, 'one');
  assert.equal(selectionState([text], undefined, 1).kind, 'one');
  assert.equal(selectionState([rect], undefined, 1).kind, 'one');
  assert.equal(selectionState([instance], undefined, 1).kind, 'one');
  const pair = selectionState([text, shape], undefined, 2);
  assert.equal(pair.kind, 'pair');
  assert.deepEqual(pair.ids, ['s1', 't1']);
  assert.equal(selectionState([a, shape], undefined, 3).kind, 'pair');
  assert.equal(selectionState([], undefined, 4).label, '选择两个对象，可框选或 Shift 追加选择');
  assert.equal(selectionState([a, { ...b, type: 'GROUP' }], undefined, 5).label, '仅支持两个对象，或原生 Connector');
});
test('multiple nodes containing connector are editable as connector', () => {
  const conn = { id: 'c1', type: 'CONNECTOR', name: 'Connector 1' };
  const stateSingle = selectionState([a, conn, b], undefined, 1);
  assert.equal(stateSingle.kind, 'connector');
  assert.deepEqual(stateSingle.connectorIds, ['c1']);

  const conn2 = { id: 'c2', type: 'CONNECTOR', name: 'Connector 2' };
  const stateMulti = selectionState([a, conn, b, conn2], undefined, 2);
  assert.equal(stateMulti.kind, 'connector');
  assert.deepEqual(stateMulti.connectorIds, ['c1', 'c2']);
});
test('geometric magnets change sides without changing start/end direction', () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  assert.deepEqual(magnets(box, { ...box, x: 300 }), ['RIGHT', 'LEFT']);
  assert.deepEqual(magnets(box, { ...box, x: -300 }), ['LEFT', 'RIGHT']);
  assert.deepEqual(magnets(box, { ...box, y: 300 }), ['BOTTOM', 'TOP']);
  assert.deepEqual(magnets(box, { ...box, y: -300 }), ['TOP', 'BOTTOM']);
});
test('all optional-label combinations produce no automatic number or empty delimiter', () => {
  assert.equal(labelText(emptyDraft), '');
  assert.equal(labelText({ ...emptyDraft, number: 'A-01' }), 'A-01');
  assert.equal(labelText({ ...emptyDraft, content: ' 打开弹窗 ' }), '打开弹窗');
  assert.equal(labelText({ ...emptyDraft, number: '1', content: '说明' }), '1 · 说明');
});
test('only trusts saved field split while native text matches it', () => {
  const saved = { ...emptyDraft, number: '1', content: '说明' };
  assert.deepEqual(readLabel('1 · 说明', saved), { number: '1', content: '说明' });
  assert.deepEqual(readLabel('手动修改 · 其他内容', saved), { number: '', content: '手动修改 · 其他内容' });
});
test('rejects malformed or oversized personal palette', () => {
  assert.equal(validSettings({ auto: true, colors: Array(4).fill({ color: '#3354FF', description: '' }) }), false);
  assert.equal(validSettings({ auto: false, colors: [{ color: 'red', description: '' }] }), false);
  assert.equal(validSettings({ auto: false, colors: [{ color: '#3354FF', description: '' }] }), true);
});

test('condition pairs recognize native diamonds in either direction independently of names', () => {
  const condition = { ...b, type: 'SHAPE_WITH_TEXT', shapeType: 'DIAMOND', name: '改名节点' };
  assert.equal(selectionState([a, condition], undefined, 1).condition, true);
  assert.equal(selectionState([condition, a], selectionState([condition], undefined, 1), 2).condition, true);
  assert.equal(selectionState([condition, { ...condition, id: 'second' }], undefined, 1).condition, true);
  assert.equal(selectionState([a, { ...b, name: '条件' }], undefined, 1).condition, false);
  assert.equal(selectionState([a, { ...condition, shapeType: 'SQUARE' }], undefined, 1).condition, false);
  assert.equal(selectionState([condition], undefined, 1).condition, true);
  assert.equal(selectionState([a], undefined, 1).condition, false);
});
