import { useEffect, useId, useRef, useState, type CompositionEvent } from 'react';
import { Card } from './Card';
import chevron from './assets/note-type-chevron.svg';
import { noteTypes, validHref, versionPattern, type NoteDraft, type NoteType } from '../notes';

function NoteTypeSelector({ value, disabled, onChange }: { value: NoteType; disabled: boolean; onChange: (value: NoteType) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = noteTypes.findIndex(item => item.id === value);
  const current = noteTypes[selected];
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  function choose(index: number) {
    onChange(noteTypes[index].id); setOpen(false); trigger.current?.focus();
  }
  return <div className="note-type" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" role="combobox" aria-label="Note Type" aria-haspopup="listbox" aria-expanded={open}
      aria-controls={listId} aria-activedescendant={open ? `${listId}-${active}` : undefined} disabled={disabled}
      className="note-type-trigger" style={{ backgroundColor: current.color }}
      onClick={() => { setActive(selected); setOpen(!open); }} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          setActive(event.key === 'Home' ? 0 : event.key === 'End' ? noteTypes.length - 1 : !open ? selected : (active + (event.key === 'ArrowDown' ? 1 : -1) + noteTypes.length) % noteTypes.length);
          setOpen(true);
        } else if (open && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); choose(active); }
      }}>
      <span>{current.label}</span><img src={chevron} alt="" />
    </button>
    {open && !disabled ? <div id={listId} role="listbox" aria-label="Note Type" className="note-type-menu">
      {noteTypes.map((item, index) => <button key={item.id} id={`${listId}-${index}`} type="button" role="option"
        aria-selected={item.id === value} tabIndex={-1} data-active={active === index} className="note-type-option"
        onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span className="note-type-swatch" style={{ backgroundColor: item.color }} /><span>{item.label}</span>
      </button>)}
    </div> : null}
  </div>;
}

export function HandoffNotesCard({ expanded, onExpandedChange, disabled, pending, target, error, onAdd }: {
  expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; disabled: boolean; pending: boolean; target: { valid: boolean; reason: string }; error: string; onAdd: (draft: NoteDraft) => void;
}) {
  const [type, setType] = useState<NoteType>('Update');
  const [version, setVersion] = useState('');
  const [content, setContent] = useState('');
  const [hrefEnabled, setHrefEnabled] = useState(false);
  const [href, setHref] = useState('');
  const [composing, setComposing] = useState(false);
  const invalidVersion = !versionPattern.test(version);
  const invalidHref = hrefEnabled && !validHref(href);
  const enabled = !disabled && !pending && target.valid && !composing && !invalidVersion && !invalidHref;
  const startComposition = () => setComposing(true);
  const endComposition = () => setComposing(false);
  function endVersionComposition(event: CompositionEvent<HTMLInputElement>) {
    setVersion(event.currentTarget.value.replace(/[^\d.]/g, ''));
    endComposition();
  }
  return <Card expanded={expanded} onExpandedChange={onExpandedChange} title="Handoff Notes" id="handoff-notes" className="notes-card" defaultExpanded={false} pending={pending}>
    <div className="notes-controls">
      <NoteTypeSelector value={type} disabled={disabled || pending || expanded === false} onChange={setType} />
      <input aria-label="版本号" placeholder="版本号" inputMode="decimal" value={version} disabled={disabled || pending}
        aria-invalid={!composing && version !== '' && invalidVersion ? true : undefined}
        onCompositionStart={startComposition} onCompositionEnd={endVersionComposition}
        onChange={event => setVersion(composing || event.nativeEvent instanceof InputEvent && event.nativeEvent.isComposing ? event.target.value : event.target.value.replace(/[^\d.]/g, ''))} />
      <input aria-label="说明内容" placeholder="说明内容（Optional）" value={content} disabled={disabled || pending}
        onCompositionStart={startComposition} onCompositionEnd={endComposition} onChange={event => setContent(event.target.value)} />
    </div>
    <div className="notes-href">
      <label className="auto-option"><span>Href</span><input type="checkbox" role="switch" aria-label="Href" checked={hrefEnabled} disabled={disabled || pending} onChange={event => setHrefEnabled(event.target.checked)} /><span className="switch" /></label>
      {hrefEnabled ? <input className="notes-link" aria-label="Href 链接" placeholder="Copy Link here" value={href} disabled={disabled || pending}
        aria-invalid={!composing && href !== '' && invalidHref ? true : undefined}
        onCompositionStart={startComposition} onCompositionEnd={endComposition} onChange={event => setHref(event.target.value)} /> : null}
    </div>
    <button type="button" className={`action ${target.valid ? 'enabled' : ''}`} disabled={!enabled} aria-busy={pending}
      onClick={() => onAdd({ type, version, content, href: hrefEnabled ? href.trim() : '' })}>
      {pending ? 'Adding Note…' : target.valid ? 'Add Note' : 'Select frames to add notes'}
    </button>
    {!composing && version && invalidVersion ? <p className="error" role="alert">版本号需为数字段，例如 1.2 或 1.2.3。</p> : null}
    {!composing && hrefEnabled && href && invalidHref ? <p className="error" role="alert">请填写有效的 http(s) 链接。</p> : null}
    {!target.valid && target.reason !== 'Select frames to add notes' ? <p className="error" role="status">{target.reason}</p> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
  </Card>;
}
