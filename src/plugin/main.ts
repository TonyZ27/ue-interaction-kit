import { ConnectorController } from './controller';

async function main() {
  const controller = new ConnectorController(figma);
  await controller.start();
  figma.showUI(__html__, { width: 360, height: 526, themeColors: true, title: 'UE Interaction Kit' });
}
main().catch(error => figma.closePlugin(`插件启动失败：${String(error)}`));
