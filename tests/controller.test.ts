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
  let pagesLoaded = false;
  let clones = 0;
  let undo = 0;
  let fontLoader = async () => {};
  const loadedFonts: FontName[] = [];
  const notices: string[] = [];
  const page = {
    id: 'page', type: 'PAGE', selection: [] as any[], appendChild(node: any) { node.parent = page; },
    on(name: string, callback: () => void) { handlers[name] = callback; },
    findAllWithCriteria({ types }: { types: string[] }) { return types.includes('CONNECTOR') ? connectors.filter(n => !n.removed) : []; },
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
  const source = connector('pasted-seed', 'carrier', 'carrier');
  source.name = 'ue-kit:connector:v1';
  source.text.characters = '原样例说明';
  const document = { id: '7:509', name: '产品交互文档', parent: page };
  const parent: any = { id: 'carrier', name: 'ue-kit:connector-carrier:v1', type: 'FRAME', children: [source], parent: document, clone() {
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
  const foundation: any = { id: 'foundation', type: 'FRAME', getPluginData: () => '', name: 'UE Interaction Kit · Foundation v1', children: [
    { name: 'ue-kit:process:v1', type: 'SHAPE_WITH_TEXT' },
    { name: 'ue-kit:condition:v1', type: 'SHAPE_WITH_TEXT' }, parent,
  ] };
  const resource: any = { id: 'resources', type: 'PAGE', loadAsync: async () => {}, children: [foundation, { getPluginData: () => 'v1' }],
    findAllWithCriteria: () => nodes.has('foundation') ? [foundation] : [] };
  foundation.parent = resource;
  nodes.set('foundation', foundation); nodes.set('resources', resource);
  const documentData = new Map([['ue-foundation-v1', 'foundation'], ['ue-resources-page-v1', 'resources']]);
  const a = { id: 'a', type: 'FRAME', name: 'A', absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 } };
  const b = { ...a, id: 'b', name: 'B', absoluteBoundingBox: { x: 300, y: 0, width: 100, height: 100 } };
  nodes.set('a', a); nodes.set('b', b);
  const mixedSymbol = Symbol('mixed');
  const api = {
    mixed: mixedSymbol,
    root: { children: [page, resource], getPluginData: (key: string) => documentData.get(key) ?? '', setPluginData: (key: string, value: string) => documentData.set(key, value) },
    notify: (message: string) => notices.push(message),
    currentPage: page,
    viewport: { scrollAndZoomIntoView: () => {} },
    ui: { postMessage: (m: FromPlugin) => messages.push(m), onmessage: undefined },
    loadAllPagesAsync: async () => { pagesLoaded = true; },
    on: (name: string, cb: () => void) => {
      if (name === 'documentchange') assert.ok(pagesLoaded, 'dynamic-page requires loadAllPagesAsync before documentchange');
      handlers[name] = cb;
    },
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
  return { api, controller, messages, a, b, source, nodes, select, state, apply, connector, stored, loadedFonts, wrappers, notices, handlers,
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

test('missing Foundation gates creation and requests initialization', async () => {
  const f = fixture(); f.nodes.delete('foundation');
  await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a]); f.select([f.a, f.b]); f.apply(); await tick();
  const result = f.messages.find(m => m.type === 'result');
  assert.ok(result?.type === 'result' && result.error?.includes('Foundation'));
  assert.equal(f.clones, 0);
});

test('personal palette persists without changing existing native lines', async () => {
  const f = fixture(); const node = f.connector('existing', 'a', 'b'); const strokes = node.strokes;
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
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

test('deleting Foundation while open notifies once, routes to setup and blocks later writes', async () => {
  const f = fixture(); const existing = f.connector('existing', 'a', 'b');
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.nodes.delete('foundation'); f.handlers.documentchange();
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(f.notices.length, 1);
  assert.ok(f.messages.some(m => m.type === 'foundation' && m.required && m.state.status === 'missing'));
  f.select([existing]); f.apply(); await tick();
  assert.equal(existing.text.characters, '');
  assert.equal(f.notices.length, 1);
});

test('reopening after Foundation deletion shows recovery instead of silently losing setup', async () => {
  const f = fixture(); f.nodes.delete('foundation');
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  assert.equal(f.notices.length, 1);
  assert.ok(f.messages.some(m => m.type === 'foundation' && m.required));
});

test('missing Foundation blocks Flowchart and settings in the runtime too', async () => {
  const f = fixture(); f.nodes.delete('foundation');
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  (f.api as any).viewport = { center: { x: 0, y: 0 } };
  f.controller.receive({ type: 'active-card', card: 'flowchart' });
  f.controller.receive({ type: 'insert-flowchart', kind: 'process', requestId: 1 });
  f.controller.receive({ type: 'settings', requestId: 2, settings: { auto: false, colors: [] } });
  await tick();
  assert.ok(f.messages.some(m => m.type === 'flowchart-result' && m.error));
  assert.equal(f.stored.has('ue-settings-v1'), false);
});

test('Foundation deleted during a pending font load cancels an existing connector edit', async () => {
  const f = fixture(); const existing = f.connector('existing', 'a', 'b');
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick(); f.select([existing]);
  f.setFontLoader(async () => { f.nodes.delete('foundation'); });
  f.apply(); await tick();
  assert.equal(existing.text.characters, '');
  assert.equal(f.notices.length, 1);
});


test('toast messages use the global Figma notification without requiring Foundation', async () => {
  const f = fixture(); f.nodes.delete('foundation');
  await f.controller.start();
  f.controller.receive({ type: 'toast', message: '已复制 Foundation，请点击画板并按 Cmd/Ctrl+V 粘贴。' });
  assert.deepEqual(f.notices, ['已复制 Foundation，请点击画板并按 Cmd/Ctrl+V 粘贴。']);
});


test('first paste awaiting resource archival is not reported as a lost Foundation', async () => {
  const f = fixture(); const root = f.nodes.get('foundation');
  f.api.root.setPluginData('ue-foundation-v1', '');
  root.parent = f.api.currentPage;
  // Discovery succeeds and caches the root before resource archival awaits fonts.
  f.api.currentPage.findAllWithCriteria = () => [root];
  f.setFontLoader(async () => { throw new Error('archival pending'); });
  await f.controller.start(); f.controller.receive({ type: 'foundation-watch' }); await tick();
  assert.equal(f.api.root.getPluginData('ue-foundation-v1'), root.id);
  assert.deepEqual(f.notices, []);
  assert.ok(f.messages.some(m => m.type === 'foundation' && m.state.status === 'error' && m.state.error === 'archival pending'));
  // A subsequent successful pass finishes initialization normally.
  root.parent = f.nodes.get('resources');
  f.setFontLoader(async () => {});
  f.controller.receive({ type: 'foundation-check' }); await tick();
  assert.ok(f.messages.some(m => m.type === 'foundation' && m.state.status === 'ready'));
  assert.deepEqual(f.notices, []);
});


test('a feature request during initialization does not report an intact Foundation as lost', async () => {
  const f = fixture(); await f.controller.start();
  f.select([f.a, f.b]); f.apply(); await tick();
  assert.equal(f.clones, 0);
  assert.deepEqual(f.notices, []);
  assert.ok(f.messages.some(m => m.type === 'foundation' && m.required && m.state.status === 'missing'));
});

test('creates native bound connector between SHAPE_WITH_TEXT and TEXT nodes', async () => {
  const f = fixture(); await f.controller.start(); f.controller.receive({ type: 'ready' });
  const shape = { id: 's1', type: 'SHAPE_WITH_TEXT', name: '流程节点', absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 60 } };
  const text = { id: 't1', type: 'TEXT', name: '说明文案', absoluteBoundingBox: { x: 260, y: 0, width: 80, height: 24 } };
  f.nodes.set('s1', shape);
  f.nodes.set('t1', text);
  f.select([shape]); f.select([shape, text]); f.apply(); await tick();
  const node = f.api.currentPage.selection[0];
  assert.equal(node.type, 'CONNECTOR');
  assert.equal(node.connectorStart.endpointNodeId, 's1');
  assert.equal(node.connectorEnd.endpointNodeId, 't1');
  assert.equal(node.name, '流程节点 → 说明文案');
});

test('existing connector condition context follows native endpoints without changing its color', async () => {
  const f = fixture();
  Object.assign(f.b, { type: 'SHAPE_WITH_TEXT', shapeType: 'DIAMOND', name: '任意名字' });
  const existing = f.connector('existing', 'a', 'b');
  await f.controller.start(); f.select([existing]); await tick();
  assert.ok(f.messages.some(m => m.type === 'condition-context' && m.condition));
  assert.equal(f.state().draft?.color, '#3354FF');
  assert.equal(existing.text.characters, ''); assert.equal(f.undo, 0);
});

test('late endpoint recognition cannot update a new selection', async () => {
  const f = fixture(); const existing = f.connector('existing', 'a', 'b');
  const lookup = f.api.getNodeByIdAsync;
  let release!: () => void;
  f.api.getNodeByIdAsync = async id => { await new Promise<void>(resolve => { release = resolve; }); return lookup(id); };
  // Use one bound endpoint so the delayed lookup has one completion.
  existing.connectorEnd = { position: { x: 0, y: 0 } };
  await f.controller.start(); f.select([existing]); f.select([f.a]); release(); await tick();
  assert.equal(f.messages.some(m => m.type === 'condition-context'), false);
});

test('batch Gesture results have a distinct selection kind and preserve target metadata', async () => {
  const f = fixture();
  (f.api.currentPage as any).type = 'PAGE';
  f.a.type = 'RECTANGLE'; f.b.type = 'RECTANGLE';
  (f.api as any).viewport = { center: { x: 0, y: 0 } };
  let count = 0;
  (f.api as any).importComponentByKeyAsync = async (key: string) => ({ key, name: '单指单击', createInstance() {
    return { id: 'gesture-' + ++count, type: 'INSTANCE', name: '单指单击', width: 160, height: 160, parent: f.api.currentPage, removed: false, remove() { this.removed = true; } };
  } });
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.select([f.a, f.b]);
  f.controller.receive({ type: 'active-card', card: 'gesture' });
  f.controller.receive({ type: 'insert-gesture', gestureId: 'gesture-44103-509', requestId: 77 }); await tick();
  assert.equal(f.state().kind, 'gesture');
  assert.deepEqual(f.api.currentPage.selection.map((node: any) => node.id), ['gesture-1', 'gesture-2']);
  assert.ok(f.messages.some(m => m.type === 'gesture-result' && m.requestId === 77 && m.nodes?.length === 2));
  assert.equal(f.clones, 0);
});

test('annotation batch receipts preserve metadata and use a distinct selection kind', async () => {
  const f = fixture();
  Object.assign(f.a, { absoluteTransform: [[1, 0, 0], [0, 1, 0]] });
  Object.assign(f.b, { absoluteTransform: [[1, 0, 300], [0, 1, 0]] });
  (f.api.currentPage as any).type = 'PAGE';
  f.a.type = 'RECTANGLE'; f.b.type = 'RECTANGLE';
  (f.api as any).viewport = { center: { x: 0, y: 0 } };
  let count = 0;
  (f.api as any).importComponentByKeyAsync = async (key: string) => ({ key, name: 'Marking', createInstance() {
    return { id: 'mark-' + ++count, type: 'INSTANCE', name: 'Marking', width: 120, height: 120, parent: f.api.currentPage, removed: false };
  } });
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.select([f.a, f.b]);
  f.controller.receive({ type: 'active-card', card: 'flowchart' });
  f.controller.receive({ type: 'insert-annotation', requestId: 81 }); await tick();
  assert.equal(f.state().kind, 'annotation');
  assert.deepEqual(f.api.currentPage.selection.map((node: any) => node.id), ['mark-1', 'mark-2']);
  const result = f.messages.find(m => m.type === 'annotation-result' && m.requestId === 81);
  assert.ok(result?.type === 'annotation-result');
  assert.equal(result.nodes?.length, 2); assert.equal(result.nodes?.[0].width, 120);
  assert.equal(result.nodes?.[0].parentId, 'page'); assert.equal(f.clones, 0);
  f.select([f.a, f.b]); assert.equal(f.state().kind, 'pair');
});

test('annotation import errors send matching receipts and use one global error toast', async () => {
  const f = fixture(); (f.api as any).viewport = { center: { x: 0, y: 0 } };
  (f.api as any).importComponentByKeyAsync = async () => { throw new Error('标注导入失败'); };
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.select([f.a]); f.controller.receive({ type: 'active-card', card: 'flowchart' }); f.controller.receive({ type: 'insert-annotation', requestId: 82 }); await tick();
  assert.ok(f.messages.some(m => m.type === 'annotation-result' && m.requestId === 82 && m.error === '标注导入失败'));
  assert.equal(f.notices.filter(text => text === '标注导入失败').length, 1);
  assert.equal(f.api.currentPage.selection[0], f.a);
});


test('Gesture size IPC reaches Scale and returns the scaled metadata', async () => {
  const f = fixture();
  (f.api.currentPage as any).type = 'PAGE'; f.a.type = 'RECTANGLE';
  (f.api as any).viewport = { center: { x: 0, y: 0 } };
  let factor = 0;
  (f.api as any).importComponentByKeyAsync = async (key: string) => ({ key, name: '单指单击', createInstance() {
    return { id: 'scaled-gesture', type: 'INSTANCE', name: '单指单击', width: 160, height: 160, parent: f.api.currentPage, removed: false,
      rescale(scale: number) { factor = scale; this.width *= scale; this.height *= scale; }, remove() { this.removed = true; } };
  } });
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.select([f.a]);
  f.controller.receive({ type: 'active-card', card: 'gesture' });
  f.controller.receive({ type: 'insert-gesture', gestureId: 'gesture-44103-509', size: 80, requestId: 91 }); await tick();
  assert.equal(factor, .5);
  const result = f.messages.find(m => m.type === 'gesture-result' && m.requestId === 91);
  assert.ok(result?.type === 'gesture-result');
  assert.equal(result.nodes?.[0].width, 80); assert.equal(result.nodes?.[0].height, 80);
});

test('switching away and back during connector font loading cancels the old session with a receipt', async () => {
  const f = fixture(); await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a, f.b]);
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  f.setFontLoader(() => waiting);
  f.apply(101); await tick();
  f.controller.receive({ type: 'active-card', card: 'notes' });
  f.controller.receive({ type: 'active-card', card: 'connector' });
  f.setFontLoader(async () => {});
  release();
  await tick();
  assert.equal(f.clones, 0);
  assert.ok(f.messages.some(m => m.type === 'result' && m.requestId === 101 && m.error));
});

test('inactive Connector and Notes reject writes and acknowledge matching requests', async () => {
  const f = fixture(); await f.controller.start(); f.controller.receive({ type: 'ready' });
  f.select([f.a, f.b]);
  f.controller.receive({ type: 'active-card', card: null });
  f.apply(102); await tick();
  assert.equal(f.clones, 0);
  assert.ok(f.messages.some(m => m.type === 'result' && m.requestId === 102 && m.error));
  f.controller.receive({ type: 'insert-note', requestId: 103, revision: f.state().revision, draft: { type: 'Update', version: '1', content: '', href: '' } });
  await tick();
  assert.ok(f.messages.some(m => m.type === 'note-result' && m.requestId === 103 && m.error));
});

function noteTarget(f: ReturnType<typeof fixture>) {
  Object.assign(f.api.currentPage, { type: 'PAGE', children: [] });
  for (const node of [f.a, f.b]) Object.assign(node, { parent: f.api.currentPage, absoluteTransform: [[1, 0, 0], [0, 1, 0]] });
}

test('Notes controller imports one linked instance without changing the original Frame selection', async () => {
  const f = fixture(); noteTarget(f);
  const texts = ['title', 'content', 'Ver.', 'fill-link'].map(name => ({ name, parent: { type: 'FRAME', visible: true }, characters: '', visible: true }));
  let created: any;
  (f.api as any).importComponentByKeyAsync = async (key: string) => ({ key, findAllWithCriteria: () => [], createInstance() {
    created = { type: 'INSTANCE', name: '', locked: false, removed: false, findAllWithCriteria: () => texts, findAll: () => [],
      resize(width: number, height: number) { Object.assign(this, { width, height }); }, remove() { this.removed = true; } };
    return created;
  } });
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.controller.receive({ type: 'active-card', card: 'notes' }); f.select([f.a, f.b]); await tick();
  assert.ok(f.messages.some(m => m.type === 'note-selection' && m.valid));
  f.controller.receive({ type: 'insert-note', requestId: 110, revision: f.state().revision, draft: { type: 'New', version: '1.2', content: '', href: 'https://www.figma.com/' } });
  await tick();
  assert.ok(f.messages.some(m => m.type === 'note-result' && m.requestId === 110 && !m.error));
  assert.equal(created.locked, true); assert.equal(created.width, 600); assert.equal(created.height, 300);
  assert.equal(texts[2].characters, 'Ver.1.2');
  assert.deepEqual(f.api.currentPage.selection, [f.a, f.b]);
});

test('switching cards during Note import cancels before instance creation and releases the request', async () => {
  const f = fixture(); noteTarget(f);
  let release!: (component: any) => void, creates = 0;
  (f.api as any).importComponentByKeyAsync = () => new Promise(resolve => { release = resolve; });
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.controller.receive({ type: 'active-card', card: 'notes' }); f.select([f.a]);
  f.controller.receive({ type: 'insert-note', requestId: 111, revision: f.state().revision, draft: { type: 'Update', version: '2', content: '', href: '' } });
  await tick();
  f.controller.receive({ type: 'active-card', card: 'gesture' });
  f.controller.receive({ type: 'active-card', card: 'notes' });
  release({ createInstance() { creates++; } }); await tick();
  assert.equal(creates, 0);
  assert.ok(f.messages.some(m => m.type === 'note-result' && m.requestId === 111 && m.error));
  assert.deepEqual(f.api.currentPage.selection, [f.a]);
});

test('Notes controller reads selected Note and updates it in place while preserving lock', async () => {
  const f = fixture(); noteTarget(f);
  const linkFrame = { type: 'FRAME', visible: false };
  const texts = [
    { type: 'TEXT', name: 'title', characters: 'Update', visible: true, getStyledTextSegments: () => [] },
    { type: 'TEXT', name: 'content', characters: '旧说明', visible: true, getStyledTextSegments: () => [] },
    { type: 'TEXT', name: 'Ver.', characters: 'Ver.1.0', visible: true, getStyledTextSegments: () => [] },
    { type: 'TEXT', name: 'fill-link', characters: '', visible: true, parent: linkFrame, hyperlink: null, getStyledTextSegments: () => [] },
  ];
  const note: any = {
    type: 'INSTANCE', id: 'note-1', name: 'Handoff Note · Update · Ver.1.0', locked: true, removed: false,
    parent: f.api.currentPage, fills: [], strokes: [],
    getMainComponentAsync: async () => ({ key: 'af41e7da4c3bc435abc57e846f791362313a7b85' }),
    findAllWithCriteria: () => texts, findAll: () => [],
  };
  await f.controller.start(); f.controller.receive({ type: 'ready' }); await tick();
  f.controller.receive({ type: 'active-card', card: 'notes' }); f.select([note]); await tick();
  assert.ok(f.messages.some(m => m.type === 'note-selection' && m.valid && m.mode === 'update' && m.draft?.version === '1.0'));
  f.controller.receive({ type: 'update-note', requestId: 112, revision: f.state().revision, draft: { type: 'New', version: '2.0', content: '新说明', href: 'https://www.figma.com/' } });
  await tick();
  assert.ok(f.messages.some(m => m.type === 'note-result' && m.requestId === 112 && !m.error));
  assert.equal(note.locked, true);
  assert.equal(texts[0].characters, 'NEW');
  assert.equal(texts[1].characters, '新说明');
  assert.equal(texts[2].characters, 'Ver.2.0');
  assert.equal(linkFrame.visible, true);
  assert.ok(f.notices.includes('已更新 Handoff Note'));
});

test('links a native line to a Kit annotation, syncs only its number, and retains it on unlink', async () => {
  const f = fixture();
  await f.controller.start();
  f.controller.receive({ type: 'ready' });
  await tick();
  const line = f.connector('line', 'a', 'b');
  const other = f.connector('other', 'b', 'a');
  for (const item of [line, other]) item.parent = f.api.currentPage;
  line.text.characters = '正文 · 保留';
  const strokes = line.strokes;
  const mark = {
    id: 'mark', type: 'INSTANCE', name: 'Marking', parent: f.api.currentPage,
    componentProperties: { '##44376:3': { type: 'TEXT', value: '3' } },
    getMainComponentAsync: async () => ({ key: '16d1288239717179825058c8078a749f9a2bf2ee' }),
  };
  f.nodes.set(mark.id, mark);
  const change = f.handlers.nodechange as unknown as (e: object) => void;
  const propertiesChanged = () => change({ nodeChanges: [{ type: 'PROPERTY_CHANGE', properties: ['componentProperties'] }] });
  const settle = async () => { await new Promise(resolve => setTimeout(resolve, 110)); };
  const send = (action: 'link' | 'locate' | 'unlink', requestId: number) =>
    f.controller.receive({ type: 'annotation-link', action, revision: f.state().revision, requestId });
  const child = { id: 'mark-text', type: 'TEXT', parent: mark };
  f.select([line, child]);
  assert.equal(f.state().kind, 'annotation');
  assert.equal(f.state().association?.status, 'ready');
  send('link', 1);
  await tick();
  assert.deepEqual(f.api.currentPage.selection, [line]);
  assert.equal(line.text.characters, '3 · 正文 · 保留');
  assert.equal(f.state().association?.status, 'linked');
  f.select([other, mark]);
  assert.match(f.state().association?.label ?? '', /已关联另一条/);
  send('link', 2);
  await tick();
  assert.equal(other.text.characters, '');
  assert.ok(f.messages.some(m => m.type === 'annotation-link-result' && m.requestId === 2 && m.error));
  f.select([line]);
  f.controller.receive({ type: 'active-card', card: 'gesture' });
  mark.componentProperties['##44376:3'].value = '4';
  propertiesChanged();
  await settle();
  assert.equal(line.text.characters, '3 · 正文 · 保留');
  f.controller.receive({ type: 'active-card', card: 'connector' });
  await settle();
  assert.equal(line.text.characters, '4 · 正文 · 保留');
  assert.equal(line.strokes, strokes);
  assert.deepEqual([line.connectorStart.endpointNodeId, line.connectorEnd.endpointNodeId], ['a', 'b']);
  assert.ok(f.messages.some(m => m.type === 'annotation-link-context' && m.number === '4'));
  mark.componentProperties['##44376:3'].value = '5';
  propertiesChanged();
  await settle();
  assert.equal(line.text.characters, '5 · 正文 · 保留');
  send('locate', 3);
  await tick();
  assert.deepEqual(f.api.currentPage.selection, [mark]);
  f.select([line]);
  f.nodes.delete(mark.id);
  change({ nodeChanges: [{ type: 'DELETE' }] });
  await settle();
  assert.ok(f.messages.some(m => m.type === 'annotation-link-context' && m.association?.status === 'missing'));
  send('unlink', 4);
  await tick();
  assert.equal(line.text.characters, '5 · 正文 · 保留');
  assert.ok(f.messages.some(m => m.type === 'annotation-link-context' && !m.association));
  f.select([f.a]);
  f.select([line]);
  assert.equal(f.state().association, undefined);
  assert.equal(f.state().draft?.number, '5');
});

test('linking a number to an empty Connector restores the label background in the existing line color', async () => {
  const f = fixture();
  await f.controller.start();
  f.controller.receive({ type: 'ready' });
  await tick();
  const line = f.connector('blank-line', 'a', 'b');
  line.parent = f.api.currentPage;
  const color = { r: 222 / 255, g: 60 / 255, b: 16 / 255 };
  line.strokes = [{ type: 'SOLID', color }];
  const mark = {
    id: 'mark', type: 'INSTANCE', name: 'Marking', parent: f.api.currentPage,
    componentProperties: { '##44376:3': { type: 'TEXT', value: '3' } },
    getMainComponentAsync: async () => ({ key: '16d1288239717179825058c8078a749f9a2bf2ee' }),
  };
  f.select([line, mark]);
  assert.deepEqual(line.textBackground.fills, []);
  f.controller.receive({ type: 'annotation-link', action: 'link', revision: f.state().revision, requestId: 1 });
  await tick();
  assert.equal(line.text.characters, '3');
  assert.deepEqual(line.textBackground.fills, [{ type: 'SOLID', color }]);
});
