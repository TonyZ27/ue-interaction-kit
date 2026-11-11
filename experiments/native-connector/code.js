// Technical experiment only. This is not the product implementation.
figma.showUI(__html__, { width: 420, height: 470, themeColors: true });
let running = false;
const created = [];
let phase = '等待运行';
let attempts = [];

function progress(next) {
  phase = next;
  figma.ui.postMessage({ type: 'progress', phase, attempts });
}

function requireConnector(node) {
  if (!node || node.removed || node.type !== 'CONNECTOR') {
    throw new Error('创建路径未保留有效的原生 Connector，已停止。');
  }
  return node;
}

function report(result) {
  figma.ui.postMessage({ type: 'result', result: { ...result, build: 'probe-3', phase, attempts } });
}

async function run() {
  progress('读取 Kit 文档和原生样例');
  const document = await figma.getNodeByIdAsync('7:509');
  const source = await figma.getNodeByIdAsync('11:1556');
  if (!document || document.name !== '产品交互文档' || !source || source.type !== 'CONNECTOR') {
    throw new Error('请只在指定的 Kit 文档中运行。未找到文档及原生 Connector 样例。');
  }
  let ancestor = source;
  while (ancestor && ancestor.id !== document.id) ancestor = ancestor.parent;
  if (!ancestor) throw new Error('Connector 不属于指定的产品交互文档，已停止。');
  let page = document;
  while (page.type !== 'PAGE') page = page.parent;
  if (figma.currentPage.id !== page.id) await figma.setCurrentPageAsync(page);
  progress('加载字体');
  await figma.loadFontAsync(source.text.fontName);
  await figma.loadFontAsync({ family: 'Noto Sans SC', style: 'Regular' });

  let connector;
  let connectorWrapper;
  progress('尝试 figma.createConnector()');
  try {
    connector = requireConnector(figma.createConnector());
    created.push(connector);
    attempts.push({ method: 'figma.createConnector()', success: true });
  } catch (error) {
    attempts.push({ method: 'figma.createConnector()', success: false, error: String(error) });
  }
  if (!connector) {
    progress('尝试 connector.clone()');
    try {
      connector = requireConnector(source.clone());
      created.push(connector);
      attempts.push({ method: 'connector.clone()', success: true });
    } catch (error) {
      attempts.push({ method: 'connector.clone()', success: false, error: String(error) });
    }
  }
  if (!connector) {
    progress('尝试 parentFrame.clone() 并保留克隆容器');
    let wrapper;
    try {
      wrapper = source.parent.clone();
      created.push(wrapper);
      connector = requireConnector(wrapper.findOne(node => node.type === 'CONNECTOR'));
      page.appendChild(wrapper);
      created.push(connector);
      connectorWrapper = wrapper;
      attempts.push({ method: 'parentFrame.clone()', success: true });
    } catch (error) {
      connector = undefined;
      attempts.push({ method: 'parentFrame.clone()', success: false, error: String(error) });
    } finally {
      if (wrapper && !connectorWrapper && !wrapper.removed) wrapper.remove();
    }
  }
  if (!connector) {
    report({ success: false, attempts, next: '普通插件的克隆路径受限。下一步验证原生剪贴板数据粘贴。' });
    return;
  }
  requireConnector(connector);

  progress('创建测试区和两个 Frame');
  const right = Math.max(0, ...page.children.filter(node => node !== connector).map(node => node.x + node.width));
  const stage = figma.createFrame();
  created.push(stage);
  stage.name = '[UE Kit 实验] 原生 Connector / 可删除';
  stage.resize(1000, 500);
  stage.x = right + 200;
  stage.y = document.y;
  stage.clipsContent = false;
  stage.fills = [{ type: 'SOLID', color: { r: 0.96, g: 0.97, b: 1 } }];

  const frames = [80, 680].map((x, index) => {
    const frame = figma.createFrame();
    created.push(frame);
    stage.appendChild(frame);
    frame.name = index === 0 ? '测试 Frame A — 移动我' : '测试 Frame B — 移动我';
    frame.resize(240, 160);
    frame.x = x;
    frame.y = 180;
    frame.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
    const label = figma.createText();
    created.push(label);
    frame.appendChild(label);
    label.fontName = { family: 'Noto Sans SC', style: 'Regular' };
    label.fontSize = 24;
    label.characters = index === 0 ? 'Frame A' : 'Frame B';
    label.x = 30;
    label.y = 60;
    return frame;
  });
  progress('定位 Connector（保留其原生父层级）');
  if (connectorWrapper) {
    connectorWrapper.name = '[UE Kit 实验] 原生 Connector 容器 / 可删除';
    connectorWrapper.x = stage.x;
    connectorWrapper.y = stage.y;
    connectorWrapper.clipsContent = false;
  } else if (connector.parent.id !== page.id) {
    page.appendChild(connector);
  }
  requireConnector(connector);
  if (!connector.parent) throw new Error('Connector 的父层级已失效');
  connector.name = '原生 Connector — A 路径验证';
  progress('绑定起点和终点');
  connector.connectorStart = { endpointNodeId: frames[0].id, magnet: 'RIGHT' };
  connector.connectorEnd = { endpointNodeId: frames[1].id, magnet: 'LEFT' };
  progress('更新端点样式、颜色和线宽');
  connector.connectorStartStrokeCap = 'CIRCLE_FILLED';
  connector.connectorEndStrokeCap = 'ARROW_LINES';
  connector.strokeWeight = 4;
  connector.strokes = [{ type: 'SOLID', color: { r: 0.2, g: 0.3294117647, b: 1 } }];
  progress('更新标签字体、编号和内容');
  connector.text.fontName = { family: 'Noto Sans SC', style: 'Regular' };
  connector.text.fontSize = 32;
  connector.text.characters = 'A-01 · 原生连接测试';
  connector.text.setRangeListOptions(0, connector.text.characters.length, { type: 'NONE' });
  progress('检查节点并选中结果');
  requireConnector(connector);
  figma.currentPage.selection = [connector];
  figma.viewport.scrollAndZoomIntoView([stage]);
  report({ success: true, stageId: stage.id, connectorId: connector.id,
    wrapperId: connectorWrapper ? connectorWrapper.id : null,
    type: connector.type, start: connector.connectorStart, end: connector.connectorEnd,
    text: connector.text.characters, fontName: connector.text.fontName,
    fontSize: connector.text.fontSize, strokeWeight: connector.strokeWeight,
    next: '关闭插件后拖动两个测试 Frame，观察连接线是否仍跟随。此项必须实测。' });
}

figma.ui.onmessage = async message => {
  if (message.type === 'close') return figma.closePlugin();
  if (running) return;
  if (message.type === 'run') {
    running = true;
    attempts = [];
    try {
      await run();
    } catch (error) {
      report({ success: false, error: String(error), createdNodeIds: created.filter(node => !node.removed).map(node => node.id) });
    } finally {
      running = false;
    }
  }
  if (message.type === 'cleanup') {
    for (const node of created.slice().reverse()) if (!node.removed) node.remove();
    created.length = 0;
    report({ cleaned: true });
  }
};
