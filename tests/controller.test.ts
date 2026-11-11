import test from 'node:test';
import assert from 'node:assert/strict';
import { ConnectorController } from '../src/plugin/controller.ts';
import { emptyDraft, type FromPlugin, type SelectionState } from '../src/shared.ts';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function fixture(reparentOnBind = true) {
  const messages: FromPlugin[] = [];
  const handlers: Record<string, () => void> = {};
  const nodes = new Map<string, any>();
  const connectors: any[] = [];
  const stored = new Map<string, unknown>();
  const wrappers: any[] = [];
  let clones = 0;
  let undo = 0;
  let fontLoader = async () => {};
  const loadedFonts: FontName[] = [];
  const page = {
    id: 'page', selection: [] as any[], appendChild(node: any) { node.parent = page; },
    findAllWithCriteria() { return connectors.filter(n => !n.removed); },
  };
  function connector(id: string, start: string, end: string, initialFont = { family: 'Noto Sans SC', style: 'Regular' }) {
    const data = new Map<string, string>();
    let currentFont = initialFont;
    const node: any = {
      id, type: 'CONNECTOR', name: id, locked: false, removed: false,
      connectorStart: { endpointNodeId: start }, connectorEnd: { endpointNodeId: end },
      strokes: [{ type: 'SOLID', color: { r: .2, g: 84 / 255, b: 1 } }],
      textBackground: { fills: [] },
      text: {
        characters: '', listType: 'ORDERED', fontSize: 14,
        fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }],
        get fontName() { return currentFont; },
        set fontName(val: FontName) {
          const loaded = loadedFonts.some(f => f.family === currentFont.family && f.style === currentFont.style);
          if (!loaded) {
            throw new Error(`in set_fontName: Cannot write to node with unloaded font "${currentFont.family} ${currentFont.style}". Please call figma.loadFontAsync({ family: "${currentFont.family}", style: "${currentFont.style}" }) and await the returned promise first.`);
          }
          currentFont = val;
        },
        setRangeFontName(start: number, end: number, val: FontName) {
          assert.ok(end > start);
          currentFont = val;
        },
        setRangeFontSize(start: number, end: number, val: number) {
          assert.ok(end > start);
          this.fontSize = val;
        },
        setRangeFills(start: number, end: number, val: any[]) {
          assert.ok(end > start);
          this.fills = val;
        },
        getRangeAllFontNames(start: number, end: number) {
          if (end <= start) throw new Error("in getRangeAllFontNames: Empty range selected. 'end' must be greater than 'start'");
          return [this.fontName];
        },
        setRangeListOptions(start: number, end: number, value: { type: string }) {
          assert.ok(end > start, 'list options must have a nonempty range');
          this.listType = value.type;
        },
        get visibleLabel() { return this.listType === 'ORDERED' ? '1' + this.characters : this.characters; },
      },
      getPluginData: (key: string) => data.get(key) ?? '',
      setPluginData: (key: string, value: string) => data.set(key, value),
      remove() { this.removed = true; },
    };
    nodes.set(id, node); connectors.push(node);
    return node;
  }
  const source = connector('11:1556', '', '');
  source.text.characters = '原样例说明';
  const document = { id: '7:509', name: '产品交互文档', parent: page };
  const parent: any = { type: 'FRAME', children: [source], parent: document, clone() {
    clones++;
    const node = connector('created-' + clones, '', '');
    node.text.characters = source.text.characters;
    node.text.listType = source.text.listType;
    const wrapper: any = { id: 'wrapper-' + clones, children: [node], removed: false, findOne: () => node, remove() { this.removed = true; if (node.parent === this) node.removed = true; } };
    wrappers.push(wrapper);
    node.parent = wrapper;
    let end = node.connectorEnd;
    Object.defineProperty(node, 'connectorEnd', {
      get: () => end,
      set(value) {
        end = value;
        // Reproduce the native behavior observed after binding both endpoints.
        if (reparentOnBind) { wrapper.children = []; node.parent = page; }
      },
    });
    return wrapper;
  } };
  source.parent = parent;
  const a = { id: 'a', type: 'FRAME', name: 'A', absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 } };
  const b = { ...a, id: 'b', name: 'B', absoluteBoundingBox: { x: 300, y: 0, width: 100, height: 100 } };
  nodes.set('a', a); nodes.set('b', b);
  const mixedSymbol = Symbol('mixed');
  const api = {
    mixed: mixedSymbol,
    currentPage: page,
    ui: { postMessage: (m: FromPlugin) => messages.push(m), onmessage: undefined },
    on: (name: string, cb: () => void) => { handlers[name] = cb; },
    clientStorage: { getAsync: async (key: string) => stored.get(key), setAsync: async (key: string, value: unknown) => { stored.set(key, value); } },
    getNodeByIdAsync: async (id: string) => nodes.get(id) ?? null,
    loadFontAsync: (font: FontName) => { loadedFonts.push(font); return fontLoader(); },
    commitUndo: () => { undo++; },
  };
  const controller = new ConnectorController(api as unknown as PluginAPI);
  function select(selection: any[]) { page.selection = selection; handlers.selectionchange(); }
  function state() { return (messages.filter(m => m.type === 'selection').at(-1) as { selection: SelectionState }).selection; }
  function apply(requestId = 1, content = '说明') {
    controller.receive({ type: 'apply', revision: state().revision, requestId, automatic: false, draft: { ...emptyDraft, number: '1', content } });
  }
  return { api, controller, messages, a, b, source, nodes, select, state, apply, connector, stored, loadedFonts, wrappers,
    get clones() { return clones; }, get undo() { return undo; },
    setFontLoader(loader: () => Promise<void>) { fontLoader = loader; },
  };
}

test('creates native bound connector, removes the emptied container and returns selected metadata', async () => {
  const f = fixture(); await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.b]); f.select([f.a, f.b]); f.apply(); await tick();
  const node = f.api.currentPage.selection[0];
  assert.equal(node.type, 'CONNECTOR');
  assert.equal(node.connectorStart.endpointNodeId, 'b');
  assert.equal(node.connectorStart.magnet, 'LEFT');
  assert.equal(node.connectorEnd.endpointNodeId, 'a');
  assert.equal(node.text.characters, '1 · 说明');
  assert.equal(node.parent, f.api.currentPage);
  assert.equal(node.removed, false);
  assert.equal(f.wrappers[0].removed, true);
  assert.equal(f.state().draft?.content, '说明');
  assert.equal(f.undo, 1);
  assert.equal(f.messages.filter(m => m.type === 'result').length, 1);
});

test('never removes a container that still holds the native connector', async () => {
  const f = fixture(false); await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a]); f.select([f.a, f.b]); f.apply(); await tick();
  const node = f.api.currentPage.selection[0];
  assert.equal(node.parent, f.wrappers[0]);
  assert.equal(f.wrappers[0].removed, false);
  assert.equal(node.removed, false);
});

test('selects existing directed relation without modifying it; reverse direction creates separately', async () => {
  const f = fixture(); const existing = f.connector('existing', 'a', 'b'); existing.text.characters = '原有说明';
  await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a]); f.select([f.a, f.b]); f.apply(); await tick();
  assert.equal(f.api.currentPage.selection[0], existing);
  assert.equal(existing.text.characters, '原有说明'); assert.equal(f.clones, 0);
  f.select([f.b]); f.select([f.a, f.b]); f.apply(2); await tick();
  assert.equal(f.clones, 1);
});

test('selection changed during font loading cancels update and still sends receipt', async () => {
  const f = fixture(); const node = f.connector('existing', 'a', 'b');
  await f.controller.start(); f.controller.receive({ type: 'ready' }); f.select([node]);
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  f.setFontLoader(() => wait); f.apply(); await tick(); f.select([f.a]); release(); await tick();
  assert.equal(node.text.characters, ''); assert.equal(f.undo, 0);
  assert.equal(f.messages.filter(m => m.type === 'result').length, 1);
});

test('selection changed during creation preparation makes no clone', async () => {
  const f = fixture(); await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a]); f.select([f.a, f.b]);
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  f.setFontLoader(() => wait); f.apply(); await tick(); f.select([f.a]); release(); await tick();
  assert.equal(f.clones, 0);
});

test('locked connector is relocked after update and empty text stays empty', async () => {
  const f = fixture(); const node = f.connector('existing', 'a', 'b'); node.locked = true;
  await f.controller.start(); f.controller.receive({ type: 'ready' }); f.select([node]);
  f.controller.receive({ type: 'apply', requestId: 1, automatic: false, revision: f.state().revision, draft: emptyDraft });
  await tick(); assert.equal(node.locked, true); assert.equal(node.text.characters, '');
  assert.equal(node.text.visibleLabel, '');
  assert.deepEqual(node.text.fontName, { family: 'Noto Sans SC', style: 'Medium' });
});

test('mouse-selected pair creates a bare line without inherited list numbering, then accepts content', async () => {
  const f = fixture(); await f.controller.start();
  f.api.currentPage.selection = [f.b, f.a];
  f.controller.receive({ type: 'ready' });
  assert.equal(f.state().kind, 'pair');
  f.controller.receive({ type: 'apply', requestId: 1, automatic: true, revision: f.state().revision, draft: emptyDraft });
  await tick();
  const node = f.api.currentPage.selection[0];
  assert.equal(node.type, 'CONNECTOR');
  assert.equal(node.connectorStart.endpointNodeId, 'a');
  assert.equal(node.text.characters, '');
  assert.equal(node.text.visibleLabel, '');
  f.apply(2, '空线后输入'); await tick();
  assert.equal(node.text.characters, '1 · 空线后输入');
  assert.deepEqual(node.text.fontName, { family: 'Noto Sans SC', style: 'Medium' });
  assert.ok(f.loadedFonts.some(font => font.style === 'Medium'));
  assert.ok(!f.messages.some(m => m.type === 'result' && m.error));
});

test('missing seed reports failure without claiming zero-config success', async () => {
  const f = fixture(); f.nodes.delete('11:1556');
  await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a]); f.select([f.a, f.b]); f.apply(); await tick();
  const result = f.messages.find(m => m.type === 'result');
  assert.ok(result?.type === 'result' && result.error?.includes('来源'));
  assert.equal(f.clones, 0);
});

test('personal palette persists without changing existing native lines', async () => {
  const f = fixture(); const node = f.connector('existing', 'a', 'b'); const strokes = node.strokes;
  await f.controller.start();
  f.controller.receive({ type: 'settings', requestId: 1, settings: { auto: false, colors: [{ color: '#123456', description: '确认' }] } });
  await tick();
  assert.deepEqual(f.stored.get('ue-settings-v1'), { auto: false, colors: [{ color: '#123456', description: '确认' }] });
  assert.equal(node.strokes, strokes);
});

test('selecting multiple frames containing connector can update the connector', async () => {
  const f = fixture(); const existing = f.connector('existing', 'a', 'b');
  await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a, existing, f.b]);
  assert.equal(f.state().kind, 'connector');
  f.apply(1, '多选更新说明'); await tick();
  assert.equal(existing.text.characters, '1 · 多选更新说明');
  assert.ok(!f.messages.some(m => m.type === 'result' && m.error));
});

test('selecting multiple frames with nested child connector can update the connector', async () => {
  const f = fixture();
  const nested = f.connector('nested', 'a', 'b');
  const frameWithChild: any = {
    id: 'frame-parent', type: 'FRAME', name: 'Parent',
    children: [nested],
    findAllWithCriteria: ({ types }: { types: string[] }) => types.includes('CONNECTOR') ? [nested] : [],
  };
  f.nodes.set('frame-parent', frameWithChild);
  await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a, f.b, frameWithChild]);
  assert.equal(f.state().kind, 'connector');
  f.apply(1, '嵌套连线更新'); await tick();
  assert.equal(nested.text.characters, '1 · 嵌套连线更新');
  assert.ok(!f.messages.some(m => m.type === 'result' && m.error));
});

test('updating an initially empty native connector with Inter Medium font loads Inter Medium and succeeds', async () => {
  const f = fixture();
  // Native empty connector in Figma where fontName returns figma.mixed because text is empty
  const emptyNative = f.connector('native-empty', 'a', 'b', { family: 'Inter', style: 'Medium' });
  let emptyNativeFont: any = (f.api as any).mixed;
  Object.defineProperty(emptyNative.text, 'fontName', {
    get: () => emptyNativeFont,
    set: (val: FontName) => {
      const loaded = f.loadedFonts.some(font => font.family === 'Inter' && font.style === 'Medium');
      if (!loaded) {
        throw new Error('in set_fontName: Cannot write to node with unloaded font "Inter Medium". Please call figma.loadFontAsync({ family: "Inter", style: "Medium" }) and await the returned promise first.');
      }
      emptyNativeFont = val;
    },
  });
  await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([emptyNative]);
  assert.equal(f.state().kind, 'connector');
  f.apply(1, '初始空更新'); await tick();
  assert.equal(emptyNative.text.characters, '1 · 初始空更新');
  assert.deepEqual(emptyNative.text.fontName, { family: 'Noto Sans SC', style: 'Medium' });
  assert.equal(emptyNative.text.fontSize, 32);
  assert.deepEqual(emptyNative.text.fills, [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]);
  assert.deepEqual(emptyNative.textBackground.fills, [{ type: 'SOLID', color: { r: 51 / 255, g: 84 / 255, b: 255 / 255 } }]);
  assert.ok(f.loadedFonts.some(font => font.family === 'Inter' && font.style === 'Medium'));
  assert.ok(!f.messages.some(m => m.type === 'result' && m.error));
});
