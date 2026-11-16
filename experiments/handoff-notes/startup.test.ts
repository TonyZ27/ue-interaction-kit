import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

test('dynamic-page startup uses page-local events and rebinds after page changes', () => {
  const code = buildSync({ entryPoints: [fileURLToPath(new URL('code.ts', import.meta.url))], bundle: true, write: false, format: 'iife', target: 'es2017' }).outputFiles[0].text;
  const events: Record<string, Function> = {};
  const bindings: string[] = [];
  function page(id: string) {
    return { id, name: 'Test', selection: [], on(type: string) { bindings.push(`${id}:on:${type}`); }, off(type: string) { bindings.push(`${id}:off:${type}`); } };
  }
  const api = { currentPage: page('one'), showUI() {}, ui: { postMessage() {}, onmessage: undefined }, on(type: string, handler: Function) {
    if (type === 'documentchange') throw new Error('Cannot register documentchange handler in incremental mode without calling figma.loadAllPagesAsync first.');
    events[type] = handler;
  } };
  assert.doesNotThrow(() => runInNewContext(code, { figma: api, __html__: '' }));
  assert.ok(api.ui.onmessage, 'UI request handler must be installed');
  assert.deepEqual(bindings, ['one:on:nodechange']);
  api.currentPage = page('two'); events.currentpagechange();
  assert.deepEqual(bindings, ['one:on:nodechange', 'one:off:nodechange', 'two:on:nodechange']);
});

test('native suite checks all published components before creating a test area', async () => {
  const code = buildSync({ entryPoints: [fileURLToPath(new URL('code.ts', import.meta.url))], bundle: true, write: false, format: 'iife', target: 'es2017' }).outputFiles[0].text;
  const imports: string[] = [], messages: any[] = [];
  let created = 0;
  const page = { id: '47:11997', type: 'PAGE', name: 'Test', selection: [], children: [], on() {}, off() {} };
  const api: any = {
    currentPage: page, root: { name: 'UE Interaction Kit', getPluginData: () => '' }, showUI() {}, on() {},
    ui: { postMessage(message: any) { messages.push(message); } }, clientStorage: { getAsync: async () => undefined },
    getNodeByIdAsync: async () => page,
    importComponentByKeyAsync: async (key: string) => {
      imports.push(key);
      if (key === '40d7c01fa2f9222490c85fe07803497fad5d0f9e') throw new Error('Could not find a published component');
      return { key };
    },
    createFrame() { created++; throw new Error('unexpected canvas write'); },
  };
  runInNewContext(code, { figma: api, __html__: '' });
  await api.ui.onmessage({ type: 'run', requestId: 1 });
  assert.equal(created, 0);
  assert.deepEqual(imports, ['af41e7da4c3bc435abc57e846f791362313a7b85', 'a556a16aef744c063a232e2b654efd62471cf044', '40d7c01fa2f9222490c85fe07803497fad5d0f9e']);
  assert.match(messages.find(message => message.type === 'probe-result').result.error, /Could not find a published component/);
});
