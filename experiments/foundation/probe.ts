import { connect, findFoundation, FoundationError, insertShape, updateConnector, validateFoundation } from './runtime';
declare const FOUNDATION_UI: string;
const ownerKey = 'ue-foundation-probe-owner';
const resultKey = 'ue-foundation-probe-result';
const testName = '[UE Foundation Probe] 可删除';
type Record = { ids: string[]; rootId: string; connectorId: string; reverseId: string; processId: string; conditionId: string; gestureId: string; foundationId: string };

export function startFoundation(api: PluginAPI) {
  api.showUI(FOUNDATION_UI, { width: 580, height: 680 });
  let busy = false;
  const own = <T extends SceneNode>(node: T) => { node.setPluginData(ownerKey, 'v1'); return node; };
  const report = (result: unknown) => api.ui.postMessage({ result });
  const saved = (): Record | null => {
    const value = api.root.getPluginData(resultKey);
    return value ? JSON.parse(value) : null;
  };
  async function cleanup() {
    const record = saved();
    if (!record) return;
    for (const id of record.ids) {
      const node = await api.getNodeByIdAsync(id);
      if (node && 'remove' in node && node.getPluginData(ownerKey) === 'v1') node.remove();
    }
    api.root.setPluginData(resultKey, '');
  }
  async function inspect() {
    const record = saved();
    if (!record) throw new Error('尚无实验结果。');
    const nodes = await Promise.all([record.connectorId, record.reverseId, record.processId, record.conditionId, record.gestureId].map(id => api.getNodeByIdAsync(id)));
    const [connector, reverse, process, condition, gesture] = nodes;
    const foundation = await findFoundation(api);
    const main = gesture?.type === 'INSTANCE' ? await gesture.getMainComponentAsync() : null;
    return {
      success: connector?.type === 'CONNECTOR' && reverse?.type === 'CONNECTOR' && process?.type === 'SHAPE_WITH_TEXT' && condition?.type === 'SHAPE_WITH_TEXT' && main?.remote === true,
      stage: 'persistence inspection', foundationId: foundation.root.id, record,
      nativeTypes: nodes.map(n => n ? { id: n.id, type: n.type, name: n.name } : null),
      componentKey: main?.key, remote: main?.remote,
    };
  }
  async function suite() {
    const foundation = await findFoundation(api);
    const page = api.currentPage;
    await cleanup();
    const ids: string[] = [];
    const track = <T extends SceneNode>(node: T) => { own(node); ids.push(node.id); return node; };
    const record: Record = { ids, rootId: '', connectorId: '', reverseId: '', processId: '', conditionId: '', gestureId: '', foundationId: foundation.root.id };
    const checks: { name: string; pass: boolean }[] = [];
    const check = (name: string, pass: boolean) => { checks.push({ name, pass }); if (!pass) throw new Error(`验证未通过：${name}`); };
    const seedSnapshot = () => foundation.root.children.map(n => ({ id: n.id, type: n.type, parent: n.parent?.id, x: n.x, y: n.y }));
    const before = JSON.stringify(seedSnapshot());
    try {
      const right = Math.max(0, ...page.children.map(n => n.x + n.width));
      const root = track(api.createFrame());
      root.name = testName; root.resize(1100, 620); root.x = right + 160; root.y = 0;
      record.rootId = root.id;
      const a = api.createFrame(); root.appendChild(a); a.name = 'A'; a.resize(180, 100); a.x = 40; a.y = 50;
      const b = api.createFrame(); root.appendChild(b); b.name = 'B'; b.resize(180, 100); b.x = 750; b.y = 50;
      const frameTarget = api.createFrame(); root.appendChild(frameTarget); frameTarget.name = 'Flowchart Frame target'; frameTarget.resize(360, 220); frameTarget.x = 650; frameTarget.y = 300;
      const connector = track(await connect(api, foundation, a, b));
      record.connectorId = connector.id;
      check('初始空文案，无背景标签', connector.text.characters === '' && Array.isArray(connector.textBackground.fills) && connector.textBackground.fills.length === 0);
      const same = await connect(api, foundation, a, b);
      check('同向连接不重复生成', same.id === connector.id);
      const reverse = track(await connect(api, foundation, b, a)); record.reverseId = reverse.id;
      check('反向连接独立生成', reverse.id !== connector.id);
      await updateConnector(api, connector, '1', '中文内容更新');
      check('编号与中文内容更新', connector.text.characters === '1 · 中文内容更新');
      check('Medium 字重与无列表编号', connector.text.fontName !== api.mixed && connector.text.fontName.style === 'Medium' && connector.text.getRangeListOptions(0, connector.text.characters.length) !== api.mixed && (connector.text.getRangeListOptions(0, connector.text.characters.length) as { type: string }).type === 'NONE');
      await updateConnector(api, connector);
      check('更新后可再次清空', connector.text.characters === '' && Array.isArray(connector.textBackground.fills) && connector.textBackground.fills.length === 0);
      const boundsBefore = connector.absoluteBoundingBox;
      b.y += 80;
      const boundsAfter = connector.absoluteBoundingBox;
      check('端点仍绑定到 Frame', 'endpointNodeId' in connector.connectorStart && connector.connectorStart.endpointNodeId === a.id && 'endpointNodeId' in connector.connectorEnd && connector.connectorEnd.endpointNodeId === b.id);
      check('移动终点后连线几何改变', JSON.stringify(boundsBefore) !== JSON.stringify(boundsAfter));
      const p = track(await insertShape(api, foundation, 'process', page, { x: root.x + 230, y: root.y + 410 })); record.processId = p.id;
      const c = track(await insertShape(api, foundation, 'condition', frameTarget)); record.conditionId = c.id;
      check('流程直接插入页面', p.type === 'SHAPE_WITH_TEXT' && p.parent?.id === page.id);
      check('条件插入指定 Frame 并居中', c.type === 'SHAPE_WITH_TEXT' && c.parent?.id === frameTarget.id && Math.abs(c.x - (frameTarget.width - c.width) / 2) < 0.01);
      await api.loadFontAsync(p.text.fontName as FontName); p.text.characters = '流程 · 可编辑';
      await api.loadFontAsync(c.text.fontName as FontName); c.text.characters = '条件 · 可编辑';
      check('两类 Text Shape 文字更新', p.text.characters === '流程 · 可编辑' && c.text.characters === '条件 · 可编辑');
      const main = await api.importComponentByKeyAsync('2a7299403aa3a25333b19be0365b37654ebdadd7');
      const gesture = track(main.createInstance()); root.appendChild(gesture); gesture.x = 430; gesture.y = 330; record.gestureId = gesture.id;
      check('Library 组件保留远程实例关联', main.remote && (await gesture.getMainComponentAsync())?.key === main.key);
      check('Foundation 原生种子未移动或耗尽', before === JSON.stringify(seedSnapshot()) && foundation.carrier.children.length === 1);
      check('无残留副本空容器', !page.findAllWithCriteria({ types: ['FRAME'] }).some(n => n.name === foundation.carrier.name && n.id !== foundation.carrier.id && !n.children.length));
      const duplicate = foundation.root.clone();
      page.appendChild(duplicate);
      try {
        try { await findFoundation(api); check('重复 Foundation 拒绝继续', false); }
        catch (error) { check('重复 Foundation 拒绝继续', error instanceof FoundationError && error.code === 'MULTIPLE'); }
        duplicate.name = 'UE Interaction Kit · Foundation v2';
        try { validateFoundation(duplicate); check('不兼容版本拒绝继续', false); }
        catch (error) { check('不兼容版本拒绝继续', error instanceof FoundationError && error.code === 'INVALID'); }
        duplicate.name = foundation.root.name;
        const child = duplicate.children.find(n => n.name === 'ue-kit:process:v1'); child?.remove();
        try { validateFoundation(duplicate); check('损坏模板拒绝继续', false); }
        catch (error) { check('损坏模板拒绝继续', error instanceof FoundationError && error.code === 'INVALID'); }
      } finally { if (!duplicate.removed) duplicate.remove(); }
      api.currentPage.selection = [root]; api.viewport.scrollAndZoomIntoView([root]);
      api.commitUndo();
      return { success: true, stage: 'ordinary plugin foundation suite', checks, record, boundsBefore, boundsAfter };
    } catch (error) { return { success: false, stage: 'ordinary plugin foundation suite', checks, error: String(error), record }; }
    finally { api.root.setPluginData(resultKey, JSON.stringify(record)); }
  }
  api.ui.onmessage = async (message: { type: string; number?: string; content?: string }) => {
    if (message.type === 'close') { api.closePlugin(); return; }
    if (busy) return;
    busy = true;
    const page = api.currentPage;
    const selectionKey = page.selection.map(n => n.id).join('|');
    const checkTarget = () => {
      if (api.currentPage.id !== page.id || api.currentPage.selection.map(n => n.id).join('|') !== selectionKey) throw new FoundationError('STALE', '选区已变化，请重新操作。');
    };
    try {
      if (api.root.name.includes('Library')) throw new Error('实验禁止修改 Library。请在专用测试文件运行。');
      let result: unknown;
      if (message.type === 'check') {
        const f = await findFoundation(api);
        result = { success: true, stage: 'foundation discovery', rootId: f.root.id, processType: f.process.type, conditionType: f.condition.type, connectorType: f.connector.type };
      } else if (message.type === 'suite') result = await suite();
      else if (message.type === 'inspect') result = await inspect();
      else if (message.type === 'cleanup') { await cleanup(); api.commitUndo(); result = { cleaned: true }; }
      else if (message.type === 'process' || message.type === 'condition') {
        const f = await findFoundation(api);
        checkTarget();
        const selection = api.currentPage.selection;
        const target = selection.length === 1 && selection[0].type === 'FRAME' && selection[0].id !== f.root.id ? selection[0] : api.currentPage;
        const n = own(await insertShape(api, f, message.type, target)); api.currentPage.selection = [n]; api.commitUndo();
        result = { success: true, id: n.id, type: n.type, parentId: n.parent?.id };
      } else if (message.type === 'connect') {
        const pair = api.currentPage.selection;
        if (pair.length !== 2 || pair[0].type !== 'FRAME' || pair[1].type !== 'FRAME') throw new Error('请选择两个 Frame，可用鼠标框选或 Shift 追加。');
        const f = await findFoundation(api);
        checkTarget();
        const n = await connect(api, f, pair[0], pair[1]); api.currentPage.selection = [n]; api.commitUndo();
        result = { success: true, id: n.id, type: n.type, start: n.connectorStart, end: n.connectorEnd };
      } else if (message.type === 'update') {
        const n = api.currentPage.selection[0];
        if (api.currentPage.selection.length !== 1 || n?.type !== 'CONNECTOR') throw new Error('请选择一个原生 Connector。');
        await updateConnector(api, n, message.number, message.content); api.commitUndo();
        result = { success: true, id: n.id, text: n.text.characters };
      } else throw new Error('未知实验操作。');
      report(result);
    } catch (error) { report({ success: false, code: error instanceof FoundationError ? error.code : 'ERROR', error: String(error) }); }
    finally { busy = false; }
  };
}
