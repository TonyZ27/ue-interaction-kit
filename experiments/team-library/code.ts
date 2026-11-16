import { startFoundation } from '../foundation/probe';
// Read-only library source: a5e4KMPtzlA3k18SxpTWUN / 44103:509.
const componentKey = '2a7299403aa3a25333b19be0365b37654ebdadd7';
const storageKey = 'team-library-probe-v1';
const testName = '[UE Kit 实验] Team Library · 单指单击 · 可删除';
figma.showUI(__html__, { width: 510, height: 560 });

async function testPage() {
  const page = await figma.getNodeByIdAsync('47:11997');
  if (!figma.root.name.includes('Kit') || page?.type !== 'PAGE' || page.name !== 'Test') {
    throw new Error('本实验只在指定 Kit 的 Test 页面运行，不操作 Library。');
  }
  await figma.setCurrentPageAsync(page);
  return page;
}

async function inspect(frame: FrameNode) {
  const instance = frame.children.find(n => n.type === 'INSTANCE');
  const detached = frame.children.find(n => n.type === 'FRAME');
  if (instance?.type !== 'INSTANCE' || detached?.type !== 'FRAME') throw new Error('实验节点缺失。');
  const main = await instance.getMainComponentAsync();
  if (!main || main.key !== componentKey || !main.remote) throw new Error('实例未关联到预期远程组件。');
  return {
    frameId: frame.id,
    instance: { id: instance.id, type: instance.type, name: instance.name, width: instance.width, height: instance.height },
    main: { id: main.id, name: main.name, key: main.key, remote: main.remote },
    detached: { id: detached.id, type: detached.type, children: detached.children.map(n => ({ type: n.type, name: n.name })) },
  };
}

async function run() {
  const page = await testPage();
  figma.ui.postMessage({ status: '正在按 Key 导入团队库组件…' });
  const component = await figma.importComponentByKeyAsync(componentKey);
  if (component.key !== componentKey || !component.remote) throw new Error('导入结果不是预期的远程组件。');
  if (figma.currentPage.id !== page.id) throw new Error('页面已切换，请重新运行。');
  let frame: FrameNode | undefined;
  const loose: SceneNode[] = [];
  try {
    const right = Math.max(0, ...page.children.map(n => n.absoluteBoundingBox ? n.absoluteBoundingBox.x + n.absoluteBoundingBox.width : 0));
    frame = figma.createFrame();
    frame.name = testName;
    frame.resize(520, 240);
    frame.x = right + 120;
    frame.y = 0;
    const instance = component.createInstance();
    loose.push(instance);
    frame.appendChild(instance);
    instance.x = 40;
    instance.y = 40;
    const copy = instance.clone();
    loose.push(copy);
    frame.appendChild(copy);
    const detached = copy.detachInstance();
    loose.push(detached);
    detached.name = '单指单击 · detached copy';
    detached.x = 300;
    detached.y = 40;
    const result = await inspect(frame);
    await figma.clientStorage.setAsync(storageKey, frame.id);
    figma.currentPage.selection = [frame];
    figma.viewport.scrollAndZoomIntoView([frame]);
    figma.commitUndo();
    return { success: true, stage: 'import + instance + detach', ...result };
  } catch (error) {
    for (const node of loose) if (!node.removed) node.remove();
    if (frame && !frame.removed) frame.remove();
    throw error;
  }
}

let busy = false;
figma.ui.onmessage = async (message: { type: string }) => {
  if (message.type === 'close') { figma.closePlugin(); return; }
  if (busy) return;
  if (message.type === 'foundation') { startFoundation(figma); return; }
  busy = true;
  try {
    let result: unknown;
    if (message.type === 'run') result = await run();
    else if (message.type === 'inspect' || message.type === 'cleanup') {
      const page = await testPage();
      const id: unknown = await figma.clientStorage.getAsync(storageKey);
      const frame = typeof id === 'string' ? await figma.getNodeByIdAsync(id) : null;
      if (frame?.type !== 'FRAME' || frame.name !== testName || frame.parent?.id !== page.id) throw new Error('没有找到本实验创建的测试区。');
      if (message.type === 'cleanup') {
        frame.remove();
        await figma.clientStorage.deleteAsync(storageKey);
        figma.commitUndo();
        result = { cleaned: id };
      } else result = { success: true, stage: 'persistence inspection', ...await inspect(frame) };
    } else throw new Error('未知实验操作。');
    figma.ui.postMessage({ result });
  } catch (error) {
    figma.ui.postMessage({ result: { success: false, error: error instanceof Error ? error.message : String(error) } });
  } finally { busy = false; }
};
