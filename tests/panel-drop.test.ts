import test from 'node:test';
import assert from 'node:assert/strict';
import { gestures } from '../src/gestures.ts';
import { annotationComponentKey, numberComponentKey } from '../src/plugin/annotation.ts';
import { markerNumberProperty } from '../src/plugin/annotation-link.ts';
import { insertPanelDrop } from '../src/plugin/panel-drop.ts';
import { panelDropSource, type PanelDropMetadata } from '../src/shared.ts';

function createDropEnv() {
  let seq = 0;
  let undo = 0;
  const createdFrames: any[] = [];
  const page: any = {
    id: 'page-1',
    type: 'PAGE',
    removed: false,
    children: [] as any[],
    parent: null,
    appendChild(child: any) {
      if (child.parent?.children) child.parent.children = child.parent.children.filter((c: any) => c !== child);
      child.parent = page;
      this.children.push(child);
    },
  };

  function makeFrame(id: string, opts: Partial<any> = {}) {
    const frame: any = {
      id,
      type: 'FRAME',
      name: id,
      width: 400,
      height: 400,
      x: 0,
      y: 0,
      locked: false,
      removed: false,
      layoutMode: 'NONE',
      fills: [{ type: 'SOLID' }],
      clipsContent: true,
      absoluteTransform: [[1, 0, 0], [0, 1, 0]],
      children: [] as any[],
      parent: page,
      resize(w: number, h: number) { this.width = w; this.height = h; },
      appendChild(child: any) {
        if (child.parent?.children) child.parent.children = child.parent.children.filter((c: any) => c !== child);
        child.parent = frame;
        this.children.push(child);
      },
      remove() {
        this.removed = true;
        if (this.parent?.children) this.parent.children = this.parent.children.filter((c: any) => c !== this);
      },
      ...opts,
    };
    return frame;
  }

  function makeShape(id: string, name: string, w = 160, h = 80, fontSize = 16) {
    const shape: any = {
      id,
      type: 'SHAPE_WITH_TEXT',
      name,
      width: w,
      height: h,
      strokeWeight: 2,
      x: 0,
      y: 0,
      locked: true,
      removed: false,
      parent: null as any,
      text: {
        characters: name,
        fontName: { family: 'Noto Sans SC', style: 'Medium' },
        fontSize,
        lineHeight: { unit: 'AUTO' },
        setRangeFontSize(_s: number, _e: number, value: number) { this.fontSize = value; },
        setRangeLineHeight(_s: number, _e: number, value: any) { this.lineHeight = value; },
      },
      rescale(factor: number) {
        this.width *= factor;
        this.height *= factor;
        this.strokeWeight *= factor;
        this.text.fontSize *= factor;
      },
      resize(nw: number, nh: number) { this.width = nw; this.height = nh; },
      clone() {
        return makeShape(`shape-${++seq}`, name, w, h, fontSize);
      },
      remove() {
        this.removed = true;
        if (this.parent?.children) this.parent.children = this.parent.children.filter((c: any) => c !== this);
      },
    };
    return shape;
  }

  const processShape = makeShape('src-process', 'ue-kit:process:v1', 160, 80);
  const conditionShape = makeShape('src-condition', 'ue-kit:condition:v1', 140, 100);
  const connector: any = {
    id: 'src-conn',
    type: 'CONNECTOR',
    name: 'ue-kit:connector:v1',
    connectorStart: { endpointNodeId: 'src-carrier' },
    connectorEnd: { endpointNodeId: 'src-carrier' },
  };
  const carrier = makeFrame('src-carrier', { name: 'ue-kit:connector-carrier:v1', children: [connector] });
  const foundationRoot = makeFrame('foundation-root', {
    name: 'UE Interaction Kit · Foundation v1',
    children: [processShape, conditionShape, carrier],
  });
  processShape.parent = foundationRoot;
  conditionShape.parent = foundationRoot;
  carrier.parent = foundationRoot;

  const foundation = {
    root: foundationRoot,
    process: processShape,
    condition: conditionShape,
    carrier,
    connector,
  };

  let importHook: ((key: string) => Promise<any>) | undefined;
  const api: any = {
    mixed: Symbol('mixed'),
    currentPage: page,
    loadFontAsync: async () => {},
    commitUndo() { undo++; },
    createFrame() {
      const f = makeFrame(`carrier-${++seq}`, { parent: null });
      createdFrames.push(f);
      return f;
    },
    async importComponentByKeyAsync(key: string) {
      if (importHook) return importHook(key);
      const isAnnotation = key === annotationComponentKey;
      const isNumber = key === numberComponentKey;
      const baseSize = isNumber ? 72 : isAnnotation ? 120 : 160;
      return {
        key,
        name: isAnnotation ? 'Annotation' : 'Gesture',
        createInstance() {
          const inst: any = {
            id: `inst-${++seq}`,
            type: 'INSTANCE',
            name: isAnnotation ? 'Annotation' : 'Gesture',
            width: baseSize,
            height: baseSize,
            x: 0,
            y: 0,
            removed: false,
            parent: null as any,
            layoutPositioning: 'AUTO',
            componentProperties: isNumber ? { [markerNumberProperty]: { type: 'TEXT', value: '1' } } : {},
            setProperties(values: Record<string, string>) {
              for (const [key, value] of Object.entries(values)) this.componentProperties[key].value = value;
            },
            scales: [] as number[],
            rescale(factor: number) {
              this.scales.push(factor);
              this.width *= factor;
              this.height *= factor;
            },
            remove() {
              this.removed = true;
              if (this.parent?.children) this.parent.children = this.parent.children.filter((c: any) => c !== this);
            },
          };
          return inst;
        },
      };
    },
  };

  return {
    api,
    page,
    foundation,
    makeFrame,
    createdFrames,
    get undo() { return undo; },
    setImportHook(fn: (key: string) => Promise<any>) { importHook = fn; },
  };
}

test('drops native process shape on Page centered at release point and unlocks clone', async () => {
  const env = createDropEnv();
  const meta: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'process', requestId: 1 };
  const event = { node: env.page, x: 300, y: 200, absoluteX: 300, absoluteY: 200, items: [], files: [], dropMetadata: meta } as unknown as DropEvent;
  const result = await insertPanelDrop(env.api, event, meta, env.foundation as any);
  assert.equal(result.node.type, 'SHAPE_WITH_TEXT');
  assert.equal(result.node.locked, false);
  assert.equal(result.carrier, undefined);
  assert.equal(result.node.parent, env.page);
  assert.equal(result.node.width, 480);
  assert.equal(result.node.height, 240);
  assert.equal((result.node as any).text.fontSize, 48);
  assert.equal(env.foundation.process.width, 160);
  assert.equal(env.foundation.process.text.fontSize, 16);
  assert.equal(result.node.x, 300 - 240);
  assert.equal(result.node.y, 200 - 120);
  assert.equal(env.undo, 1);
});

test('drops native condition shape into Auto Layout Frame using transparent unclipped absolute carrier', async () => {
  const env = createDropEnv();
  const autoFrame = env.makeFrame('auto-frame', { layoutMode: 'HORIZONTAL' });
  env.page.appendChild(autoFrame);
  const meta: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'condition', requestId: 2 };
  const event = { node: autoFrame, x: 150, y: 120, absoluteX: 150, absoluteY: 120, items: [], files: [], dropMetadata: meta } as unknown as DropEvent;
  const result = await insertPanelDrop(env.api, event, meta, env.foundation as any);
  assert.equal(result.node.type, 'SHAPE_WITH_TEXT');
  assert.ok(result.carrier);
  assert.equal(result.carrier!.parent, autoFrame);
  assert.equal(result.carrier!.layoutPositioning, 'ABSOLUTE');
  assert.deepEqual(result.carrier!.fills, []);
  assert.equal(result.carrier!.clipsContent, false);
  assert.equal(result.node.parent, result.carrier);
  assert.equal(result.node.x, 0);
  assert.equal(result.node.y, 0);
  assert.equal(result.carrier!.width, 420);
  assert.equal(result.carrier!.height, 300);
  assert.equal(result.carrier!.x, 150 - 210);
  assert.equal(result.carrier!.y, 120 - 150);
});

test('drops annotation and scaled gesture into Auto Layout Frame with ABSOLUTE positioning', async () => {
  const env = createDropEnv();
  const autoFrame = env.makeFrame('auto-frame', { layoutMode: 'VERTICAL' });
  env.page.appendChild(autoFrame);

  const annMeta: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'annotation', requestId: 3 };
  const annEvent = { node: autoFrame, x: 100, y: 90, absoluteX: 100, absoluteY: 90, items: [], files: [], dropMetadata: annMeta } as unknown as DropEvent;
  const ann = await insertPanelDrop(env.api, annEvent, annMeta, env.foundation as any);
  assert.equal(ann.node.type, 'INSTANCE');
  assert.equal((ann.node as any).layoutPositioning, 'ABSOLUTE');
  assert.equal(ann.node.x, 100 - 60);
  assert.equal(ann.node.y, 90 - 60);

  const gestureMeta: PanelDropMetadata = { source: panelDropSource, card: 'gesture', kind: 'gesture', gestureId: gestures[0].id, size: 240, requestId: 4 };
  const gestureEvent = { node: autoFrame, x: 200, y: 200, absoluteX: 200, absoluteY: 200, items: [], files: [], dropMetadata: gestureMeta } as unknown as DropEvent;
  const g = await insertPanelDrop(env.api, gestureEvent, gestureMeta, env.foundation as any);
  assert.equal(g.node.type, 'INSTANCE');
  assert.equal(g.node.width, 240);
  assert.equal(g.node.height, 240);
  assert.equal((g.node as any).layoutPositioning, 'ABSOLUTE');
  assert.equal(g.node.x, 200 - 120);
  assert.equal(g.node.y, 200 - 120);
});

test('drops the Library number at the pointer with a 72px size and 00 override', async () => {
  const env = createDropEnv();
  const frame = env.makeFrame('number-drop', { layoutMode: 'VERTICAL' });
  env.page.appendChild(frame);
  const metadata: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'number', requestId: 12 };
  const event = { node: frame, x: 100, y: 90, absoluteX: 100, absoluteY: 90, items: [], files: [], dropMetadata: metadata } as unknown as DropEvent;
  const { node } = await insertPanelDrop(env.api, event, metadata, env.foundation as any);
  assert.ok(node.type === 'INSTANCE');
  assert.deepEqual([node.width, node.height, node.x, node.y], [72, 72, 64, 54]);
  assert.equal(node.layoutPositioning, 'ABSOLUTE');
  assert.equal(node.componentProperties[markerNumberProperty].value, '00');
});

test('maps nested child inside rotated Frame through inverse transform', async () => {
  const env = createDropEnv();
  // 90-degree rotation at (100, 50): x_abs = -y_local + 100, y_abs = x_local + 50
  const rotated = env.makeFrame('rotated', { absoluteTransform: [[0, -1, 100], [1, 0, 50]] });
  const rect = { id: 'rect', type: 'RECTANGLE', parent: rotated };
  env.page.appendChild(rotated);
  const meta: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'process', requestId: 5 };
  // Local (40, 20) -> abs (80, 90)
  const event = { node: rect, x: 0, y: 0, absoluteX: 80, absoluteY: 90, items: [], files: [], dropMetadata: meta } as unknown as DropEvent;
  const result = await insertPanelDrop(env.api, event, meta, env.foundation as any);
  assert.equal(result.node.parent, rotated);
  assert.ok(Math.abs(result.node.x - (40 - 240)) < 1e-6);
  assert.ok(Math.abs(result.node.y - (20 - 120)) < 1e-6);
});

test('rejects locked, component-internal, Foundation, invalid-size, and page-changed drops without leaking nodes', async () => {
  const env = createDropEnv();
  const lockedFrame = env.makeFrame('locked', { locked: true });
  env.page.appendChild(lockedFrame);
  const meta: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'process', requestId: 6 };
  await assert.rejects(
    insertPanelDrop(env.api, { node: lockedFrame, x: 0, y: 0, absoluteX: 0, absoluteY: 0, items: [], files: [] } as any, meta, env.foundation as any),
    /锁定容器/,
  );

  const instanceChild = { id: 'child', type: 'RECTANGLE', parent: { id: 'inst', type: 'INSTANCE', parent: env.page } };
  await assert.rejects(
    insertPanelDrop(env.api, { node: instanceChild, x: 0, y: 0, absoluteX: 0, absoluteY: 0, items: [], files: [] } as any, meta, env.foundation as any),
    /组件外/,
  );

  await assert.rejects(
    insertPanelDrop(env.api, { node: env.foundation.root, x: 0, y: 0, absoluteX: 0, absoluteY: 0, items: [], files: [] } as any, meta, env.foundation as any),
    /资源/,
  );

  const badGesture: PanelDropMetadata = { source: panelDropSource, card: 'gesture', kind: 'gesture', gestureId: gestures[0].id, size: 1, requestId: 7 };
  await assert.rejects(
    insertPanelDrop(env.api, { node: env.page, x: 0, y: 0, absoluteX: 0, absoluteY: 0, items: [], files: [] } as any, badGesture, env.foundation as any),
    /1.6px/,
  );

  // Page changes while importing annotation component
  env.setImportHook(async key => {
    env.api.currentPage = { id: 'page-2', type: 'PAGE' };
    return { key, createInstance: () => assert.fail('should not create instance after page change') };
  });
  const annMeta: PanelDropMetadata = { source: panelDropSource, card: 'flowchart', kind: 'annotation', requestId: 8 };
  await assert.rejects(
    insertPanelDrop(env.api, { node: env.page, x: 0, y: 0, absoluteX: 0, absoluteY: 0, items: [], files: [] } as any, annMeta, env.foundation as any),
    /页面或落点已变化/,
  );
  assert.equal(env.page.children.filter((c: any) => !['locked'].includes(c.id)).length, 0);
});
