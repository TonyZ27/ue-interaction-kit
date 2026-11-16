import { gestures, type GestureId } from '../gestures';
import { gesturePreviews } from './gesture-previews';

export function GestureCard({ disabled, pending, onInsert }: {
  disabled: boolean; pending: boolean; onInsert: (id: GestureId) => void;
}) {
  return <section className="gesture-card" aria-labelledby="gesture-title" aria-busy={pending}>
    <h1 id="gesture-title">Gesture</h1>
    <div className="gesture-options">
      {gestures.map(item => <button type="button" className="flowchart-option gesture-option" key={item.id}
        aria-label={`插入或替换${item.name}`} title={item.name} disabled={disabled} onClick={() => onInsert(item.id)}>
        <img src={gesturePreviews[item.id]} alt="" width={40} height={40} />
        <span>{item.name}</span>
      </button>)}
    </div>
  </section>;
}
