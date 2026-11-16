import { captureGestureTarget, insertGestures } from './gesture';
import { showToast } from './toast';
import { emptyDraft, type Draft, type FromPlugin, type SelectionState, type Settings, type ToPlugin, validDraft, validSettings } from '../shared';
import { isConditionNode, isConnectableType, labelText, magnets, readLabel, selectionState } from './logic';
import { captureFlowchartTarget, insertFlowchart } from './flowchart';
import { archiveFoundation, findFoundation, FoundationError, type Foundation } from './foundation';

const font = { family: 'Noto Sans SC', style: 'Medium' };
const defaultFonts: FontName[] = [{ family: 'Inter', style: 'Medium' }, { family: 'Inter', style: 'Regular' }, font];
const metadataKey = 'ue-connector-v1';
const settingsKey = 'ue-settings-v1';

function readDraft(node: ConnectorNode): Draft {
  let saved: Draft | undefined;
  try {
    const value: unknown = JSON.parse(node.getPluginData(metadataKey));
    if (validDraft(value)) saved = value;
  } catch { /* Existing native connectors may not have plugin metadata. */ }
  const paint = node.strokes.find(p => p.type === 'SOLID');
  const color = paint?.type === 'SOLID'
    ? '#' + [paint.color.r, paint.color.g, paint.color.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
    : emptyDraft.color;
  return { ...readLabel(node.text.characters, saved), color };
}

export class ConnectorController {
  private state: SelectionState = selectionState([], undefined, 0);
  private gestureSelection = '';
  private signature = '';
  private settings: Settings = { auto: true, colors: [] };
  private operations = Promise.resolve();
  private settingsWrites = Promise.resolve();
  private foundationReady = false;
  private watchingFoundation = false;
  private foundationWarning = false;
  private foundationTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private api: PluginAPI) {}

  private send(message: FromPlugin) { this.api.ui.postMessage(message); }

  async start() {
    const saved: unknown = await this.api.clientStorage.getAsync(settingsKey);
    if (validSettings(saved)) this.settings = saved;
    await this.api.loadAllPagesAsync();
    this.api.on('selectionchange', () => this.selection());
    this.api.on('currentpagechange', () => { this.signature = ''; this.selection(); this.scheduleFoundationCheck(); });
    this.api.on('documentchange', () => this.scheduleFoundationCheck());
    this.api.ui.onmessage = (message: ToPlugin) => this.receive(message);
  }

  private selection(force = false) {
    const nodes = this.api.currentPage.selection;
    const signature = this.api.currentPage.id + ':' + nodes.map(n => n.id).sort().join(',');
    if (!force && signature === this.signature) return;
    this.signature = signature;
    let state = selectionState(nodes, this.state, this.state.revision + 1);
    if (state.kind === 'invalid' && nodes.length > 0) {
      const childConnectors: string[] = [];
      for (const node of nodes) {
        if ('findAllWithCriteria' in node) {
          try {
            const found = (node as FrameNode).findAllWithCriteria({ types: ['CONNECTOR'] });
            childConnectors.push(...found.map(c => c.id));
          } catch {}
        }
      }
      if (childConnectors.length > 0) {
        state = {
          ...state,
          kind: 'connector',
          connectorIds: childConnectors,
          label: childConnectors.length === 1 ? '编辑选中的 Connector' : `编辑选中的 ${childConnectors.length} 个 Connector`,
        };
      }
    }
    if (signature === this.gestureSelection) state = {
      revision: state.revision, ids: nodes.map(node => node.id), kind: 'gesture', label: '已选中 Gesture，点击其他手势可替换',
    };
    else this.gestureSelection = '';
    this.state = state;
    if (this.state.kind === 'connector') {
      const targetId = this.state.connectorIds?.[0] ?? this.state.ids[0];
      let targetNode = (nodes.find(n => n.id === targetId) ?? nodes.find(n => n.type === 'CONNECTOR')) as ConnectorNode | undefined;
      if (!targetNode) {
        for (const node of nodes) {
          if ('findAllWithCriteria' in node) {
            try {
              const match = (node as FrameNode).findAllWithCriteria({ types: ['CONNECTOR'] }).find(c => c.id === targetId);
              if (match) { targetNode = match; break; }
            } catch {}
          }
        }
      }
      if (targetNode && targetNode.type === 'CONNECTOR') {
        this.state.draft = readDraft(targetNode);
        void this.connectorCondition(targetNode, this.state);
      }
    }
    this.send({ type: 'selection', selection: this.state });
  }

  private async connectorCondition(node: ConnectorNode, target: SelectionState) {
    const pageId = this.api.currentPage.id;
    const ids = [node.connectorStart, node.connectorEnd].flatMap(endpoint =>
      'endpointNodeId' in endpoint && endpoint.endpointNodeId ? [endpoint.endpointNodeId] : []);
    try {
      const endpoints = await Promise.all(ids.map(id => this.api.getNodeByIdAsync(id)));
      if (this.api.currentPage.id !== pageId || !this.current(target)) return;
      const condition = endpoints.some(endpoint => endpoint && isConditionNode(endpoint));
      this.state = { ...this.state, condition };
      this.send({ type: 'condition-context', revision: target.revision, condition });
    } catch { /* A deleted endpoint cannot provide a condition context. */ }
  }

  receive(message: ToPlugin) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'toast' && typeof message.message === 'string' && message.message.trim()) {
      showToast(this.api, message.message, message.error === true);
    } else if (message.type === 'ready') {
      this.send({ type: 'init', settings: this.settings });
      this.selection(true);
      this.operations = this.operations.then(() => this.refreshFoundation(true));
    } else if (message.type === 'foundation-watch' || message.type === 'foundation-check') {
      this.watchingFoundation = true;
      this.operations = this.operations.then(() => this.refreshFoundation(true));
    } else if (message.type === 'settings' && validSettings(message.settings)) {
      this.settingsWrites = this.settingsWrites.then(async () => {
        try {
          await this.requireFoundation();
          await this.api.clientStorage.setAsync(settingsKey, message.settings);
          this.settings = message.settings;
          this.send({ type: 'settings-result', requestId: message.requestId, settings: this.settings });
        } catch {
          this.send({ type: 'settings-result', requestId: message.requestId, settings: this.settings, error: '个人设置保存失败，请重试。' });
        }
      });
    } else if (message.type === 'insert-gesture') {
      const target = captureGestureTarget(this.api);
      this.operations = this.operations.then(async () => {
        try {
          const foundation = await this.requireFoundation();
          const nodes = await insertGestures(this.api, message.gestureId, target, foundation);
          this.gestureSelection = target.page.id + ':' + nodes.map(node => node.id).sort().join(',');
          this.api.currentPage.selection = nodes;
          this.selection(true);
          this.send({ type: 'gesture-result', requestId: message.requestId, nodes: nodes.map(node => ({
            id: node.id, name: node.name, parentId: node.parent!.id, width: node.width, height: node.height,
          })) });
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          if (!(error instanceof FoundationError)) showToast(this.api, reason, true);
          this.send({ type: 'gesture-result', requestId: message.requestId, error: reason });
        }
      });
    } else if (message.type === 'insert-flowchart' && (message.kind === 'process' || message.kind === 'condition')) {
      const target = captureFlowchartTarget(this.api);
      this.operations = this.operations.then(async () => {
        try {
          await this.requireFoundation();
          const node = await insertFlowchart(this.api, message.kind, target);
          this.selection();
          this.send({ type: 'flowchart-result', requestId: message.requestId, node });
        } catch (error) {
          this.send({ type: 'flowchart-result', requestId: message.requestId, error: error instanceof Error ? error.message : String(error) });
        }
      });
    } else if (message.type === 'apply' && validDraft(message.draft)) {
      const target = { ...this.state, ids: [...this.state.ids] };
      this.operations = this.operations.then(() => this.apply(message, target));
    }
  }

  private current(target: SelectionState) {
    // Read actual selection too: Figma's event may still be queued after an await.
    const ids = this.api.currentPage.selection.map(n => n.id).sort().join(',');
    return target.revision === this.state.revision && target.ids.slice().sort().join(',') === ids;
  }

  private async loadFonts(node?: ConnectorNode) {
    const fonts: FontName[] = [...defaultFonts];
    if (node) {
      if (node.text.fontName && node.text.fontName !== this.api.mixed) {
        fonts.push(node.text.fontName);
      }
      if (node.text.characters.length > 0) {
        try {
          fonts.push(...node.text.getRangeAllFontNames(0, node.text.characters.length));
        } catch {}
      }
    }
    const seen = new Set<string>();
    const unique: FontName[] = [];
    for (const f of fonts) {
      if (!f || !f.family || !f.style) continue;
      const key = `${f.family}::${f.style}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(f);
      }
    }
    await Promise.all(unique.map(f => this.api.loadFontAsync(f)));
  }

  private write(node: ConnectorNode, draft: Draft) {
    const locked = node.locked;
    try {
      node.locked = false;
      node.connectorStartStrokeCap = 'CIRCLE_FILLED';
      node.connectorEndStrokeCap = 'ARROW_LINES';
      node.connectorLineType = 'ELBOWED';
      node.strokeWeight = 4;
      const color = {
        r: parseInt(draft.color.slice(1, 3), 16) / 255,
        g: parseInt(draft.color.slice(3, 5), 16) / 255,
        b: parseInt(draft.color.slice(5, 7), 16) / 255,
      };
      node.strokes = [{ type: 'SOLID', color }];

      const text = labelText(draft);
      if (text.length > 0) {
        if (!node.text.characters.length) node.text.characters = ' ';
        node.text.setRangeListOptions(0, node.text.characters.length, { type: 'NONE' });
        node.text.characters = text;
        node.text.fontName = font;
        node.text.fontSize = 32;
        node.text.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
        node.text.setRangeFontName(0, text.length, font);
        node.text.setRangeFontSize(0, text.length, 32);
        node.text.setRangeFills(0, text.length, [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]);
        node.text.setRangeListOptions(0, text.length, { type: 'NONE' });
        if (node.textBackground) node.textBackground.fills = [{ type: 'SOLID', color }];
      } else {
        if (!node.text.characters.length) node.text.characters = ' ';
        node.text.setRangeListOptions(0, node.text.characters.length, { type: 'NONE' });
        node.text.characters = '';
        node.text.fontName = font;
        node.text.fontSize = 32;
        if (node.textBackground) node.textBackground.fills = [];
      }

      node.setPluginData(metadataKey, JSON.stringify(draft));
    } finally { node.locked = locked; }
  }

  private scheduleFoundationCheck() {
    if (!this.foundationReady && !this.watchingFoundation) return;
    clearTimeout(this.foundationTimer);
    this.foundationTimer = setTimeout(() => {
      this.operations = this.operations.then(() => this.refreshFoundation(this.watchingFoundation));
    }, 150);
  }

  private foundationFailure(error: unknown, required: boolean) {
    if (error instanceof FoundationError && error.code === 'STALE') {
      this.scheduleFoundationCheck();
      return;
    }
    const initialized = this.foundationReady || !!this.api.root.getPluginData('ue-foundation-v1');
    // Discovery caches the pasted root before archival finishes. An archival
    // error does not mean that the validated Foundation has disappeared.
    const lost = initialized && error instanceof FoundationError &&
      ['MISSING', 'INVALID', 'MULTIPLE'].includes(error.code);
    if (lost && !this.foundationWarning) {
      showToast(this.api, 'Foundation 已丢失或失效，请重新复制并粘贴 Foundation。', true);
      this.foundationWarning = true;
    }
    if (required || initialized) this.watchingFoundation = true;
    this.foundationReady = false;
    this.send({ type: 'foundation', required: required || initialized, state: {
      status: error instanceof FoundationError && ['MISSING', 'NOT_READY'].includes(error.code) ? 'missing' : 'error',
      error: error instanceof Error ? error.message : String(error),
    } });
  }

  private async requireFoundation(): Promise<Foundation> {
    try {
      const foundation = await findFoundation(this.api);
      if (!this.foundationReady) throw new FoundationError('NOT_READY', '请先复制并粘贴 Foundation，完成文件初始化。');
      return foundation;
    } catch (error) { this.foundationFailure(error, true); throw error; }
  }

  private async refreshFoundation(archive: boolean) {
    try {
      const foundation = await findFoundation(this.api);
      if (archive) await archiveFoundation(this.api, foundation);
      this.foundationReady = true;
      this.foundationWarning = false;
      this.watchingFoundation = false;
      this.send({ type: 'foundation', state: { status: 'ready' } });
    } catch (error) { this.foundationFailure(error, false); }
  }

  private async apply(message: Extract<ToPlugin, { type: 'apply' }>, target: SelectionState) {
    let wrapper: FrameNode | undefined;
    let created: ConnectorNode | undefined;
    const result: Extract<FromPlugin, { type: 'result' }> = { type: 'result', requestId: message.requestId, revision: target.revision };
    try {
      if (message.revision !== target.revision || !this.current(target)) return;
      if (!['pair', 'connector'].includes(target.kind)) return;
      const foundation = await this.requireFoundation();
      if (!this.current(target)) return;
      if (this.api.currentPage.selection.some(n => {
        let ancestor: BaseNode | null = n;
        while (ancestor) { if (ancestor.id === foundation.root.id) return true; ancestor = ancestor.parent; }
        return false;
      })) throw new Error('Foundation 是资源模板，请返回工作画布操作。');
      if (target.kind === 'connector') {
        const connectorIds = target.connectorIds && target.connectorIds.length > 0
          ? target.connectorIds
          : target.ids;
        const nodes = (await Promise.all(connectorIds.map(id => this.api.getNodeByIdAsync(id))))
          .filter((n): n is ConnectorNode => !!n && n.type === 'CONNECTOR');
        if (nodes.length === 0) throw new Error('连线已被删除，请重新选择。');
        await Promise.all(nodes.map(n => this.loadFonts(n)));
        await this.requireFoundation();
        if (!this.current(target) || nodes.some(n => n.removed)) return;
        for (const node of nodes) {
          this.write(node, message.draft);
        }
        this.api.commitUndo();
        result.draft = readDraft(nodes[0]);
        return;
      }
      const [start, end] = await Promise.all(target.ids.map(id => this.api.getNodeByIdAsync(id)));
      if (!start || !isConnectableType(start.type) || !end || !isConnectableType(end.type)) {
        throw new Error('对象已被删除或不支持连线，请重新选择。');
      }
      // Native endpoint bindings are the source of truth, including unmanaged lines.
      const existing = this.api.currentPage.findAllWithCriteria({ types: ['CONNECTOR'] }).find(node =>
        'endpointNodeId' in node.connectorStart && node.connectorStart.endpointNodeId === start.id &&
        'endpointNodeId' in node.connectorEnd && node.connectorEnd.endpointNodeId === end.id);
      if (!this.current(target)) return;
      if (existing) {
        this.api.currentPage.selection = [existing];
        this.selection();
        return;
      }
      const source = foundation.connector;
      await this.loadFonts(source);
      await this.requireFoundation();
      if (!this.current(target) || start.removed || end.removed) return;
      wrapper = (source.parent as FrameNode).clone();
      wrapper.locked = false;
      this.api.currentPage.appendChild(wrapper);
      wrapper.name = 'UE Connector · native container';
      wrapper.fills = [];
      wrapper.strokes = [];
      wrapper.clipsContent = false;
      const a = 'absoluteBoundingBox' in start ? start.absoluteBoundingBox : null;
      const b = 'absoluteBoundingBox' in end ? end.absoluteBoundingBox : null;
      if (!a || !b) throw new Error('所选对象缺少有效边界，无法创建连线。');
      wrapper.x = a.x;
      wrapper.y = a.y;
      const node = wrapper.findOne(n => n.type === 'CONNECTOR');
      if (!node || node.type !== 'CONNECTOR') throw new Error('原生 Connector 克隆失败。');
      created = node;
      node.locked = false;
      node.name = `${start.name} → ${end.name}`;
      const [from, to] = magnets(a, b);
      node.connectorStart = { endpointNodeId: start.id, magnet: from };
      node.connectorEnd = { endpointNodeId: end.id, magnet: to };
      this.write(node, message.draft);
      // Binding may move the native connector out of its cloned container.
      // Remove only the now-empty frame; never extract/delete a live parent.
      if (wrapper.children.length === 0 && node.parent?.id !== wrapper.id) wrapper.remove();
      this.api.commitUndo();
      this.api.currentPage.selection = [node];
      this.selection();
      result.draft = readDraft(node);
    } catch (error) {
      // Roll back only nodes created by this failed action.
      if (created && !created.removed) created.remove();
      if (wrapper && !wrapper.removed) wrapper.remove();
      result.error = String(error instanceof Error ? error.message : error);
    } finally {
      // A superseded operation still needs a receipt to release its UI pending state.
      this.send(result);
    }
  }
}
