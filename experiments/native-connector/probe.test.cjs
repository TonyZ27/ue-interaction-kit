const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function createUi() {
  const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
  const elements = Object.fromEntries(['run', 'cleanup', 'close', 'result'].map(id => [id, { disabled: false, textContent: '' }]));
  const timers = new Map();
  let nextTimer = 0;
  const context = vm.createContext({
    document: { getElementById: id => elements[id] },
    parent: { postMessage() {} },
    setTimeout(callback) { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
  return { elements, timers, receive: message => context.onmessage({ source: null, data: { pluginMessage: message } }) };
}

test('Figma result envelopes without a parent WindowProxy end the loading state', () => {
  const ui = createUi();
  ui.elements.run.onclick();
  ui.receive({ type: 'result', result: { success: false, error: 'Connector rejected' } });
  assert.equal(ui.elements.run.disabled, false);
  assert.match(ui.elements.result.textContent, /Connector rejected/);
});

test('no response times out with the last phase and completed attempts', () => {
  const ui = createUi();
  ui.elements.run.onclick();
  ui.receive({ type: 'progress', phase: '绑定起点和终点', attempts: [{ method: 'create', success: true }] });
  for (const callback of ui.timers.values()) callback();
  assert.match(ui.elements.result.textContent, /验证超时/);
  assert.match(ui.elements.result.textContent, /绑定起点和终点/);
  assert.match(ui.elements.result.textContent, /create/);
  assert.equal(ui.elements.close.disabled, false);
  assert.equal(ui.elements.run.disabled, true);
});

test('an unknown message cannot clear the active run', () => {
  const ui = createUi();
  ui.elements.run.onclick();
  ui.receive({ type: 'result' });
  ui.receive({ type: 'unrelated', result: {} });
  assert.equal(ui.elements.run.disabled, true);
  ui.receive({ type: 'result', result: { success: true } });
  assert.equal(ui.timers.size, 0);
  assert.equal(ui.elements.cleanup.disabled, false);
});

function createPlugin(options = {}) {
  let nextId = 1000;
  let closed = false;
  let frameCount = 0;
  const messages = [];
  const nodes = new Map();
  function node(type, id = String(nextId++)) {
    const value = {
      id, type, name: type, removed: false, parent: null, children: [],
      x: 0, y: 0, width: 100, height: 100,
      text: { characters: '原样例', fontName: { family: 'Noto Sans SC', style: 'Regular' }, setRangeListOptions() {} },
      resize(width, height) { this.width = width; this.height = height; },
      appendChild(child) {
        if (type === 'FRAME' && child.type === 'CONNECTOR') throw new Error('Connector cannot be parented to FRAME');
        if (options.ignoreExtraction && type === 'PAGE' && child.type === 'CONNECTOR') return;
        if (child.parent) child.parent.children = child.parent.children.filter(n => n !== child);
        child.parent = this;
        this.children.push(child);
      },
      remove() {
        this.removed = true;
        for (const child of this.children.slice()) child.remove();
        if (this.parent) this.parent.children = this.parent.children.filter(n => n !== this);
      },
      findOne(predicate) { return this.children.find(predicate); },
      clone() {
        if (this.type === 'CONNECTOR') throw new Error('Connector cloning rejected');
        if (options.rejectWrapper) throw new Error('Wrapper cloning rejected');
        const wrapper = node('FRAME');
        page.appendChild(wrapper);
        const embedded = node('CONNECTOR');
        embedded.parent = wrapper;
        wrapper.children.push(embedded);
        return wrapper;
      },
    };
    nodes.set(id, value);
    return value;
  }
  const page = node('PAGE', '0:1');
  const document = node('FRAME', '7:509');
  document.name = '产品交互文档';
  page.appendChild(document);
  const wrapper = node('FRAME', '11:1555');
  document.appendChild(wrapper);
  const source = node('CONNECTOR', '11:1556');
  source.parent = wrapper;
  wrapper.children.push(source);
  const figma = {
    currentPage: page, showUI() {}, closePlugin() { closed = true; },
    ui: { postMessage(message) { messages.push(JSON.parse(JSON.stringify(message))); } },
    getNodeByIdAsync(id) { return options.hang ? new Promise(() => {}) : Promise.resolve(nodes.get(id)); },
    loadFontAsync: async () => {},
    createConnector() {
      if (options.rejectCreation) throw new Error('Creation rejected in this editor');
      const connector = node('CONNECTOR');
      page.appendChild(connector);
      if (options.rejectBinding) Object.defineProperty(connector, 'connectorEnd', { set() { throw new Error('Endpoint rejected'); } });
      return connector;
    },
    createFrame() { frameCount++; const frame = node('FRAME'); page.appendChild(frame); return frame; },
    createText() { const text = node('TEXT'); page.appendChild(text); return text; },
    viewport: { scrollAndZoomIntoView() {} },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'code.js'), 'utf8'), { figma, __html__: '' });
  return { figma, page, source, messages, nodes, get closed() { return closed; }, get frameCount() { return frameCount; } };
}

test('the native Connector stays at page level and binds to the test frames', async () => {
  const plugin = createPlugin();
  await plugin.figma.ui.onmessage({ type: 'run' });
  const result = plugin.messages.at(-1).result;
  assert.equal(result.success, true);
  const connector = plugin.nodes.get(result.connectorId);
  assert.equal(connector.parent.id, plugin.page.id);
  assert.equal(plugin.nodes.get(connector.connectorStart.endpointNodeId).type, 'FRAME');
  assert.equal(plugin.nodes.get(connector.connectorEnd.endpointNodeId).type, 'FRAME');
  assert.equal(plugin.source.text.characters, '原样例');
  await plugin.figma.ui.onmessage({ type: 'cleanup' });
  assert.equal(connector.removed, true);
  assert.equal(plugin.nodes.get(result.stageId).removed, true);
  assert.equal(plugin.source.removed, false);
});

test('all native creation failures report attempts without leaving an empty test frame', async () => {
  const plugin = createPlugin({ rejectCreation: true, rejectWrapper: true });
  await plugin.figma.ui.onmessage({ type: 'run' });
  const result = plugin.messages.at(-1).result;
  assert.equal(result.success, false);
  assert.equal(result.attempts.length, 3);
  assert.equal(plugin.frameCount, 0);
});

test('wrapper cloning keeps the native Connector alive without extracting it', async () => {
  const plugin = createPlugin({ rejectCreation: true, ignoreExtraction: true });
  await plugin.figma.ui.onmessage({ type: 'run' });
  const result = plugin.messages.at(-1).result;
  assert.equal(result.success, true);
  const connector = plugin.nodes.get(result.connectorId);
  const wrapper = plugin.nodes.get(result.wrapperId);
  assert.equal(connector.parent.id, wrapper.id);
  assert.equal(wrapper.parent.id, plugin.page.id);
  assert.equal(connector.removed, false);
  await plugin.figma.ui.onmessage({ type: 'cleanup' });
  assert.equal(wrapper.removed, true);
  assert.equal(connector.removed, true);
  assert.equal(plugin.source.removed, false);
});

test('a binding exception reaches the UI with its phase and preceding method result', async () => {
  const plugin = createPlugin({ rejectBinding: true });
  await plugin.figma.ui.onmessage({ type: 'run' });
  const result = plugin.messages.at(-1).result;
  assert.equal(result.success, false);
  assert.equal(result.phase, '绑定起点和终点');
  assert.match(result.error, /Endpoint rejected/);
  assert.equal(result.attempts[0].success, true);
});

test('the Close action works while an awaited operation is pending', async () => {
  const plugin = createPlugin({ hang: true });
  void plugin.figma.ui.onmessage({ type: 'run' });
  await plugin.figma.ui.onmessage({ type: 'close' });
  assert.equal(plugin.closed, true);
});
