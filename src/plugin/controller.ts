import { captureExistingNoteTarget, captureNoteTarget, inspectNoteSelection, insertNote, updateNote } from './notes';
import { annotationComponentKey, captureAnnotationTarget, insertAnnotations } from './annotation';
import { annotationLink, annotationNumber, isOnPage, selectedAnnotation, setAnnotationLink } from './annotation-link';
import { applyFlowchartNumberLink, flowchartNumberContext, syncFlowchartNumbers } from './flowchart-number';
import { captureGestureTarget, insertGestures } from './gesture';
import { showToast } from './toast';
import { emptyDraft, type AnnotationAssociation, type Draft, type FromPlugin, type SelectionState, type Settings, type ToPlugin, toolCards, type ToolCard, validDraft, validPanelDrop, validSettings } from '../shared';
import { insertPanelDrop } from './panel-drop';
import { isConditionNode, isConnectableType, labelText, magnets, readLabel, selectionState } from './logic';
import { captureFlowchartTarget, insertFlowchart } from './flowchart';
import { archiveFoundation, findFoundation, validateFoundation, FoundationError, type Foundation } from './foundation';

const font = { family: 'Noto Sans SC', style: 'Medium' };
const defaultFonts: FontName[] = [{ family: 'Inter', style: 'Medium' }, { family: 'Inter', style: 'Regular' }, font];
const metadataKey = 'ue-connector-v1';
const settingsKey = 'ue-settings-v1';

function rgbFromHex(hex: string): RGB {
  return {
    r: parseInt(hex.slice(1, 3), 16) / 255,
    g: parseInt(hex.slice(3, 5), 16) / 255,
    b: parseInt(hex.slice(5, 7), 16) / 255,
  };
}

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
  const label = readLabel(node.text.characters, saved);
  return { ...label, number: annotationLink(node) && saved ? saved.number : label.number, color };
}

export class ConnectorController {
  private activeCards: ToolCard[] = ['connector', 'flowchart'];
  private cardEpoch = { connector: 0, flowchart: 0, gesture: 0, notes: 0 };
  private state: SelectionState = selectionState([], undefined, 0);
  private gestureSelection = '';
  private annotationSelection = '';
  private signature = '';
  private settings: Settings = { auto: false, colors: [] };
  private operations = Promise.resolve();
  private settingsWrites = Promise.resolve();
  private foundationReady = false;
  private watchingFoundation = false;
  private foundationWarning = false;
  private foundationTimer: ReturnType<typeof setTimeout> | undefined;
  private annotationTimer: ReturnType<typeof setTimeout> | undefined;
  private observedPage?: PageNode;

  constructor(private api: PluginAPI) {}

  private send(message: FromPlugin) { this.api.ui.postMessage(message); }

  async start() {
    const saved: unknown = await this.api.clientStorage.getAsync(settingsKey);
    if (validSettings(saved)) this.settings = saved;
    await this.api.loadAllPagesAsync();
    this.api.on('selectionchange', () => this.selection());
    this.api.on('currentpagechange', () => { this.observeAnnotationPage(); this.signature = ''; this.selection(); this.scheduleFoundationCheck(); });
    this.api.on('documentchange', () => { this.noteSelection(); this.scheduleFoundationCheck(); });
    this.api.on('drop', event => this.handleDrop(event));
    this.api.ui.onmessage = (message: ToPlugin) => this.receive(message);
    this.observeAnnotationPage();
  }

  private selection(force = false) {
    const nodes = this.api.currentPage.selection;
    const signature = this.api.currentPage.id + ':' + nodes.map(n => n.id).sort().join(',');
    if (!force && signature === this.signature) return;
    this.signature = signature;
    const previous = this.state.kind === 'annotation' && this.state.ids.length === 1 ? { ...this.state, kind: 'one' as const } : this.state;
    let state = selectionState(nodes, previous, this.state.revision + 1);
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
    if (signature === this.annotationSelection) state = {
      revision: state.revision, ids: nodes.map(node => node.id), kind: 'annotation', label: '已选中标注，点击标注可继续新增',
    };
    else this.annotationSelection = '';
    const numberAssociation = flowchartNumberContext(this.api.currentPage);
    const association = numberAssociation ? undefined : this.association(nodes);
    if (numberAssociation) {
      state = { revision: state.revision, ids: nodes.map(n => n.id), kind: 'annotation', label: '已选中数字编号', numberAssociation };
    } else if (association && nodes.some(selectedAnnotation)) {
      state = { revision: state.revision, ids: nodes.map(n => n.id), kind: 'annotation', label: '编辑编号关联', association };
    } else if (association) {
      state.association = association;
      this.scheduleAnnotationSync();
    }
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
        if (!association && annotationLink(targetNode)) this.state.numberReadOnly = true;
        void this.connectorCondition(targetNode, this.state);
      }
    }
    this.send({ type: 'selection', selection: this.state });
    this.noteSelection();
  }

  private association(nodes: readonly SceneNode[]): AnnotationAssociation | undefined {
    const annotations = nodes.flatMap(node => selectedAnnotation(node) ?? []);
    const lines = nodes.filter((node): node is ConnectorNode => node.type === 'CONNECTOR');
    if (nodes.length === 1 && lines.length === 1 && annotationLink(lines[0])) return { status: 'linked', label: '已关联' };
    if (!annotations.length) return;
    // An ordinary pair of connectable endpoints still uses the existing create flow.
    if (nodes.length === 2 && !lines.length && nodes.every(node => isConnectableType(node.type))) return;
    const waiting = (label: string): AnnotationAssociation => ({ status: 'waiting', label });
    if (nodes.length === 1) return waiting('按住 Shift，追加选择一条已有连线');
    if (nodes.length !== 2 || annotations.length !== 1 || lines.length !== 1) return waiting('请选择一条已有连线和一个标注组件');
    const [line] = lines, [annotation] = annotations;
    const page = this.api.currentPage;
    if (!isOnPage(line, page) || !isOnPage(annotation, page)) return waiting('请选择工作画布中的连线与标注');
    if (annotationLink(line)) return waiting('此连线已关联，请单选连线后解除');
    if (page.findAllWithCriteria({ types: ['CONNECTOR'] }).some(item => annotationLink(item) === annotation.id)) return waiting('此标注已关联另一条连线');
    const number = annotationNumber(annotation)?.trim();
    return number ? { status: 'ready', label: '关联后使用标注编号 ' + number } : waiting('请先填写标注编号');
  }

  private readonly annotationChanges = ({ nodeChanges }: NodeChangeEvent) => {
    if (nodeChanges.some(change => change.type !== 'PROPERTY_CHANGE' ||
      change.properties.some(key => key === 'componentProperties' || key === 'parent' || key === 'pluginData'))) {
      this.scheduleAnnotationSync();
    }
  };

  private observeAnnotationPage() {
    this.observedPage?.off?.('nodechange', this.annotationChanges);
    this.observedPage = this.api.currentPage;
    this.observedPage.on?.('nodechange', this.annotationChanges);
    this.scheduleAnnotationSync();
  }

  private scheduleAnnotationSync() {
    const page = this.api.currentPage;
    const epoch = this.cardEpoch.connector;
    clearTimeout(this.annotationTimer);
    this.annotationTimer = setTimeout(() => {
      this.operations = this.operations.then(() => {
        if (this.api.currentPage.id !== page.id || !this.foundationReady) return;
        try {
          const association = syncFlowchartNumbers(page);
          const previous = this.state.numberAssociation;
          if (this.current(this.state) && (association?.status !== previous?.status || association?.label !== previous?.label)) {
            if (!!association !== !!previous) this.selection(true);
            else {
              this.state = { ...this.state, numberAssociation: association };
              this.send({ type: 'flowchart-number-context', revision: this.state.revision, association });
            }
          }
        } catch (error) {
          showToast(this.api, '数字编号同步失败：' + (error instanceof Error ? error.message : String(error)), true);
        }
        return this.syncAnnotations(page, epoch);
      })
        .catch(error => { showToast(this.api, '标注编号同步失败：' + (error instanceof Error ? error.message : String(error)), true); });
    }, 80);
  }

  private async syncAnnotations(page: PageNode, epoch: number) {
    const active = () => this.activeCards.includes('connector') && epoch === this.cardEpoch.connector && this.api.currentPage.id === page.id;
    if (!active() || !this.foundationReady) return;
    const nodes = page.findAllWithCriteria({ types: ['CONNECTOR'] });
    const missing = new Set<string>();
    for (const node of nodes) {
      const id = annotationLink(node);
      if (!id || !isOnPage(node, page)) continue;
      const annotation = await this.api.getNodeByIdAsync(id);
      if (!active()) return;
      if (!annotation || !isOnPage(annotation, page) || annotationNumber(annotation) === undefined) {
        missing.add(node.id);
        continue;
      }
      if (annotationNumber(annotation)?.trim() === readDraft(node).number) continue;
      await this.loadFonts(node);
      if (!active() || node.removed || annotationLink(node) !== id) continue;
      const number = annotationNumber(annotation)?.trim();
      if (number !== undefined && isOnPage(annotation, page) && isOnPage(node, page) && number !== readDraft(node).number) {
        this.writeAnnotationNumber(node, number);
      }
    }
    if (!active() || !this.current(this.state)) return;
    const selection = page.selection;
    const line = selection.length === 1 && selection[0].type === 'CONNECTOR' ? selection[0] : undefined;
    const association = this.state.numberAssociation ? undefined
      : line && missing.has(line.id) ? { status: 'missing' as const, label: '标注已失效' } : this.association(selection);
    const wasLinked = this.state.association?.status === 'linked' || this.state.association?.status === 'missing';
    const displayedLine = line ?? (this.state.kind === 'connector' ? nodes.find(node => node.id === this.state.connectorIds?.[0]) : undefined);
    const currentNumber = displayedLine && (wasLinked || annotationLink(displayedLine)) ? readDraft(displayedLine).number : undefined;
    const number = currentNumber !== this.state.draft?.number ? currentNumber : undefined;
    if (association?.status === this.state.association?.status && association?.label === this.state.association?.label && number === undefined) return;
    this.state = { ...this.state, association, draft: this.state.draft && number !== undefined ? { ...this.state.draft, number } : this.state.draft };
    this.send({ type: 'annotation-link-context', revision: this.state.revision, association, number });
  }

  private writeAnnotationNumber(node: ConnectorNode, number: string) {
    const draft = { ...readDraft(node), number };
    const text = labelText(draft);
    const wasEmpty = !node.text.characters;
    const locked = node.locked;
    try {
      node.locked = false;
      node.text.characters = text;
      if (text) node.text.setRangeListOptions(0, text.length, { type: 'NONE' });
      if (node.textBackground) {
        if (!text) node.textBackground.fills = [];
        else if (wasEmpty) node.textBackground.fills = [{ type: 'SOLID', color: rgbFromHex(draft.color) }];
      }
      node.setPluginData(metadataKey, JSON.stringify(draft));
    } finally { node.locked = locked; }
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

  private async noteSelection() {
    const revision = this.state.revision;
    const result = await inspectNoteSelection(this.api);
    if (revision !== this.state.revision) return;
    this.send({ type: 'note-selection', revision, ...result });
  }

  private cardGuard(card: ToolCard) {
    const epoch = this.cardEpoch[card];
    return () => { if (!this.activeCards.includes(card) || epoch !== this.cardEpoch[card]) throw new Error('卡片已收起，操作已取消。'); };
  }

  private handleDrop(event: DropEvent): boolean {
    if (!validPanelDrop(event.dropMetadata)) return true;
    const metadata = event.dropMetadata;
    const card = metadata.card;
    if (!this.activeCards.includes(card)) {
      this.send({ type: 'drop-result', card, requestId: metadata.requestId, error: '卡片已收起，操作已取消。' });
      return false;
    }
    const guard = this.cardGuard(card);
    const page = this.api.currentPage;
    this.send({ type: 'drop-start', card, requestId: metadata.requestId });
    this.operations = this.operations.then(async () => {
      try {
        guard();
        const foundation = await this.requireFoundation();
        const { node } = await insertPanelDrop(this.api, event, metadata, foundation, guard);
        if (metadata.kind === 'annotation') this.annotationSelection = page.id + ':' + node.id;
        if (metadata.kind === 'gesture') this.gestureSelection = page.id + ':' + node.id;
        this.api.currentPage.selection = [node];
        this.selection(metadata.kind === 'annotation' || metadata.kind === 'number' || metadata.kind === 'gesture');
        this.send({ type: 'drop-result', card, requestId: metadata.requestId });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (!(error instanceof FoundationError)) showToast(this.api, reason, true);
        this.send({ type: 'drop-result', card, requestId: metadata.requestId, error: reason });
      }
    });
    return false;
  }

  receive(message: ToPlugin) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'active-cards' && Array.isArray(message.cards) && message.cards.every(card => toolCards.includes(card))) {
      const next: ToolCard[] = message.cards.includes('notes') ? ['notes' as const] : message.cards;
      const connectorOpened = !this.activeCards.includes('connector') && next.includes('connector');
      for (const card of toolCards) {
        if (this.activeCards.includes(card) !== next.includes(card)) this.cardEpoch[card]++;
      }
      this.activeCards = next;
      if (connectorOpened) this.scheduleAnnotationSync();
    } else if (message.type === 'annotation-link' && ['link', 'locate', 'unlink'].includes(message.action)) {
      const target = this.state;
      const guard = this.cardGuard('connector');
      this.operations = this.operations.then(() => this.applyAnnotationLink(message, target, guard));
    } else if (message.type === 'flowchart-number-link' && ['link', 'locate', 'unlink'].includes(message.action)) {
      const target = this.state;
      const page = this.api.currentPage;
      const guard = this.cardGuard('flowchart');
      const verify = () => {
        guard();
        if (this.api.currentPage.id !== page.id || target.revision !== message.revision || !this.current(target)) {
          throw new Error('选区已变化，请重新选择。');
        }
      };
      this.operations = this.operations.then(async () => {
        const result = { type: 'flowchart-number-link-result' as const, requestId: message.requestId, revision: message.revision };
        try {
          verify();
          const foundation = await this.requireFoundation();
          const assertCurrent = () => { verify(); validateFoundation(foundation.root); };
          assertCurrent();
          await applyFlowchartNumberLink(this.api, page, message.action, assertCurrent);
          this.selection(true);
          this.send(result);
        } catch (error) {
          this.send({ ...result, error: error instanceof Error ? error.message : String(error) });
        }
      });
    } else if (message.type === 'insert-note' || message.type === 'update-note') {
      const isUpdate = message.type === 'update-note';
      const guard = this.cardGuard('notes');
      let addTarget: ReturnType<typeof captureNoteTarget> | undefined;
      if (!isUpdate) try { addTarget = captureNoteTarget(this.api); } catch {}
      this.operations = this.operations.then(async () => {
        try {
          guard();
          if (message.revision !== this.state.revision) throw new Error(isUpdate ? '请选择有效 Note 后重试。' : '请选择有效图层后重试。');
          const target = isUpdate ? await captureExistingNoteTarget(this.api) : addTarget;
          if (!target) throw new Error('请选择有效图层后重试。');
          const foundation = await this.requireFoundation();
          const assertCurrent = () => { guard(); validateFoundation(foundation.root); if (message.revision !== this.state.revision || foundation.root.removed) throw new Error('目标或 Foundation 已变化，请重试。'); };
          if (target.kind === 'update') await updateNote(this.api, target, message.draft, assertCurrent);
          else await insertNote(this.api, target, message.draft, assertCurrent);
          this.send({ type: 'note-result', requestId: message.requestId, revision: message.revision });
          showToast(this.api, isUpdate ? '已更新 Handoff Note' : '已添加 Handoff Note');
        } catch (error) { this.send({ type: 'note-result', requestId: message.requestId, revision: message.revision, error: error instanceof Error ? error.message : String(error) }); }
      });
    } else if (message.type === 'toast' && typeof message.message === 'string' && message.message.trim()) {
      showToast(this.api, message.message, message.error === true);
    } else if (message.type === 'ready') {
      this.send({ type: 'init', settings: this.settings });
      this.selection(true);
      this.operations = this.operations.then(() => this.refreshFoundation(true));
    } else if (message.type === 'foundation-watch' || message.type === 'foundation-check') {
      this.watchingFoundation = true;
      this.operations = this.operations.then(() => this.refreshFoundation(true));
    } else if (message.type === 'settings' && validSettings(message.settings)) {
      const guard = this.cardGuard('connector');
      this.settingsWrites = this.settingsWrites.then(async () => {
        try {
          await this.requireFoundation();
          guard();
          await this.api.clientStorage.setAsync(settingsKey, message.settings);
          this.settings = message.settings;
          this.send({ type: 'settings-result', requestId: message.requestId, settings: this.settings });
        } catch {
          this.send({ type: 'settings-result', requestId: message.requestId, settings: this.settings, error: '个人设置保存失败，请重试。' });
        }
      });
    } else if (message.type === 'insert-annotation' && (message.kind === undefined || message.kind === 'annotation' || message.kind === 'number')) {
      const guard = this.cardGuard('flowchart');
      const target = captureAnnotationTarget(this.api);
      this.operations = this.operations.then(async () => {
        try {
          guard();
          const foundation = await this.requireFoundation();
          const nodes = await insertAnnotations(this.api, target, foundation, guard, message.kind);
          if (message.kind !== 'number') this.annotationSelection = target.page.id + ':' + nodes.map(node => node.id).sort().join(',');
          this.api.currentPage.selection = nodes;
          this.selection(true);
          this.send({ type: 'annotation-result', requestId: message.requestId, nodes: nodes.map(node => ({
            id: node.id, name: node.name, parentId: node.parent!.id, width: node.width, height: node.height,
          })) });
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          if (!(error instanceof FoundationError)) showToast(this.api, reason, true);
          this.send({ type: 'annotation-result', requestId: message.requestId, error: reason });
        }
      });
    } else if (message.type === 'insert-gesture') {
      const guard = this.cardGuard('gesture');
      const target = captureGestureTarget(this.api);
      this.operations = this.operations.then(async () => {
        try {
          guard();
          const foundation = await this.requireFoundation();
          const nodes = await insertGestures(this.api, message.gestureId, target, foundation, message.size, guard);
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
      const guard = this.cardGuard('flowchart');
      const target = captureFlowchartTarget(this.api);
      this.operations = this.operations.then(async () => {
        try {
          guard();
          await this.requireFoundation();
          const node = await insertFlowchart(this.api, message.kind, target, guard);
          this.selection();
          this.send({ type: 'flowchart-result', requestId: message.requestId, node });
        } catch (error) {
          this.send({ type: 'flowchart-result', requestId: message.requestId, error: error instanceof Error ? error.message : String(error) });
        }
      });
    } else if (message.type === 'apply' && validDraft(message.draft)) {
      const guard = this.cardGuard('connector');
      const target = { ...this.state, ids: [...this.state.ids] };
      this.operations = this.operations.then(() => this.apply(message, target, guard));
    }
  }

  private current(target: SelectionState) {
    // Read actual selection too: Figma's event may still be queued after an await.
    const ids = this.api.currentPage.selection.map(n => n.id).sort().join(',');
    return target.revision === this.state.revision && target.ids.slice().sort().join(',') === ids;
  }

  private async applyAnnotationLink(message: Extract<ToPlugin, { type: 'annotation-link' }>, target: SelectionState, guard: () => void) {
    const result: Extract<FromPlugin, { type: 'annotation-link-result' }> = {
      type: 'annotation-link-result', requestId: message.requestId, revision: message.revision,
    };
    const page = this.api.currentPage;
    const verify = () => {
      guard();
      if (page.id !== this.api.currentPage.id || message.revision !== target.revision || !this.current(target)) throw new Error('选区已变化，请重新选择。');
    };
    try {
      verify();
      const foundation = await this.requireFoundation();
      verify();
      const lines = page.selection.filter((node): node is ConnectorNode => node.type === 'CONNECTOR');
      const line = lines[0];
      if (lines.length !== 1 || !isOnPage(line, page)) throw new Error('请选择一条已有连线。');
      const source = annotationLink(line);
      if (message.action === 'link') {
        const context = this.association(page.selection);
        if (context?.status !== 'ready') throw new Error(context?.label || '请同时选中一条连线和一个标注。');
        const annotation = page.selection.flatMap(node => selectedAnnotation(node) ?? [])[0];
        const [component] = await Promise.all([annotation.getMainComponentAsync(), this.loadFonts(line)]);
        verify();
        validateFoundation(foundation.root);
        const number = annotationNumber(annotation)?.trim();
        const latest = this.association(page.selection);
        if (line.removed || annotation.removed || component?.key !== annotationComponentKey || !number || latest?.status !== 'ready') {
          throw new Error(latest?.status === 'waiting' ? latest.label : '请选择有效的 Kit 标注和连线。');
        }
        this.writeAnnotationNumber(line, number);
        setAnnotationLink(line, annotation.id);
        this.api.commitUndo();
        page.selection = [line];
      } else {
        if (page.selection.length !== 1 || !source) throw new Error('请单选已关联的连线。');
        if (message.action === 'unlink') {
          setAnnotationLink(line);
          this.api.commitUndo();
          this.state = { ...this.state, association: undefined };
          this.send({ type: 'annotation-link-context', revision: this.state.revision });
          return;
        } else {
          const annotation = await this.api.getNodeByIdAsync(source);
          verify();
          if (annotation?.type !== 'INSTANCE' || !isOnPage(annotation, page) || annotationNumber(annotation) === undefined) throw new Error('标注已失效，可解除关联。');
          page.selection = [annotation];
          this.api.viewport.scrollAndZoomIntoView([annotation]);
        }
      }
      this.selection(true);
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
    } finally { this.send(result); }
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
      const color = rgbFromHex(draft.color);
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
      } else {
        if (!node.text.characters.length) node.text.characters = ' ';
        node.text.setRangeListOptions(0, node.text.characters.length, { type: 'NONE' });
        node.text.characters = '';
        node.text.fontName = font;
        node.text.fontSize = 32;
      }

      // Match the native Foundation probe: apply the background after the label is formatted.
      node.textBackground.fills = text ? [...node.strokes] : [];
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
      const wasWatching = this.watchingFoundation;
      const foundation = await findFoundation(this.api);
      const archived = archive ? await archiveFoundation(this.api, foundation) : undefined;
      this.foundationReady = true;
      this.foundationWarning = false;
      this.watchingFoundation = false;
      if (wasWatching && archived?.created && this.api.currentPage.id !== archived.page.id) {
        try {
          await this.api.setCurrentPageAsync(archived.page);
          if (!foundation.root.removed && this.api.currentPage.id === archived.page.id) {
            this.api.viewport?.scrollAndZoomIntoView?.([foundation.root]);
          }
        } catch { /* Archival succeeded even if page navigation is unavailable. */ }
      }
      this.send({ type: 'foundation', state: { status: 'ready' } });
      this.scheduleAnnotationSync();
    } catch (error) { this.foundationFailure(error, false); }
  }

  private async apply(message: Extract<ToPlugin, { type: 'apply' }>, target: SelectionState, guard: () => void) {
    const current = () => { guard(); return this.current(target); };
    let wrapper: FrameNode | undefined;
    let created: ConnectorNode | undefined;
    const result: Extract<FromPlugin, { type: 'result' }> = { type: 'result', requestId: message.requestId, revision: target.revision };
    try {
      if (message.revision !== target.revision || !current()) return;
      if (!['pair', 'connector'].includes(target.kind)) return;
      const foundation = await this.requireFoundation();
      if (!current()) return;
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
        if (!current() || nodes.some(n => n.removed)) return;
        for (const node of nodes) {
          this.write(node, annotationLink(node) ? { ...message.draft, number: readDraft(node).number } : message.draft);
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
      if (!current()) return;
      if (existing) {
        this.api.currentPage.selection = [existing];
        this.selection();
        return;
      }
      const source = foundation.connector;
      await this.loadFonts(source);
      await this.requireFoundation();
      if (!current() || start.removed || end.removed) return;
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
      // A tutorial example can include other layers alongside its Connector.
      for (const child of [...wrapper.children]) {
        if (child.id !== node.id) child.remove();
      }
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
