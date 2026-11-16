import { useState } from 'react';
import sizeIcon from './assets/gesture-size.svg';
import { Card } from './Card';
import { gestures, type GestureId } from '../gestures';
import { gesturePreviews } from './gesture-previews';

export function GestureCard({ expanded, onExpandedChange, disabled, pending, onInsert }: {
  expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; disabled: boolean; pending: boolean; onInsert: (id: GestureId, size?: number) => void;
}) {
  const [size, setSize] = useState(String(gestures[0].width));
  const [composing, setComposing] = useState(false);
  const numericSize = Number(size);
  const minimumSize = gestures[0].width * .01;
  const invalidSize = !size.trim() || !Number.isFinite(numericSize) || numericSize < minimumSize;
  return <Card expanded={expanded} onExpandedChange={onExpandedChange} className="gesture-card" title="Gesture" id="gesture" defaultExpanded={false} pending={pending} anchorPrevious>
    <label className="gesture-size"><img src={sizeIcon} alt="" />
      <input aria-label="Gesture 尺寸" aria-invalid={!composing && invalidSize ? true : undefined} aria-describedby={!composing && invalidSize ? 'gesture-size-error' : undefined}
        inputMode="decimal" value={size} disabled={disabled}
        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => setSize(event.target.value)} />
    </label>
    {!composing && invalidSize ? <p id="gesture-size-error" className="error" role="alert">请输入有效尺寸（至少 {minimumSize}px）</p> : null}
    <div className="gesture-options">
      {gestures.map(item => <button type="button" className="flowchart-option gesture-option" key={item.id}
        aria-label={`插入或替换${item.name}`} title={item.name} disabled={disabled || composing || invalidSize} onClick={() => onInsert(item.id, numericSize === gestures[0].width ? undefined : numericSize)}>
        <img src={gesturePreviews[item.id]} alt="" width={40} height={40} />
        <span>{item.name}</span>
      </button>)}
    </div>
  </Card>;
}
