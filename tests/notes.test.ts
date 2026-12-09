import test from 'node:test';
import assert from 'node:assert/strict';
import { captureExistingNoteTarget, captureNoteTarget, inspectNoteSelection, insertNote, updateNote } from '../src/plugin/notes.ts';
import { noteComponentKeys, noteSize, validHref, versionPattern } from '../src/notes.ts';

function fixture() {
  let creates = 0;
  const all: any[] = [];
  const solid = (color = { r: .4, g: .2, b: 1 }, opacity = 1) => [{ type: 'SOLID', color, opacity }];
  function frame(id: string, x: number, y: number, width: number, height: number, parent: any = page) {
    const node: any = { id, name: id, type: 'FRAME', parent, children: [], locked: false, removed: false, layoutMode: 'NONE',
      absoluteBoundingBox: { x, y, width, height }, absoluteTransform: [[1, 0, x], [0, 1, y]],
      appendChild(child: any) { if (child.parent) child.parent.children = child.parent.children.filter((item: any) => item !== child); child.parent = this; this.children.push(child); },
    };
    parent?.children.push(node); return node;
  }
  const page: any = { type: 'PAGE', id: 'page', name: 'Test', parent: null, children: [], selection: [], appendChild(child: any) { child.parent = this; this.children.push(child); } };
  const parent = frame('parent', 100, 200, 5000, 2000); parent.layoutMode = 'HORIZONTAL';
  const a = frame('a', 200, 300, 500, 500, parent), b = frame('b', 1000, 500, 800, 600, parent);
  page.selection = [a, b];
  const font = { family: 'Noto Sans SC', style: 'Medium' };
  const source: any = { key: noteComponentKeys.Small, findAllWithCriteria: () => ['title', 'content', 'Ver.', 'fill-link'].map(name => ({ name, parent: { type: 'FRAME' }, getStyledTextSegments: () => [{ fontName: font }] })),
    createInstance() {
      creates++;
      const linkParent = { type: 'FRAME', visible: true, fills: solid({ r: 1, g: 1, b: 1 }, .6) };
      const texts = ['title', 'content', 'Ver.', 'fill-link'].map(name => ({ type: 'TEXT', name, characters: name, visible: true, hyperlink: null, getStyledTextSegments: () => [{ fontName: font }], parent: name === 'fill-link' ? linkParent : null, fills: name === 'title' ? solid({ r: 1, g: 1, b: 1 }) : name === 'fill-link' ? solid({ r: 1, g: 1, b: 1 }, 0) : solid() }));
      const node: any = { type: 'INSTANCE', id: 'note-' + creates, name: '', locked: false, removed: false, parent: null, fills: solid(), strokes: solid(), layoutPositioning: 'AUTO',
        getMainComponentAsync: async () => source,
        findAllWithCriteria: () => texts, findAll: () => [...texts, linkParent],
        resize(width: number, height: number) { this.width = width; this.height = height; },
        remove() { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter((child: any) => child !== this); },
      };
      all.push(node); return node;
    },
  };
  const fonts: any[] = [];
  const api: any = { currentPage: page, root: { getPluginData: () => '' }, importComponentByKeyAsync: async () => source, listAvailableFontsAsync: async () => [], loadFontAsync: async (font: any) => { fonts.push(font); }, commitUndo() {} };
  const draft = { type: 'Update' as const, version: '1.2.3', content: '中文说明', href: '' };
  const run = () => insertNote(api, captureNoteTarget(api), draft);
  return { api, page, parent, a, b, source, fonts, draft, all, frame, run, get creates() { return creates; } };
}

test('width thresholds and numeric version segments', () => {
  assert.deepEqual([2560, 2560.01, 7679.99, 7680].map(noteSize), ['Small', 'Medium', 'Medium', 'Large']);
  for (const version of ['1', '0.1', '1.2.3', '01.02']) assert.ok(versionPattern.test(version));
  for (const version of ['', '.', '1.', '.1', '1..2', 'v1', '1 2', '1e3']) assert.ok(!versionPattern.test(version));
  for (const href of ['https://www.figma.com/a?x=1#n', 'http://localhost:4173/', 'https://例子.中国/页面']) assert.ok(validHref(href));
  for (const href of ['', 'https://', 'javascript:alert(1)', 'figma.com', 'https://foo bar', 'https://foo..bar', 'https://-foo.com', 'http://localhost:99999']) assert.ok(!validHref(href), href);
});

test('Large imports the current source-library variant instead of the unavailable sample key', async () => {
  const f = fixture();
  const publishedLargeKey = '40d7c01fa2f9222490c85fe07803497fad5d0f9e';
  f.source.key = publishedLargeKey;
  f.a.absoluteBoundingBox.width = 7680; f.page.selection = [f.a];
  f.api.importComponentByKeyAsync = async (key: string) => {
    if (key !== publishedLargeKey) throw new Error(`Could not find a published component with the key "${key}"`);
    return f.source;
  };
  const note: any = await f.run();
  assert.equal(note.width, 8480); assert.equal(note.height, 1300);
  assert.equal(f.creates, 1);
});

test('union includes gaps and is padded by 100 per side, inside a shared sibling container', () => {
  const f = fixture(), snapshot = captureNoteTarget(f.api);
  assert.equal(snapshot.parent, f.parent);
  assert.deepEqual(snapshot.bounds, { x: 100, y: 200, width: 1800, height: 1000, transform: [[1, -0, 0], [-0, 1, 0]] });
  assert.equal(snapshot.size, 'Small');
  f.b.absoluteBoundingBox.x = 4000;
  assert.equal(captureNoteTarget(f.api).size, 'Medium');
  f.b.absoluteBoundingBox.x = 8000;
  assert.equal(captureNoteTarget(f.api).size, 'Large');
});

test('25 Frames remain supported; selected ancestor is excluded as destination', () => {
  const f = fixture(); f.page.selection = Array.from({ length: 25 }, (_, i) => f.frame('target-' + i, i * 100, 0, 100, 100));
  assert.equal(captureNoteTarget(f.api).nodes.length, 25);
  f.page.selection = [f.parent, f.a]; assert.equal(captureNoteTarget(f.api).parent, f.page);
});

test('rotated parent inverse aligns the note to global canvas axes', () => {
  const f = fixture(); f.parent.absoluteTransform = [[0, -1, 500], [1, 0, 100]];
  assert.deepEqual(captureNoteTarget(f.api).bounds.transform, [[0, 1, 100], [-1, 0, 400]]);
});

test('empty, locked, resource or missing-bounds selections reject without creating', () => {
  for (const change of [
    (f: any) => f.page.selection = [],
    (f: any) => f.parent.locked = true,
    (f: any) => f.parent.name = 'UE Interaction Kit · Foundation v1',
    (f: any) => f.a.absoluteBoundingBox = null,
  ]) {
    const f = fixture(); change(f); assert.throws(() => captureNoteTarget(f.api)); assert.equal(f.creates, 0);
  }
});

test('creates only one locked linked Note, themed without affecting white/transparent native assets', async () => {
  const f = fixture(), before = JSON.stringify(f.page.selection.map((node: any) => node.absoluteBoundingBox));
  const node: any = await f.run();
  assert.equal(f.creates, 1); assert.equal(node.parent, f.parent); assert.equal(node.locked, true);
  assert.equal(node.layoutPositioning, 'ABSOLUTE'); assert.equal(node.width, 1800); assert.equal(node.height, 1000);
  assert.equal(node.fills[0].opacity, .16); assert.equal(f.fonts.length, 1);
  const texts = node.findAllWithCriteria();
  assert.equal(texts[0].characters, 'Update'); assert.equal(texts[2].characters, 'Ver.1.2.3');
  assert.equal(texts[1].characters, '中文说明'); assert.equal(texts[3].parent.visible, false);
  assert.deepEqual(texts[0].fills[0].color, { r: 1, g: 1, b: 1 }); assert.equal(texts[3].fills[0].opacity, 0);
  assert.equal(JSON.stringify(f.page.selection.map((node: any) => node.absoluteBoundingBox)), before);
});

test('empty content is hidden and a native hyperlink is applied to the source hit area', async () => {
  const f = fixture(); f.draft.content = ''; f.draft.href = 'https://www.figma.com/';
  const node: any = await f.run(), texts = node.findAllWithCriteria();
  assert.equal(texts[1].visible, false); assert.equal(texts[1].characters, '');
  assert.equal(texts[3].parent.visible, true); assert.deepEqual(texts[3].hyperlink, { type: 'URL', value: f.draft.href });
});

test('selection, geometry or lock changes during import/fonts reject before writing', async () => {
  for (const phase of ['import', 'fonts']) for (const change of [(f: any) => f.page.selection = [], (f: any) => f.b.absoluteBoundingBox.x++, (f: any) => f.parent.locked = true]) {
    const f = fixture();
    if (phase === 'import') f.api.importComponentByKeyAsync = async () => { change(f); return f.source; };
    else f.api.loadFontAsync = async () => { change(f); };
    await assert.rejects(f.run()); assert.equal(f.creates, 0);
  }
});

test('invalid draft, wrong component identity and failed font loading leave no new nodes', async () => {
  for (const change of [(f: any) => f.draft.version = '.', (f: any) => f.draft.href = 'javascript:alert(1)', (f: any) => f.source.key = 'wrong', (f: any) => f.api.loadFontAsync = async () => { throw new Error('missing font'); }]) {
    const f = fixture(); change(f); await assert.rejects(f.run()); assert.equal(f.creates, 0);
  }
});

test('missing Notes fonts fall back to an available Noto Sans family and update old instances', async () => {
  const f = fixture();
  const fallback = { family: 'Noto Sans CJK SC', style: 'Regular' };
  const missing = { family: 'Noto Sans', style: 'SemiBold' };
  f.source.findAllWithCriteria = () => ['title', 'content', 'Ver.', 'fill-link'].map(name => ({
    name, parent: { type: 'FRAME' }, getStyledTextSegments: () => [{ fontName: missing }],
  }));
  f.api.listAvailableFontsAsync = async () => [{ fontName: { family: 'Inter', style: 'Semi Bold' } }, { fontName: fallback }];
  f.api.loadFontAsync = async (font: FontName) => {
    if (font.family === missing.family) throw new Error('missing font');
    f.fonts.push(font);
  };
  const original = f.source.createInstance;
  f.source.createInstance = () => {
    const instance = original();
    for (const text of instance.findAllWithCriteria()) text.getStyledTextSegments = () => [{ fontName: missing }];
    return instance;
  };
  const note: any = await f.run();
  assert.deepEqual(note.findAllWithCriteria().map((text: any) => text.fontName), Array(4).fill(fallback));
  f.page.selection = [note];
  await updateNote(f.api, await captureExistingNoteTarget(f.api), { ...f.draft, content: '新内容' });
  assert.equal(note.findAllWithCriteria()[1].characters, '新内容');
  assert.equal(note.locked, true);
});

test('Notes tries other available families when Noto Sans cannot load and keeps source fonts intact', async () => {
  const f = fixture();
  const available = [
    { fontName: { family: 'Noto Sans CJK SC', style: 'SemiBold' } },
    { fontName: { family: 'Inter', style: 'Semi Bold' } },
    { fontName: { family: 'Inter', style: 'Regular' } },
  ];
  f.api.listAvailableFontsAsync = async () => available;
  f.api.loadFontAsync = async (font: FontName) => {
    if (font.family.startsWith('Noto Sans')) throw new Error('unavailable');
    f.fonts.push(font);
  };
  const note: any = await f.run();
  const expected = { family: 'Inter', style: 'Semi Bold' };
  assert.deepEqual(note.findAllWithCriteria().map((text: any) => text.fontName), Array(4).fill(expected));
  assert.ok(f.source.findAllWithCriteria().every((text: any) => text.fontName === undefined));
});

test('placement failure removes only the new instance and leaves original Frames', async () => {
  const f = fixture(); f.parent.appendChild = () => { throw new Error('placement failed'); };
  await assert.rejects(f.run(), /placement failed/);
  assert.equal(f.creates, 1); assert.ok(f.all[0].removed);
  assert.equal(f.a.removed, false); assert.equal(f.b.removed, false); assert.equal(f.a.parent, f.parent);
});

test('selecting a locked Note reads back its draft and updateNote updates it in place while restoring lock', async () => {
  const f = fixture();
  const note: any = await f.run();
  f.page.selection = [note];
  const inspected = await inspectNoteSelection(f.api);
  assert.deepEqual(inspected, { valid: true, mode: 'update', reason: '', draft: { type: 'Update', version: '1.2.3', content: '中文说明', href: '' } });

  const snapshot = await captureExistingNoteTarget(f.api);
  await updateNote(f.api, snapshot, { type: 'New', version: '2.0', content: '', href: 'https://www.figma.com/' });
  assert.equal(note.locked, true);
  assert.equal(note.name, 'Handoff Note · NEW · Ver.2.0');
  assert.equal(note.width, 1800);
  assert.equal(note.height, 1000);
  const after = await inspectNoteSelection(f.api);
  assert.deepEqual(after, { valid: true, mode: 'update', reason: '', draft: { type: 'New', version: '2.0', content: '', href: 'https://www.figma.com/' } });
});

test('updateNote rejects locked ancestor and selection changes during font loading', async () => {
  const f = fixture();
  const note: any = await f.run();
  f.page.selection = [note];
  f.parent.locked = true;
  assert.equal((await inspectNoteSelection(f.api)).valid, false);
  await assert.rejects(captureExistingNoteTarget(f.api), /已锁定/);

  f.parent.locked = false;
  const snapshot = await captureExistingNoteTarget(f.api);
  f.api.loadFontAsync = async () => { f.page.selection = []; };
  await assert.rejects(updateNote(f.api, snapshot, { type: 'TBD', version: '3', content: '待定', href: '' }), /已变化/);
  assert.equal(note.locked, true);
});
