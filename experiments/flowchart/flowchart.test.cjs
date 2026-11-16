const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync(__dirname + '/code.js', 'utf8');

function fixture() {
  const messages = [];
  const copies = [];
  const groups = [];
  const page = { id: 'page', type: 'PAGE', selection: [], children: [], appendChild(node) { node.parent = this; } };
  const frame = { id: 'frame', type: 'FRAME', width: 600, height: 400, layoutMode: 'HORIZONTAL', appendChild(node) { node.parent = this; } };
  const sources = new Map();
  let failClone = false;
  let failGroupClone = false;
  let resolveSource = async id => sources.get(id);
  let undos = 0;
  for (const [id, name, shapeType, height] of [['30:3869', 'tpl:process', 'ROUNDED_RECTANGLE', 91], ['30:3868', 'Condition', 'DIAMOND', 147]]) {
    const source = { id, name, type: 'SHAPE_WITH_TEXT', shapeType, width: 220, height, locked: true, text: { characters: name }, parent: page,
      clone() {
        if (failClone) throw new Error('Cloning SHAPE_WITH_TEXT nodes is not supported in the current editor');
        const node = { ...this, id: 'copy-' + copies.length, removed: false, remove() { this.removed = true; } };
        copies.push(node); return node;
      },
    };
    sources.set(id, source);
    page.children.push(source);
  }
  sources.set('7:509', { name: '产品交互文档' });
  const api = { currentPage: page, viewport: { center: { x: 1000, y: 500 }, scrollAndZoomIntoView() {} },
    ui: { postMessage: message => messages.push(message) }, showUI() {}, closePlugin() {},
    getNodeByIdAsync: id => resolveSource(id), commitUndo() { undos++; },
    group(nodes, parent, index) {
      const group = { id: 'group-' + groups.length, type: 'GROUP', parent, children: nodes.slice(), removed: false,
        clone() {
          if (failGroupClone) throw new Error('group clone failed');
          const copy = { ...nodes[0], id: 'copy-' + copies.length, removed: false, remove() { this.removed = true; } };
          copies.push(copy);
          return api.group([copy], parent, parent.children.length);
        },
        remove() { this.removed = true; this.children.forEach(n => { n.removed = true; }); parent.children = parent.children.filter(n => n !== this); },
      };
      groups.push(group);
      parent.children = parent.children.filter(n => !nodes.includes(n));
      parent.children.splice(index, 0, group);
      nodes.forEach(n => { n.parent = group; });
      return group;
    },
    ungroup(group) {
      const { parent, children } = group;
      const index = parent.children.indexOf(group);
      parent.children.splice(index, 1, ...children);
      children.forEach(n => { n.parent = parent; });
      group.children = []; group.removed = true;
      return children;
    },
  };
  vm.runInNewContext(code, { figma: api, __html__: '' });
  return { api, page, frame, sources, copies, groups, messages,
    send: message => api.ui.onmessage(message),
    setFailClone() { failClone = true; },
    setFailGroupClone() { failGroupClone = true; },
    setResolver(fn) { resolveSource = fn; },
    get undos() { return undos; },
  };
}

for (const [kind, sourceId] of [['process', '30:3869'], ['condition', '30:3868']]) {
  test(kind + ' copies the exact native source into the viewport center', async () => {
    const f = fixture(); const source = f.sources.get(sourceId);
    await f.send({ type: 'insert', kind });
    const node = f.copies[0]; const result = f.messages.at(-1);
    assert.equal(result.success, true);
    assert.equal(result.source.id, sourceId);
    assert.equal(result.node.type, 'SHAPE_WITH_TEXT');
    assert.equal(node.parent, f.page);
    assert.equal(node.x, 1000 - source.width / 2);
    assert.equal(node.y, 500 - source.height / 2);
    assert.equal(node.shapeType, source.shapeType);
    assert.equal(node.text.characters, source.text.characters);
    assert.equal(node.locked, false);
    assert.equal(source.locked, true);
    assert.equal(f.page.selection[0], node);
    assert.equal(f.undos, 1);
  });
}

test('centers inside the selected Frame without changing its layout configuration', async () => {
  const f = fixture(); f.page.selection = [f.frame];
  await f.send({ type: 'insert', kind: 'process' });
  const node = f.copies[0];
  assert.equal(node.parent, f.frame);
  assert.equal(node.x, 190);
  assert.equal(node.y, 154.5);
  assert.equal(f.frame.layoutMode, 'HORIZONTAL');
});

test('restricted direct shape cloning falls back to a group clone and restores the source order', async () => {
  const f = fixture(); f.setFailClone();
  const original = f.page.children.slice();
  await f.send({ type: 'insert', kind: 'process' });
  assert.equal(f.messages.at(-1).success, true);
  assert.equal(f.copies[0].type, 'SHAPE_WITH_TEXT');
  assert.equal(f.sources.get('30:3869').parent, f.page);
  assert.deepEqual(f.page.children.slice(0, 2), original);
  assert.ok(f.groups.every(group => group.removed));
});

test('failed group cloning restores the original and leaves no temporary group or fake shape', async () => {
  const f = fixture(); f.setFailClone(); f.setFailGroupClone();
  const original = f.page.children.slice();
  await f.send({ type: 'insert', kind: 'condition' });
  assert.equal(f.messages.at(-1).success, false);
  assert.match(f.messages.at(-1).error, /group clone failed/);
  assert.equal(f.copies.length, 0);
  assert.deepEqual(f.page.children, original);
  assert.equal(f.sources.get('30:3868').parent, f.page);
  assert.ok(f.groups.every(group => group.removed));
});

test('selection changes while loading cancel insertion', async () => {
  const f = fixture();
  f.setResolver(async id => { f.page.selection = [f.frame]; return f.sources.get(id); });
  await f.send({ type: 'insert', kind: 'process' });
  assert.equal(f.copies.length, 0);
  assert.equal(f.messages.at(-1).success, false);
});

test('cleanup removes only this session copies, preserving source nodes', async () => {
  const f = fixture();
  await f.send({ type: 'insert', kind: 'process' });
  await f.send({ type: 'cleanup' });
  assert.equal(f.copies[0].removed, true);
  assert.equal(f.sources.get('30:3869').removed, undefined);
  assert.equal(f.sources.get('30:3868').removed, undefined);
});
