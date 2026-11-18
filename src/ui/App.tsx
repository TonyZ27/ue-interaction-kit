import { HandoffNotesCard } from './HandoffNotesCard';
import type { NoteDraft } from '../notes';
import type { ToolCard } from '../shared';
import { Card } from './Card';
import { useEffect, useRef, useState } from 'react';
import { conditionColor, emptyDraft, presets, type AnnotationAction, type CustomColor, type Draft, type FlowchartOption, type FoundationState, type FromPlugin, type SelectionState, type Settings } from '../shared';
import { postToPlugin as post } from './ipc';
import { toast } from './toast';
import { GestureCard } from './GestureCard';
import type { GestureId } from '../gestures';
import { FlowchartCard } from './FlowchartCard';
import { FoundationSetup } from './FoundationSetup';
import circleEndpoint from './assets/circle-endpoint.svg';
import arrowEndpoint from './assets/arrow-endpoint.svg';
import chevron from './assets/endpoint-chevron.svg';

function EndpointPreview({ end = false }: { end?: boolean }) {
  return <button type="button" className="endpoint" disabled aria-label={end ? '终点：箭头，首版固定样式' : '起点：圆点，首版固定样式'}>
    <img src={end ? arrowEndpoint : circleEndpoint} alt="" /><img className="chevron" src={chevron} alt="" />
  </button>;
}

function ColorPalette({ colors, color, disabled, conditionOnly = false, onSelect, onSave }: {
  colors: CustomColor[]; color: string; disabled: boolean; conditionOnly?: boolean;
  onSelect: (color: string) => void; onSave: (colors: CustomColor[]) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [value, setValue] = useState<CustomColor>({ color: '#3354FF', description: '' });
  useEffect(() => {
    if (disabled || conditionOnly) setEditing(null);
  }, [disabled, conditionOnly]);
  function edit(index: number) {
    setValue(colors[index] ?? { color: '#3354FF', description: '' });
    setEditing(index);
  }
  return <>
    <div className="palette" role="group" aria-label="连接线颜色">
      {presets.map(item => <span className="swatch-wrap" key={item.description}>
        <button type="button" className="swatch" disabled={disabled || (conditionOnly && item.color !== conditionColor)} aria-label={item.description} aria-pressed={color.toUpperCase() === item.color} onClick={() => onSelect(item.color)} style={{ '--swatch': item.color } as React.CSSProperties} />
        <span className="tooltip" role="tooltip">{item.description}</span>
      </span>)}
      {Array.from({ length: 3 }, (_, index) => {
        const item = colors[index];
        return <span className="swatch-wrap custom" key={index}>
          <button type="button" className={`swatch ${item ? '' : 'empty'}`} disabled={disabled || conditionOnly} aria-label={item ? `自定义颜色 ${index + 1}：${item.description || item.color}` : `添加自定义颜色 ${index + 1}`} aria-pressed={item ? color.toUpperCase() === item.color.toUpperCase() : undefined} onClick={() => item ? onSelect(item.color) : edit(index)} style={{ '--swatch': item?.color } as React.CSSProperties}>{item ? '' : '+'}</button>
          <span className="tooltip" role="tooltip">{item?.description || item?.color || '添加颜色和说明'}</span>
          {item ? <button className="edit-color" type="button" aria-label={`编辑自定义颜色 ${index + 1}`} disabled={disabled || conditionOnly} onClick={() => edit(index)}>编辑</button> : null}
        </span>;
      })}
    </div>
    {editing !== null ? <form className="color-editor" aria-label="编辑自定义颜色" onSubmit={event => {
      event.preventDefault();
      if (!/^#[\da-f]{6}$/i.test(value.color)) return;
      const updated = [...colors];
      // Empty slots all append; no holes are persisted.
      updated[Math.min(editing, colors.length)] = { ...value, color: value.color.toUpperCase() };
      onSave(updated); setEditing(null);
    }}>
      <label>颜色<input type="color" aria-label="自定义色值" value={/^#[\da-f]{6}$/i.test(value.color) ? value.color : '#3354FF'} onChange={event => setValue({ ...value, color: event.target.value })} /></label>
      <input aria-label="颜色 HEX" value={value.color} pattern="#[0-9a-fA-F]{6}" onChange={event => setValue({ ...value, color: event.target.value })} required />
      <input aria-label="颜色说明" placeholder="说明（选填）" value={value.description} onChange={event => setValue({ ...value, description: event.target.value })} />
      <div className="editor-actions">
        {colors[editing] ? <button type="button" className="remove" onClick={() => { onSave(colors.filter((_, index) => index !== editing)); setEditing(null); }}>移除</button> : null}
        <button type="button" onClick={() => setEditing(null)}>取消</button><button type="submit" className="save">保存</button>
      </div>
    </form> : null}
  </>;
}

const initialSelection: SelectionState = { revision: 0, kind: 'empty', ids: [], label: '正在读取画布选择…' };

export function App() {
  const [activeCard, setActiveCard] = useState<ToolCard | null>('connector');
  const active = useRef<ToolCard | null>('connector');
  const cardEpoch = useRef(0);
  const requestEpoch = useRef({ connector: 0, flowchart: 0, notes: 0 });
  const [noteTarget, setNoteTarget] = useState<{ valid: boolean; reason: string; mode: 'add' | 'update'; draft?: NoteDraft; revision: number }>({ valid: false, reason: 'Select layers to add notes', mode: 'add', revision: 0 });
  const [notePending, setNotePending] = useState(false);
  const noteRequest = useRef<number | null>(null);
  const [settings, setSettings] = useState<Settings>({ auto: true, colors: [] });
  const [initialized, setInitialized] = useState(false);
  const [foundation, setFoundation] = useState<FoundationState>({ status: 'checking' });
  const [setup, setSetup] = useState(false);
  const [selection, setSelection] = useState(initialSelection);
  const [numberFocusRevision, setNumberFocusRevision] = useState<number>();
  const numberInput = useRef<HTMLInputElement>(null);
  const associationRow = useRef<HTMLDivElement>(null);
  const pointerDown = useRef(false);
  const pendingNumberBlur = useRef(false);
  const associationRequest = useRef<{ id: number; epoch: number } | null>(null);
  const [associationPending, setAssociationPending] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [pending, setPending] = useState(false);
  const [gesturePending, setGesturePending] = useState(false);
  const gestureRequest = useRef<number | null>(null);
  const [flowPending, setFlowPending] = useState(false);
  const [flowError, setFlowError] = useState('');
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const sequence = useRef(0);
  const pendingRequest = useRef<number | null>(null);
  const flowRequest = useRef<number | null>(null);
  const settingsRequest = useRef(0);
  const revision = useRef(0);
  const attemptedPair = useRef(-1);
  const currentSelection = useRef(initialSelection);
  const connectorRevision = useRef(0);

  useEffect(() => {
    const handle = (event: MessageEvent) => {
      // Figma can deliver a null/different event.source; validate the envelope.
      const message = event.data?.pluginMessage as FromPlugin | undefined;
      if (!message || typeof message !== 'object') return;
      if (message.type === 'note-selection' && message.revision >= revision.current) {
        setNoteTarget({ valid: message.valid, reason: message.reason, mode: message.mode ?? 'add', draft: message.draft, revision: message.revision });
      }
      if (message.type === 'note-result' && message.requestId === noteRequest.current) {
        noteRequest.current = null; setNotePending(false);
        if (requestEpoch.current.notes === cardEpoch.current && active.current === 'notes' && message.revision === revision.current && message.error) toast(message.error, true);
      }
      if (message.type === 'foundation') {
        setFoundation(message.state);
        if (message.required) {
          setSetup(true); setDraft(emptyDraft);
          attemptedPair.current = currentSelection.current.revision;
        }
      }
      if (message.type === 'init') { setSettings(message.settings); setInitialized(true); }
      if (message.type === 'selection' && typeof message.selection?.revision === 'number') {
        const next = message.selection;
        const preserve = currentSelection.current.kind === 'one' && next.kind === 'pair';
        revision.current = next.revision;
        currentSelection.current = next;
        setSelection(next);
        if (active.current === 'connector') { connectorRevision.current = next.revision; setDraft(value => {
          const nextDraft = preserve ? value : next.draft ?? emptyDraft;
          if (next.kind !== 'one' && next.kind !== 'pair') return nextDraft;
          return { ...nextDraft, color: next.condition ? conditionColor : nextDraft.color === conditionColor ? emptyDraft.color : nextDraft.color };
        });
        }
        setError('');
        setComposing(false);
      }
      if (message.type === 'condition-context' && message.revision === currentSelection.current.revision) {
        currentSelection.current = { ...currentSelection.current, condition: message.condition };
        setSelection(value => ({ ...value, condition: message.condition }));
      }
      if (message.type === 'annotation-link-context' && message.revision === revision.current) {
        const next = currentSelection.current;
        const number = message.number;
        const updated = { ...next, association: message.association, draft: next.draft && number !== undefined ? { ...next.draft, number } : next.draft };
        currentSelection.current = updated;
        setSelection(updated);
        if (number !== undefined && active.current === 'connector') setDraft(value => ({ ...value, number }));
      }
      if (message.type === 'annotation-link-result' && message.requestId === associationRequest.current?.id) {
        if (associationRequest.current.epoch === cardEpoch.current && active.current === 'connector' && message.revision === revision.current && message.error) toast(message.error, true);
        associationRequest.current = null;
        setAssociationPending(false);
      }
      if (message.type === 'result') {
        if (message.requestId === pendingRequest.current) {
          setPending(false);
          pendingRequest.current = null;
          if (requestEpoch.current.connector === cardEpoch.current && active.current === 'connector' && message.revision === revision.current) {
            if (message.error) setError(message.error);
            if (message.draft) {
              // Advance the saved baseline so auto-edit doesn't resubmit forever.
              const updated = { ...currentSelection.current, draft: message.draft };
              currentSelection.current = updated;
              setSelection(updated);
            }
          }
        }
      }
      if (message.type === 'settings-result' && message.requestId === settingsRequest.current) {
        setSettings(message.settings);
        if (message.error) setError(message.error);
      }
      if (message.type === 'gesture-result' && message.requestId === gestureRequest.current) {
        gestureRequest.current = null;
        setGesturePending(false);
        attemptedPair.current = currentSelection.current.revision;
      }
      if ((message.type === 'flowchart-result' || message.type === 'annotation-result') && message.requestId === flowRequest.current) {
        flowRequest.current = null;
        setFlowPending(false);
        if (requestEpoch.current.flowchart === cardEpoch.current && active.current === 'flowchart') setFlowError(message.type === 'flowchart-result' ? message.error ?? '' : '');
        attemptedPair.current = currentSelection.current.revision;
      }
    };
    window.addEventListener('message', handle);
    post({ type: 'ready' });
    return () => window.removeEventListener('message', handle);
  }, []);

  function inNumberRegion(node: EventTarget | null) {
    return node instanceof Node && (node === numberInput.current || associationRow.current?.contains(node));
  }

  function leaveNumberRegion(event: React.FocusEvent) {
    if (inNumberRegion(event.relatedTarget)) return;
    if (pointerDown.current) pendingNumberBlur.current = true;
    else setNumberFocusRevision(undefined);
  }

  useEffect(() => {
    let timer: number | undefined;
    const start = () => { pointerDown.current = true; };
    const end = () => {
      pointerDown.current = false;
      if (!pendingNumberBlur.current) return;
      pendingNumberBlur.current = false;
      // Wait for the click before removing a row above the target.
      timer = window.setTimeout(() => {
        if (!inNumberRegion(document.activeElement)) setNumberFocusRevision(undefined);
      }, 0);
    };
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('pointerup', end, true);
    document.addEventListener('pointercancel', end, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('pointerup', end, true);
      document.removeEventListener('pointercancel', end, true);
    };
  }, []);

  function changeCard(card: ToolCard, open: boolean) {
    cardEpoch.current++;
    active.current = open ? card : null;
    setActiveCard(active.current);
    setNumberFocusRevision(undefined);
    setError(''); setFlowError(''); setComposing(false);
    if (open && card === 'connector') {
      if (connectorRevision.current !== currentSelection.current.revision) {
        const sel = currentSelection.current;
        const nextDraft = sel.draft ?? emptyDraft;
        setDraft((sel.kind === 'one' || sel.kind === 'pair') && sel.condition ? { ...nextDraft, color: conditionColor } : nextDraft);
      }
      connectorRevision.current = currentSelection.current.revision;
      attemptedPair.current = currentSelection.current.revision;
    }
    post({ type: 'active-card', card: active.current });
  }

  function submitNote(draft: NoteDraft, mode: 'add' | 'update') {
    if (active.current !== 'notes' || !allowFeature()) return;
    const requestId = ++sequence.current; noteRequest.current = requestId; requestEpoch.current.notes = cardEpoch.current;
    setNotePending(true);
    post({ type: mode === 'update' ? 'update-note' : 'insert-note', requestId, revision: revision.current, draft });
  }

  function apply(automatic: boolean) {
    if (active.current !== 'connector') return;
    if (!allowFeature()) return;
    const requestId = ++sequence.current;
    pendingRequest.current = requestId; requestEpoch.current.connector = cardEpoch.current;
    setPending(true); setError('');
    if (!automatic || selection.kind === 'pair') {
      toast(selection.kind === 'connector' ? '正在更新连线…' : '正在连接…');
    }
    post({ type: 'apply', revision: selection.revision, draft, requestId, automatic });
  }

  function associate(action: AnnotationAction) {
    if (active.current !== 'connector' || associationRequest.current || !allowFeature()) return;
    const id = ++sequence.current;
    associationRequest.current = { id, epoch: cardEpoch.current };
    setAssociationPending(true);
    post({ type: 'annotation-link', action, revision: selection.revision, requestId: id });
  }

  useEffect(() => {
    if (activeCard !== 'connector' || setup || foundation.status === 'checking' || !initialized || !settings.auto || pending || associationPending || flowPending || gesturePending || notePending || composing || error) return;
    if (selection.kind === 'pair' && attemptedPair.current !== selection.revision) {
      attemptedPair.current = selection.revision;
      apply(true);
    } else if (selection.kind === 'connector' && selection.draft &&
      ((!selection.numberReadOnly && !selection.association && draft.number !== selection.draft.number) || draft.content !== selection.draft.content || draft.color !== selection.draft.color)) {
      const timer = window.setTimeout(() => apply(true), 250);
      return () => window.clearTimeout(timer);
    }
  }, [activeCard, initialized, settings.auto, selection, draft, pending, associationPending, flowPending, gesturePending, notePending, composing, error, setup, foundation.status]);

  useEffect(() => {
    if (!setup || foundation.status !== 'ready') return;
    setDraft(currentSelection.current.draft ?? emptyDraft);
    attemptedPair.current = currentSelection.current.revision;
    setError(''); setFlowError(''); setSetup(false);
  }, [setup, foundation.status]);

  function allowFeature() {
    if (foundation.status === 'ready') return true;
    setSetup(true);
    attemptedPair.current = selection.revision;
    post({ type: 'foundation-watch' });
    return false;
  }

  function insertShape(kind: FlowchartOption) {
    if (active.current !== 'flowchart') return;
    if (!allowFeature()) return;
    const requestId = ++sequence.current;
    flowRequest.current = requestId; requestEpoch.current.flowchart = cardEpoch.current;
    setFlowPending(true); setFlowError('');
    toast('正在插入…');
    attemptedPair.current = selection.revision;
    if (kind === 'annotation') post({ type: 'insert-annotation', requestId });
    else post({ type: 'insert-flowchart', kind, requestId });
  }

  function insertGesture(gestureId: GestureId, size?: number) {
    if (active.current !== 'gesture') return;
    if (!allowFeature()) return;
    const requestId = ++sequence.current;
    gestureRequest.current = requestId;
    attemptedPair.current = selection.revision;
    setGesturePending(true);
    toast('正在插入或替换手势…');
    post({ type: 'insert-gesture', gestureId, ...(size !== undefined ? { size } : {}), requestId });
  }

  function saveSettings(next: Settings) {
    if (active.current !== 'connector') return;
    if (!allowFeature()) return;
    setSettings(next); setError('');
    settingsRequest.current = ++sequence.current;
    post({ type: 'settings', settings: next, requestId: settingsRequest.current });
  }

  const validTarget = selection.kind === 'pair' || selection.kind === 'connector';
  const inputDisabled = !initialized || associationPending || flowPending || gesturePending || notePending || (pending && selection.kind !== 'connector');
  const actionEnabled = initialized && (foundation.status !== 'ready' || (!pending && !associationPending && !flowPending && !gesturePending && !composing && validTarget && (!settings.auto || !!error)));
  const association = selection.association;
  const associated = association?.status === 'linked' || association?.status === 'missing';
  const singleLine = selection.kind === 'connector' && selection.ids.length === 1 && selection.connectorIds?.[0] === selection.ids[0];
  const showAssociation = !!association || (singleLine && numberFocusRevision === selection.revision);
  const associationBusy = inputDisabled || pending || composing;
  const actionText = foundation.status !== 'ready' ? '设置 Foundation' : error && validTarget ? '重试' :
    !settings.auto && validTarget ? (selection.kind === 'connector' ? 'Update connector' : 'Connect') :
    selection.kind === 'connector' ? '修改将自动应用到当前连线' : selection.label;

  if (setup) return <FoundationSetup state={foundation}
    onWatch={() => post({ type: 'foundation-watch' })} />;

  return <div className="app">
    <main onClickCapture={event => {
      if (!(event.target as HTMLElement).closest('.card-header') && !allowFeature()) { event.preventDefault(); event.stopPropagation(); }
    }} onKeyDownCapture={event => {
      if (!(event.target as HTMLElement).closest('.card-header') && (event.key === 'Enter' || event.key === ' ' || event.target instanceof HTMLInputElement) && !allowFeature()) { event.preventDefault(); event.stopPropagation(); }
    }}><Card expanded={activeCard === 'connector'} onExpandedChange={open => changeCard('connector', open)} className="connector-card" title="Connector" id="connector">
      <div className="controls">
        <EndpointPreview />
        <input ref={numberInput} aria-label="编号" placeholder="编号" value={draft.number} disabled={inputDisabled || selection.kind === 'annotation'}
          readOnly={associated || selection.numberReadOnly} aria-describedby={showAssociation ? 'annotation-link-status' : undefined}
          onFocus={() => { if (singleLine && !associated) setNumberFocusRevision(selection.revision); }} onBlur={leaveNumberRegion}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => setDraft({ ...draft, number: event.target.value })} />
        <div className={`content-field ${selection.condition ? 'with-condition' : ''}`}>
          {selection.condition ? <span className="condition-tag" style={{ background: conditionColor }}>条件</span> : null}
          <input aria-label="内容" placeholder="内容" value={draft.content} disabled={inputDisabled} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => setDraft({ ...draft, content: event.target.value })} />
        </div>
        <EndpointPreview end />
      </div>
      {showAssociation ? <div className="annotation-link-row" ref={associationRow} onBlur={leaveNumberRegion} aria-busy={associationPending}>
        <span id="annotation-link-status" data-associated={associated} aria-live="polite">{association?.label ?? '同时选中连接线和标注组件后可相互关联'}</span>
        {associated ? <>
          <button type="button" disabled={associationBusy || association.status === 'missing'} onClick={() => associate('locate')}>定位标注</button>
          <button type="button" className="unlink" disabled={associationBusy} onClick={() => associate('unlink')}>解除关联</button>
        </> : <button type="button" aria-disabled={associationBusy || association?.status !== 'ready'}
          onClick={() => { if (!associationBusy && association?.status === 'ready') associate('link'); }}>关联编号</button>}
      </div> : null}
      <ColorPalette colors={settings.colors} color={draft.color} disabled={inputDisabled} conditionOnly={Boolean(selection.condition)} onSelect={color => setDraft({ ...draft, color })} onSave={colors => saveSettings({ ...settings, colors })} />
      <button type="button" className={`action ${actionEnabled ? 'enabled' : ''}`} aria-live="polite" aria-busy={pending} disabled={!actionEnabled} onClick={() => apply(false)}>{actionText}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="divider" />
      <label className="auto-option"><span>Auto connect</span><input type="checkbox" role="switch" aria-label="Auto connect" checked={settings.auto} disabled={!initialized || pending || flowPending || gesturePending || notePending} onChange={event => saveSettings({ ...settings, auto: event.target.checked })} /><span className="switch" /></label>
    </Card>
    <FlowchartCard expanded={activeCard === 'flowchart'} onExpandedChange={open => changeCard('flowchart', open)} disabled={!initialized || pending || flowPending || gesturePending || notePending} pending={flowPending} error={flowError} onInsert={insertShape} />
    <GestureCard expanded={activeCard === 'gesture'} onExpandedChange={open => changeCard('gesture', open)} disabled={!initialized || pending || flowPending || gesturePending || notePending} pending={gesturePending} onInsert={insertGesture} />
    <HandoffNotesCard expanded={activeCard === 'notes'} onExpandedChange={open => changeCard('notes', open)} disabled={!initialized || pending || flowPending || gesturePending} pending={notePending} target={noteTarget} onSubmit={submitNote} /></main>
  </div>;
}
