import test from 'node:test';
import assert from 'node:assert/strict';
import { importShape } from './portable';

const key = 'a'.repeat(40);
function fixture() {
  const page = { id: 'new-empty-file-page', selection: [] as any[] };
  let importCalls = 0;
  let instances = 0;
  const children: any[] = ['process', 'condition'].map(kind => ({
    id: kind, type: 'SHAPE_WITH_TEXT', name: `UE Flowchart / ${kind}`, shapeType: kind === 'process' ? 'SQUARE' : 'DIAMOND',
    width: 220, height: kind === 'process' ? 91 : 147, text: { characters: kind }, removed: false,
    remove() { this.removed = true; },
  }));
  const frame: any = { id: 'detached-template', removed: false, children,
    findOne: (predicate: (node: any) => boolean) => children.find(predicate),
    remove() { this.removed = true; children.forEach(n => n.remove()); },
  };
  const instance = { removed: false, detachInstance: () => frame, remove() { this.removed = true; } };
  const component = { createInstance() { instances++; return instance; } };
  let importer = async () => component;
  const api: any = {
    currentPage: page, viewport: { center: { x: 500, y: 300 }, scrollAndZoomIntoView() {} }, commitUndo() {},
    getNodeByIdAsync() { throw new Error('portable consumers must never query Kit-local IDs'); },
    importComponentByKeyAsync: async (value: string) => { importCalls++; assert.equal(value, key); return importer(); },
    ungroup() { frame.removed = true; const released = children.filter(n => !n.removed); released.forEach(n => { n.parent = page; }); return released; },
  };
  return { api: api as PluginAPI, page, frame, children, get imports() { return importCalls; }, get instances() { return instances; },
    setImporter(fn: typeof importer) { importer = fn; },
  };
}

for (const kind of ['process', 'condition'] as const) {
  test(`portable ${kind} imports by published key without querying a Kit-local node`, async () => {
    const f = fixture();
    const result = await importShape(f.api, key, kind);
    assert.equal(result.type, 'SHAPE_WITH_TEXT'); assert.equal(result.parentId, f.page.id);
    assert.equal(f.imports, 1); assert.equal(f.instances, 1);
    assert.equal(f.children.find(n => n.id === kind).removed, false);
    assert.equal(f.children.find(n => n.id !== kind).removed, true);
    assert.equal(f.frame.removed, true);
  });
}

test('missing published key cannot masquerade as successful portable insertion', async () => {
  const f = fixture(); await assert.rejects(importShape(f.api, '', 'process'), /尚未配置/);
  assert.equal(f.imports, 0);
});

test('permission or publishing failure propagates without a Kit fallback', async () => {
  const f = fixture(); f.setImporter(async () => { throw new Error('library access denied'); });
  await assert.rejects(importShape(f.api, key, 'process'), /access denied/);
  assert.equal(f.instances, 0);
});

test('selection changed during library import creates no instance', async () => {
  const f = fixture(); f.setImporter(async () => { f.page.selection = [{ id: 'other' }]; return {} as any; });
  await assert.rejects(importShape(f.api, key, 'condition'), /选择已变化/);
  assert.equal(f.instances, 0);
});

test('a published component with the wrong native node structure is cleaned up', async () => {
  const f = fixture(); f.children.forEach(n => { n.type = 'VECTOR'; });
  await assert.rejects(importShape(f.api, key, 'condition'), /预期的原生/);
  assert.equal(f.frame.removed, true);
});
