import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseFoundation, findFoundation, foundationName, FoundationError, validateFoundation, connect, insertShape, updateConnector } from './runtime';

function fixture() {
  const connector = { id: 'native', type: 'CONNECTOR', name: 'ue-kit:connector:v1', connectorStart: { endpointNodeId: 'carrier' }, connectorEnd: { endpointNodeId: 'carrier' } };
  const carrier = { id: 'carrier', type: 'FRAME', name: 'ue-kit:connector-carrier:v1', children: [connector] };
  const root = { id: 'pasted-new-id', type: 'FRAME', name: foundationName, children: [
    { id: 'p', type: 'SHAPE_WITH_TEXT', name: 'ue-kit:process:v1' },
    { id: 'c', type: 'SHAPE_WITH_TEXT', name: 'ue-kit:condition:v1' }, carrier,
  ] };
  return { root: root as unknown as FrameNode, connector, carrier };
}
const code = (expected: string) => (error: unknown) => error instanceof FoundationError && error.code === expected;

test('pasted IDs may change; native roles are identified without Kit IDs', () => {
  const { root } = fixture();
  assert.equal(validateFoundation(root).connector.id, 'native');
});
test('missing Foundation requests initialization', () => assert.throws(() => chooseFoundation([]), code('MISSING')));
test('duplicate Foundation is rejected rather than chosen arbitrarily', () => {
  const { root } = fixture();
  assert.throws(() => chooseFoundation([root, { ...root, id: 'second' } as FrameNode]), code('MULTIPLE'));
  assert.equal(chooseFoundation([root, root]).root.id, root.id);
});
test('missing native role, incompatible version and external endpoint are rejected', () => {
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => (f.root.children as SceneNode[]).pop(),
    (f: ReturnType<typeof fixture>) => f.root.name = 'UE Interaction Kit · Foundation v2',
    (f: ReturnType<typeof fixture>) => f.connector.connectorStart.endpointNodeId = 'foreign-original-id',
    (f: ReturnType<typeof fixture>) => f.connector.type = 'VECTOR',
  ]) {
    const f = fixture(); mutate(f);
    assert.throws(() => validateFoundation(f.root), code('INVALID'));
  }
});
test('document cache locates Foundation from another page; stale deleted cache recovers with missing state', async () => {
  const { root } = fixture();
  let cached = root.id;
  let exists = true;
  const page = { id: 'page-2', findAllWithCriteria: () => [] };
  const api = { currentPage: page, root: { children: [page], getPluginData: () => cached, setPluginData: (_k: string, id: string) => cached = id },
    getNodeByIdAsync: async (id: string) => { assert.equal(id, root.id); return exists ? root : null; } } as unknown as PluginAPI;
  assert.equal((await findFoundation(api)).root.id, root.id);
  exists = false;
  await assert.rejects(findFoundation(api), code('MISSING'));
});
test('page switch during discovery cancels instead of caching a wrong page', async () => {
  const api = { currentPage: { id: 'initial' }, root: { getPluginData: () => 'cached' },
    getNodeByIdAsync: async () => { api.currentPage = { id: 'changed' }; return fixture().root; } };
  await assert.rejects(findFoundation(api as unknown as PluginAPI), code('STALE'));
});
test('empty Connector does not read an empty font range and removes inherited list marker', async () => {
  let characters = '';
  let listCalls = 0;
  const text = { fontName: Symbol.for('mixed'), getRangeAllFontNames: () => { throw new Error('empty range'); },
    get characters() { return characters; }, set characters(value: string) { characters = value; },
    setRangeListOptions(start: number, end: number) { assert.ok(end > start); listCalls++; },
    setRangeFontName() {}, setRangeFontSize() {}, setRangeFills() {}, fills: [] };
  const node = { text, locked: true, textBackground: { fills: [{}] }, removed: false } as unknown as ConnectorNode;
  const api = { currentPage: { id: 'page', selection: [] }, mixed: Symbol.for('mixed'), loadFontAsync: async () => {} } as unknown as PluginAPI;
  await updateConnector(api, node);
  assert.equal(text.characters, ''); assert.equal(listCalls, 1); assert.equal(node.locked, true);
  assert.deepEqual(node.textBackground.fills, []);
  await updateConnector(api, node, '1', '中文内容');
  assert.equal(text.characters, '1 · 中文内容'); assert.equal(node.text.fontName !== api.mixed && node.text.fontName.style, 'Medium');
});
test('clearing a Connector label loads the Inter Medium font restored by Figma', async () => {
  const loaded = new Set<string>();
  let characters = '模板';
  let currentFont = { family: 'Noto Sans SC', style: 'Medium' };
  const key = (value: FontName) => `${value.family} ${value.style}`;
  const text = {
    get characters() { return characters; },
    set characters(value: string) {
      characters = value;
      if (!value) currentFont = { family: 'Inter', style: 'Medium' };
    },
    get fontName() { return currentFont; },
    set fontName(value: FontName) {
      assert.ok(loaded.has(key(currentFont)), `unloaded font ${key(currentFont)}`);
      assert.ok(loaded.has(key(value)));
      currentFont = value;
    },
    setRangeListOptions() {}, setRangeFontName() {}, setRangeFontSize() {}, setRangeFills() {},
  };
  const node = { text, locked: true, textBackground: { fills: [] }, removed: false } as unknown as ConnectorNode;
  const api = { currentPage: { id: 'page', selection: [] },
    loadFontAsync: async (value: FontName) => { loaded.add(key(value)); } } as unknown as PluginAPI;
  await updateConnector(api, node);
  assert.equal(characters, '');
  assert.deepEqual(currentFont, { family: 'Noto Sans SC', style: 'Medium' });
  assert.equal(node.locked, true);
  await updateConnector(api, node, '1', '中文内容');
  await updateConnector(api, node);
  assert.equal(characters, '');
});
test('font failure before Connector clone creates no output', async () => {
  const f = validateFoundation(fixture().root);
  (f.connector as unknown as { text: object }).text = { fontName: { family: 'Noto Sans SC', style: 'Medium' }, characters: '' };
  const api = { currentPage: { id: 'page', selection: [] }, loadFontAsync: async () => { throw new Error('font unavailable'); } } as unknown as PluginAPI;
  await assert.rejects(connect(api, f, {} as FrameNode, {} as FrameNode), /font unavailable/);
});
test('page switch while loading shape fonts creates no clone', async () => {
  const f = validateFoundation(fixture().root);
  let cloned = false;
  Object.assign(f.process, { text: { fontName: { family: 'Noto Sans SC', style: 'Medium' }, characters: '流程' }, clone() { cloned = true; } });
  const api = { currentPage: { id: 'page', selection: [] }, viewport: { center: { x: 0, y: 0 } }, loadFontAsync: async () => { api.currentPage = { id: 'other', selection: [] }; } };
  await assert.rejects(insertShape(api as unknown as PluginAPI, f, 'process', {} as FrameNode), code('STALE'));
  assert.equal(cloned, false);
});
test('first discovery from another page finds the file Foundation without requiring initialization again', async () => {
  const { root } = fixture();
  let loaded = false;
  const page = { id: 'current', findAllWithCriteria: () => [] };
  const other = { id: 'foundation-page', loadAsync: async () => { loaded = true; }, findAllWithCriteria: () => [root] };
  const api = { currentPage: page, root: { children: [page, other], getPluginData: () => '', setPluginData() {} } };
  assert.equal((await findFoundation(api as unknown as PluginAPI)).root.id, root.id);
  assert.equal(loaded, true);
});
test('selection change while loading shape fonts cancels the captured target', async () => {
  const f = validateFoundation(fixture().root);
  let cloned = false;
  Object.assign(f.process, { text: { fontName: { family: 'Noto Sans SC', style: 'Medium' }, characters: '流程' }, clone() { cloned = true; } });
  const api = { currentPage: { id: 'page', selection: [{ id: 'original-target' }] }, viewport: { center: { x: 0, y: 0 } },
    loadFontAsync: async () => { api.currentPage.selection = [{ id: 'new-target' }]; } };
  await assert.rejects(insertShape(api as unknown as PluginAPI, f, 'process', {} as FrameNode), code('STALE'));
  assert.equal(cloned, false);
});
