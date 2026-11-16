// Read-only identity/style capture from the designated Kit, 2026-11-16.
export const noteTypes = [
  { id: 'Update', label: 'Update', color: '#8D0FCD' },
  { id: 'New', label: 'NEW', color: '#01B50D' },
  { id: 'Remove', label: 'Remove', color: '#CD2314' },
  { id: 'TBD', label: 'TBD', color: '#FC6408' },
  { id: 'Type5', label: '热区', color: '#FF0000' },
] as const;
export type NoteType = typeof noteTypes[number]['id'];
export type NoteSize = 'Small' | 'Medium' | 'Large';
export const noteComponentKeys: Record<NoteSize, string> = {
  Small: 'af41e7da4c3bc435abc57e846f791362313a7b85',
  Medium: 'a556a16aef744c063a232e2b654efd62471cf044',
  Large: '40d7c01fa2f9222490c85fe07803497fad5d0f9e',
};
export interface NoteDraft { type: NoteType; version: string; content: string; href: string }
export const versionPattern = /^\d+(?:\.\d+)*$/;
export function noteSize(width: number): NoteSize {
  return width <= 2560 ? 'Small' : width < 7680 ? 'Medium' : 'Large';
}
export function validHref(value: string) {
  const match = /^https?:\/\/(\[[\da-f:]+\]|[^\s/:?#]+)(?::(\d{1,5}))?(?:[/?#][^\s]*)?$/i.exec(value.trim());
  if (!match || match[2] && Number(match[2]) > 65535) return false;
  const host = match[1];
  return host.startsWith('[') || host.split('.').every(label => /^[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?$/u.test(label));
}
