import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveFoundation, chooseFoundation, findFoundation, foundationName, validateFoundation } from '../src/plugin/foundation';

function fixture() {
  const data = new Map<string, string>();
  const nodes = new Map<string, any>();
  const current: any = { id: 'work', type: 'PAGE', selection: [], children: [], findAllWithCriteria: () => current.children };
  function page(id: string) {
    const node: any = { id, type: 'PAGE', children: [], loadAsync: async () => {},
      appendChild(child: any) {
        if (child.parent) child.parent.children = child.parent.children.filter((n: any) => n !== child);
        this.children.push(child); child.parent = this;
      },
      findAllWithCriteria() { return this.children.filter((n: any) => n.type === 'FRAME'); },
    };
    nodes.set(id, node); return node;
  }
  const carrier = { id: 'pasted-carrier', name: 'ue-kit:connector-carrier:v1', type: 'FRAME', children: [
    { type: 'CONNECTOR', name: 'ue-kit:connector:v1', connectorStart: { endpointNodeId: 'pasted-carrier' }, connectorEnd: { endpointNodeId: 'pasted-carrier' } },
  ] };
  const root: any = { id: 'pasted-root', type: 'FRAME', name: foundationName, parent: current, locked: true, x: 42, y: 80, getPluginData: () => '', children: [
    { type: 'SHAPE_WITH_TEXT', name: 'ue-kit:process:v1' }, { type: 'SHAPE_WITH_TEXT', name: 'ue-kit:condition:v1' }, carrier,
  ] };
  current.children.push(root); nodes.set(root.id, root);
  let created = 0; let texts = 0;
  const api: any = {
    currentPage: current,
    root: { children: [current], getPluginData: (key: string) => data.get(key) ?? '', setPluginData: (key: string, value: string) => data.set(key, value) },
    getNodeByIdAsync: async (id: string) => nodes.get(id) ?? null,
    loadFontAsync: async () => {}, commitUndo() {},
    createPage() { const result = page('resource-' + ++created); api.root.children.push(result); return result; },
    createText() {
      texts++;
      const metadata = new Map<string, string>();
      return { type: 'TEXT', getPluginData: (key: string) => metadata.get(key) ?? '', setPluginData: (key: string, value: string) => metadata.set(key, value) };
    },
  };
  return { api: api as PluginAPI, current, root, carrier, data, nodes, page, get created() { return created; }, get texts() { return texts; } };
}

test('pasted Foundation is archived intact on UE Kit Foundation and reports whether the page was newly created', async () => {
  const f = fixture(); const foundation = await findFoundation(f.api);
  const original = JSON.stringify(f.carrier);
  const first = await archiveFoundation(f.api, foundation);
  assert.equal(f.api.currentPage, f.current);
  assert.equal(f.current.children.length, 0);
  assert.equal(f.root.parent.name, 'UE Kit Foundation');
  assert.deepEqual(first, { page: f.root.parent, created: true });
  assert.equal(f.root.locked, true);
  assert.equal(JSON.stringify(f.carrier), original);
  assert.equal(f.created, 1); assert.equal(f.texts, 1);
  assert.ok(f.root.parent.children[1].characters.includes('TODO'));
  const second = await archiveFoundation(f.api, await findFoundation(f.api));
  assert.deepEqual(second, { page: f.root.parent, created: false });
  assert.equal(f.created, 1); assert.equal(f.texts, 1);
});

test('resource page ownership uses its document ID and does not adopt a same-name user page', async () => {
  const f = fixture(); const userPage = f.page('user-page'); userPage.name = 'UE Kit Foundation';
  f.api.root.children.push(userPage);
  await archiveFoundation(f.api, validateFoundation(f.root));
  assert.notEqual(f.root.parent, userPage);
  assert.equal(userPage.children.length, 0);
});

test('page changes during setup do not move templates or create pages', async () => {
  const f = fixture();
  f.api.loadFontAsync = async () => { f.api.currentPage = f.page('other'); };
  await assert.rejects(archiveFoundation(f.api, validateFoundation(f.root)), /页面或 Foundation 已变化/);
  assert.equal(f.root.parent, f.current); assert.equal(f.created, 0);
});

test('font failure leaves pasted Foundation untouched and setup retryable', async () => {
  const f = fixture();
  f.api.loadFontAsync = async () => { throw new Error('font unavailable'); };
  await assert.rejects(archiveFoundation(f.api, validateFoundation(f.root)), /font unavailable/);
  assert.equal(f.root.parent, f.current); assert.equal(f.created, 0);
});

test('deleting and replacing Foundation reuses its resource page and tutorial', async () => {
  const f = fixture(); await archiveFoundation(f.api, await findFoundation(f.api));
  const destination = f.root.parent;
  destination.children = destination.children.filter((n: any) => n !== f.root);
  f.nodes.delete(f.root.id);
  await assert.rejects(findFoundation(f.api), /尚未初始化/);
  f.root.id = 'replacement'; f.root.parent = f.current; f.current.children.push(f.root); f.nodes.set(f.root.id, f.root);
  const restored = await archiveFoundation(f.api, await findFoundation(f.api));
  assert.deepEqual(restored, { page: destination, created: false });
  assert.equal(f.root.parent, destination); assert.equal(f.created, 1); assert.equal(f.texts, 1);
});

test('missing, duplicate and malformed Foundation never become ready', () => {
  const f = fixture();
  assert.throws(() => chooseFoundation([]), /尚未初始化/);
  assert.throws(() => chooseFoundation([f.root, { ...f.root, id: 'duplicate' }]), /多份/);
  f.carrier.children[0].connectorEnd.endpointNodeId = 'external';
  assert.throws(() => validateFoundation(f.root), /不完整/);
});
