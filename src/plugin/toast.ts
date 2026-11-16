// All global notifications use Figma's native toast presentation.
export function showToast(api: PluginAPI, message: string, error = false) {
  return api.notify(message, { error });
}
