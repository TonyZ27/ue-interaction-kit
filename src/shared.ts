import type { NoteDraft } from './notes';
import type { GestureId } from './gestures';

export type Draft = { number: string; content: string; color: string };
export type CustomColor = { color: string; description: string };
export type Settings = { auto: boolean; colors: CustomColor[] };
export type FlowchartKind = 'process' | 'condition';
export type FlowchartInstanceOption = 'annotation' | 'number';
export type FlowchartOption = FlowchartKind | FlowchartInstanceOption;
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
export type AnnotationAssociation = { status: 'waiting' | 'ready' | 'linked' | 'missing'; label: string };
export type AnnotationAction = 'link' | 'locate' | 'unlink';
export type SelectionState = {
  revision: number;
  kind: 'empty' | 'one' | 'pair' | 'connector' | 'gesture' | 'annotation' | 'invalid';
  ids: string[];
  connectorIds?: string[];
  condition?: boolean;
  label: string;
  draft?: Draft;
  association?: AnnotationAssociation;
  numberAssociation?: AnnotationAssociation;
  numberReadOnly?: boolean;
};
export const toolCards = ['connector', 'flowchart', 'gesture', 'notes'] as const;
export type ToolCard = typeof toolCards[number];
export const panelDropSource = 'ue-panel-drop';
export type PanelDropCard = 'flowchart' | 'gesture';
export type PanelDropMetadata =
  | { source: typeof panelDropSource; card: 'flowchart'; kind: FlowchartOption; requestId: number }
  | { source: typeof panelDropSource; card: 'gesture'; kind: 'gesture'; gestureId: GestureId; size?: number; requestId: number };
export type ToPlugin =
  | { type: 'annotation-link'; action: AnnotationAction; revision: number; requestId: number }
  | { type: 'flowchart-number-link'; action: AnnotationAction; revision: number; requestId: number }
  | { type: 'active-cards'; cards: ToolCard[] }
  | { type: 'insert-note'; requestId: number; revision: number; draft: NoteDraft }
  | { type: 'update-note'; requestId: number; revision: number; draft: NoteDraft }
  | { type: 'ready' }
  | { type: 'toast'; message: string; error?: boolean }
  | { type: 'foundation-watch' | 'foundation-check' }
  | { type: 'insert-annotation'; requestId: number; kind?: FlowchartInstanceOption }
  | { type: 'insert-gesture'; gestureId: GestureId; size?: number; requestId: number }
  | { type: 'insert-flowchart'; kind: FlowchartKind; requestId: number }
  | { type: 'settings'; settings: Settings; requestId: number }
  | { type: 'apply'; revision: number; draft: Draft; requestId: number; automatic: boolean };
export type FromPlugin =
  | { type: 'annotation-link-result'; requestId: number; revision: number; error?: string }
  | { type: 'flowchart-number-link-result'; requestId: number; revision: number; error?: string }
  | { type: 'flowchart-number-context'; revision: number; association?: AnnotationAssociation }
  | { type: 'annotation-link-context'; revision: number; association?: AnnotationAssociation; number?: string }
  | { type: 'note-selection'; revision: number; valid: boolean; reason: string; mode?: 'add' | 'update'; draft?: NoteDraft }
  | { type: 'note-result'; requestId: number; revision: number; error?: string }
  | { type: 'annotation-result'; requestId: number; nodes?: { id: string; name: string; parentId: string; width: number; height: number }[]; error?: string }
  | { type: 'gesture-result'; requestId: number; nodes?: { id: string; name: string; parentId: string; width: number; height: number }[]; error?: string }
  | { type: 'init'; settings: Settings }
  | { type: 'condition-context'; revision: number; condition: boolean }
  | { type: 'foundation'; state: FoundationState; required?: boolean }
  | { type: 'flowchart-result'; requestId: number; node?: FlowchartNodeInfo; error?: string }
  | { type: 'selection'; selection: SelectionState }
  | { type: 'result'; requestId: number; revision: number; error?: string; draft?: Draft }
  | { type: 'drop-start'; card: PanelDropCard; requestId: number }
  | { type: 'drop-result'; card: PanelDropCard; requestId: number; error?: string }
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
export function validPanelDrop(value: unknown): value is PanelDropMetadata {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  if (d.source !== panelDropSource || typeof d.requestId !== 'number' || !Number.isFinite(d.requestId)) return false;
  if (d.card === 'flowchart') {
    return d.kind === 'annotation' || d.kind === 'number' || d.kind === 'process' || d.kind === 'condition';
  }
  if (d.card === 'gesture') {
    return d.kind === 'gesture' && typeof d.gestureId === 'string' && (d.size === undefined || typeof d.size === 'number');
  }
  return false;
}
