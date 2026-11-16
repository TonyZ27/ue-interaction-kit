import { postToPlugin } from './ipc';

// The plugin runtime renders this outside the panel using Figma's native toast.
export function toast(message: string, error = false) {
  postToPlugin({ type: 'toast', message, error });
}
