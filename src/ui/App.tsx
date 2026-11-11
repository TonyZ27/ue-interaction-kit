import { useEffect, useRef, useState } from 'react';
import { emptyDraft, presets, type CustomColor, type Draft, type FromPlugin, type SelectionState, type Settings, type ToPlugin } from '../shared';
import circleEndpoint from './assets/circle-endpoint.svg';
import arrowEndpoint from './assets/arrow-endpoint.svg';
import chevron from './assets/endpoint-chevron.svg';

function post(message: ToPlugin) { parent.postMessage({ pluginMessage: message }, '*'); }

function EndpointPreview({ end = false }: { end?: boolean }) {
  return <button type="button" className="endpoint" disabled aria-label={end ? '终点：箭头，首版固定样式' : '起点：圆点，首版固定样式'}>
    <img src={end ? arrowEndpoint : circleEndpoint} alt="" /><img className="chevron" src={chevron} alt="" />
  </button>;
}

function ColorPalette({ colors, color, disabled, onSelect, onSave }: {
  colors: CustomColor[]; color: string; disabled: boolean;
  onSelect: (color: string) => void; onSave: (colors: CustomColor[]) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [value, setValue] = useState<CustomColor>({ color: '#3354FF', description: '' });
  function edit(index: number) {
    setValue(colors[index] ?? { color: '#3354FF', description: '' });
    setEditing(index);
  }
  return <>
    <div className="palette" role="group" aria-label="连接线颜色">
      {presets.map(item => <span className="swatch-wrap" key={item.description}>
        <button type="button" className="swatch" disabled={disabled} aria-label={item.description} aria-pressed={color.toUpperCase() === item.color} onClick={() => onSelect(item.color)} style={{ '--swatch': item.color } as React.CSSProperties} />
        <span className="tooltip" role="tooltip">{item.description}</span>
      </span>)}
      {Array.from({ length: 3 }, (_, index) => {
        const item = colors[index];
        return <span className="swatch-wrap custom" key={index}>
          <button type="button" className={`swatch ${item ? '' : 'empty'}`} disabled={disabled} aria-label={item ? `自定义颜色 ${index + 1}：${item.description || item.color}` : `添加自定义颜色 ${index + 1}`} aria-pressed={item ? color.toUpperCase() === item.color.toUpperCase() : undefined} onClick={() => item ? onSelect(item.color) : edit(index)} style={{ '--swatch': item?.color } as React.CSSProperties}>{item ? '' : '+'}</button>
          <span className="tooltip" role="tooltip">{item?.description || item?.color || '添加颜色和说明'}</span>
          {item ? <button className="edit-color" type="button" aria-label={`编辑自定义颜色 ${index + 1}`} disabled={disabled} onClick={() => edit(index)}>编辑</button> : null}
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
  const [settings, setSettings] = useState<Settings>({ auto: true, colors: [] });
  const [initialized, setInitialized] = useState(false);
  const [selection, setSelection] = useState(initialSelection);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const sequence = useRef(0);
  const pendingRequest = useRef<number | null>(null);
  const settingsRequest = useRef(0);
  const revision = useRef(0);
  const attemptedPair = useRef(-1);
  const currentSelection = useRef(initialSelection);

  useEffect(() => {
    const handle = (event: MessageEvent) => {
      // Figma can deliver a null/different event.source; validate the envelope.
      const message = event.data?.pluginMessage as FromPlugin | undefined;
      if (!message || typeof message !== 'object') return;
      if (message.type === 'init') { setSettings(message.settings); setInitialized(true); }
      if (message.type === 'selection' && typeof message.selection?.revision === 'number') {
        const next = message.selection;
        const preserve = currentSelection.current.kind === 'one' && next.kind === 'pair';
        revision.current = next.revision;
        currentSelection.current = next;
        setSelection(next);
        if (!preserve) setDraft(next.draft ?? emptyDraft);
        setError('');
        setComposing(false);
      }
      if (message.type === 'result') {
        if (message.requestId === pendingRequest.current) {
          setPending(false);
          pendingRequest.current = null;
          if (message.revision === revision.current) {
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
    };
    window.addEventListener('message', handle);
    post({ type: 'ready' });
    return () => window.removeEventListener('message', handle);
  }, []);

  function apply(automatic: boolean) {
    const requestId = ++sequence.current;
    pendingRequest.current = requestId;
    setPending(true); setError('');
    post({ type: 'apply', revision: selection.revision, draft, requestId, automatic });
  }

  useEffect(() => {
    if (!initialized || !settings.auto || pending || composing || error) return;
    if (selection.kind === 'pair' && attemptedPair.current !== selection.revision) {
      attemptedPair.current = selection.revision;
      apply(true);
    } else if (selection.kind === 'connector' && selection.draft &&
      (draft.number !== selection.draft.number || draft.content !== selection.draft.content || draft.color !== selection.draft.color)) {
      const timer = window.setTimeout(() => apply(true), 250);
      return () => window.clearTimeout(timer);
    }
  }, [initialized, settings.auto, selection, draft, pending, composing, error]);

  function saveSettings(next: Settings) {
    setSettings(next); setError('');
    settingsRequest.current = ++sequence.current;
    post({ type: 'settings', settings: next, requestId: settingsRequest.current });
  }

  const validTarget = selection.kind === 'pair' || selection.kind === 'connector';
  const inputDisabled = !initialized || (pending && selection.kind !== 'connector');
  const actionEnabled = initialized && !pending && !composing && validTarget && (!settings.auto || !!error);
  const actionText = pending ? '正在连接或更新…' : error && validTarget ? '重试' :
    !settings.auto && validTarget ? (selection.kind === 'connector' ? 'Update connector' : 'Connect') :
    selection.kind === 'connector' ? '修改将自动应用到当前连线' : selection.label;

  return <div className="app">
    <nav className="tabs" aria-label="功能场景"><span aria-current="page">Connectors</span></nav>
    <main><section className="connector-card" aria-labelledby="connector-title">
      <h1 id="connector-title">Connector</h1>
      <div className="controls">
        <EndpointPreview />
        <input aria-label="编号" placeholder="编号" value={draft.number} disabled={inputDisabled} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => setDraft({ ...draft, number: event.target.value })} />
        <input aria-label="内容" placeholder="内容" value={draft.content} disabled={inputDisabled} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => setDraft({ ...draft, content: event.target.value })} />
        <EndpointPreview end />
      </div>
      <ColorPalette colors={settings.colors} color={draft.color} disabled={inputDisabled} onSelect={color => setDraft({ ...draft, color })} onSave={colors => saveSettings({ ...settings, colors })} />
      <button type="button" className={`action ${actionEnabled ? 'enabled' : ''}`} aria-live="polite" disabled={!actionEnabled} onClick={() => apply(false)}>{actionText}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="divider" />
      <label className="auto-option"><span>Auto connect</span><input type="checkbox" role="switch" aria-label="Auto connect" checked={settings.auto} disabled={!initialized || pending} onChange={event => saveSettings({ ...settings, auto: event.target.checked })} /><span className="switch" /></label>
    </section>{!settings.auto && validTarget ? <p className="selection-hint" role="status">{selection.label}</p> : null}</main>
  </div>;
}
