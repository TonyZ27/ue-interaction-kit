import config from './seed-config.json';
import { importShape, prepareSeed, seedName } from './portable';

figma.showUI(__html__, { width: 440, height: 470, title: 'Flowchart · 跨文件来源验证' });
let running = false;
figma.ui.onmessage = async message => {
  if (message?.type === 'close') return figma.closePlugin();
  if (running) return;
  running = true;
  try {
    let result;
    if (message.type === 'prepare') result = await prepareSeed(figma);
    else if (message.type === 'inspect-key') {
      const node = figma.currentPage.selection[0];
      if (figma.currentPage.selection.length !== 1 || node?.type !== 'COMPONENT' || node.name !== seedName) throw new Error('请仅选中准备好的 Flowchart Seed 组件。');
      result = { id: node.id, key: node.key, name: node.name, note: '有 key 不代表已经发布，必须发布后另文件验证。' };
    } else if (message.type === 'insert' && ['process', 'condition'].includes(message.kind)) {
      result = await importShape(figma, config.componentKey, message.kind);
    } else return;
    figma.ui.postMessage({ type: 'result', success: true, action: message.type, result });
  } catch (error) {
    figma.ui.postMessage({ type: 'result', success: false, action: message.type, error: String(error) });
  } finally { running = false; }
};
