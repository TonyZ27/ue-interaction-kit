import type { ToPlugin } from '../shared';

export function postToPlugin(message: ToPlugin) {
  parent.postMessage({ pluginMessage: message }, '*');
}
