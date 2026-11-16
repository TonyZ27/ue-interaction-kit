import { findFoundation } from '../../src/plugin/foundation';
import { annotationComponentKey, captureAnnotationTarget, insertAnnotations } from './annotation';

const name = '[UE Kit 实验] Annotation · 可删除';
const storageKey = 'annotation-probe-v1';
figma.showUI(__html__, { width: 520, height: 460 });
async function testPage() {
  const page = await figma.getNodeByIdAsync('47:11997');
  if (!figma.root.name.includes('Kit') || page?.type !== 'PAGE' || page.name !== 'Test') throw new Error('仅在指定 Kit / Test 页运行。');
  await figma.setCurrentPageAsync(page);
  return page;
}
async function inspect(frame: FrameNode) {
  const instances = frame.findAllWithCriteria({ types: ['INSTANCE'] });
  const details = await Promise.all(instances.map(async node => {
    const main = await node.getMainComponentAsync();
    if (main?.key !== annotationComponentKey || !main.remote || node.width !== 120 || node.height !== 120) throw new Error('远程身份或默认尺寸不正确。');
    return { id: node.id, parentId: node.parent!.id, width: node.width, height: node.height, remote: main.remote, key: main.key };
  }));
  return { success: true, frameId: frame.id, instances: details };
}
async function run() {
  const page = await testPage();
  const foundation = await findFoundation(figma);
  const right = Math.max(0, ...page.children.map(node => node.absoluteBoundingBox ? node.absoluteBoundingBox.x + node.absoluteBoundingBox.width : 0));
  const frame = figma.createFrame();
  frame.name = name; frame.resize(600, 400); frame.x = right + 120; frame.y = 0; frame.clipsContent = false;
  await figma.clientStorage.setAsync(storageKey, frame.id);
  const inner = figma.createFrame(); frame.appendChild(inner); inner.x = 100; inner.y = 100; inner.resize(180, 140);
  const target = figma.createRectangle(); inner.appendChild(target); target.x = 20; target.y = 30; target.resize(80, 40);
  const check = (value: boolean, label: string) => { if (!value) throw new Error(label); };
  const close = (a: number, b: number) => Math.abs(a - b) < .1;
  figma.currentPage.selection = [];
  const snapshot = captureAnnotationTarget(figma);
  const [loose] = await insertAnnotations(figma, snapshot, foundation);
  check(loose.parent === page && close(loose.x + 60, snapshot.center.x) && close(loose.y + 60, snapshot.center.y), '零选中视口中心失败');
  frame.appendChild(loose);
  figma.currentPage.selection = [target];
  const [first] = await insertAnnotations(figma, captureAnnotationTarget(figma), foundation);
  const origin = { x: target.absoluteTransform[0][2], y: target.absoluteTransform[1][2] };
  check(first.parent === frame && close(first.absoluteTransform[0][2] + 120, origin.x) && close(first.absoluteTransform[1][2] + 120, origin.y), '标注右下角对齐目标原点失败');
  figma.currentPage.selection = [first];
  const [second] = await insertAnnotations(figma, captureAnnotationTarget(figma), foundation);
  check(first.id !== second.id && !first.removed, '错误替换旧标注');
  frame.layoutMode = 'HORIZONTAL';
  figma.currentPage.selection = [target, second];
  const batch = await insertAnnotations(figma, captureAnnotationTarget(figma), foundation);
  check(batch.length === 2 && batch.every(node => node.parent === frame && node.layoutPositioning === 'ABSOLUTE'), '多选/Auto layout 失败');
  const stale = captureAnnotationTarget(figma);
  figma.currentPage.selection = [];
  let rejected = false;
  try { await insertAnnotations(figma, stale, foundation); } catch { rejected = true; }
  check(rejected, '过期选择未拒绝');
  figma.currentPage.selection = [frame]; figma.viewport.scrollAndZoomIntoView([frame]); figma.commitUndo();
  return { ...await inspect(frame), checks: ['viewport center', 'annotation bottom-right to target origin', 'always insert', 'batch', 'Auto layout absolute', 'stale selection rejected'] };
}
let busy = false;
figma.ui.onmessage = async ({ type }: { type: string }) => {
  if (busy) return;
  busy = true;
  try {
    if (type === 'run') figma.ui.postMessage(await run());
    else {
      const page = await testPage();
      const id = await figma.clientStorage.getAsync(storageKey);
      const frame = typeof id === 'string' ? await figma.getNodeByIdAsync(id) : null;
      if (frame?.type !== 'FRAME' || frame.name !== name || frame.parent !== page) throw new Error('未找到本实验测试区。');
      if (type === 'cleanup') { frame.remove(); await figma.clientStorage.deleteAsync(storageKey); figma.ui.postMessage({ cleaned: id }); }
      else figma.ui.postMessage(await inspect(frame));
    }
  } catch (error) { figma.ui.postMessage({ success: false, error: String(error) }); }
  finally { busy = false; }
};
