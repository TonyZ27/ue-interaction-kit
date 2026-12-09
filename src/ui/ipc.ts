import type { PanelDropMetadata, ToPlugin } from '../shared';

export function postToPlugin(message: ToPlugin) {
  parent.postMessage({ pluginMessage: message }, '*');
}

export function postPluginDrop(clientX: number, clientY: number, label: string, dropMetadata: PanelDropMetadata) {
  parent.postMessage({
    pluginDrop: {
      clientX,
      clientY,
      items: [{ type: 'text/plain', data: label }],
      files: [],
      dropMetadata,
    },
  }, '*');
}
