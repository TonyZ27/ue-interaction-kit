import type { GestureId } from './gestures';

export type Draft = { number: string; content: string; color: string };
export type CustomColor = { color: string; description: string };
export type Settings = { auto: boolean; colors: CustomColor[] };
export type FlowchartKind = 'process' | 'condition';
export type FlowchartNodeInfo = { id: string; type: 'SHAPE_WITH_TEXT'; name: string; parentId: string };
export type FoundationState = { status: 'checking' | 'missing' | 'ready' | 'error'; error?: string };
export const conditionColor = '#905EFF';
export const presets: CustomColor[] = [
  { color: '#3354FF', description: 'Default' },
  { color: '#DE3C10', description: '不可撤回' },
  { color: '#F8B52C', description: '警告' },
  { color: conditionColor, description: '条件' },
];
export const emptyDraft: Draft = { number: '', content: '', color: presets[0].color };
export type SelectionState = {
  revision: number;
  kind: 'empty' | 'one' | 'pair' | 'connector' | 'gesture' | 'invalid';
  ids: string[];
  connectorIds?: string[];
  condition?: boolean;
  label: string;
  draft?: Draft;
};
export type ToPlugin =
  | { type: 'ready' }
  | { type: 'toast'; message: string; error?: boolean }
  | { type: 'foundation-watch' | 'foundation-check' }
  | { type: 'insert-gesture'; gestureId: GestureId; requestId: number }
  | { type: 'insert-flowchart'; kind: FlowchartKind; requestId: number }
  | { type: 'settings'; settings: Settings; requestId: number }
  | { type: 'apply'; revision: number; draft: Draft; requestId: number; automatic: boolean };
export type FromPlugin =
  | { type: 'gesture-result'; requestId: number; nodes?: { id: string; name: string; parentId: string; width: number; height: number }[]; error?: string }
  | { type: 'init'; settings: Settings }
  | { type: 'condition-context'; revision: number; condition: boolean }
  | { type: 'foundation'; state: FoundationState; required?: boolean }
  | { type: 'flowchart-result'; requestId: number; node?: FlowchartNodeInfo; error?: string }
  | { type: 'selection'; selection: SelectionState }
  | { type: 'result'; requestId: number; revision: number; error?: string; draft?: Draft }
  | { type: 'settings-result'; requestId: number; settings: Settings; error?: string };

export function validDraft(value: unknown): value is Draft {
  if (!value || typeof value !== 'object') return false;
  const d = value as Draft;
  return typeof d.number === 'string' && typeof d.content === 'string' && /^#[\da-f]{6}$/i.test(d.color);
}
export function validSettings(value: unknown): value is Settings {
  if (!value || typeof value !== 'object') return false;
  const s = value as Settings;
  return typeof s.auto === 'boolean' && Array.isArray(s.colors) && s.colors.length <= 3 &&
    s.colors.every(c => c && typeof c.description === 'string' && /^#[\da-f]{6}$/i.test(c.color));
}
