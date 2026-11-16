import type { FlowchartKind } from '../shared';
import conditionIcon from './assets/flowchart-condition.svg';

export function FlowchartCard({ disabled, pending, error, onInsert }: {
  disabled: boolean; pending: boolean; error: string;
  onInsert: (kind: FlowchartKind) => void;
}) {
  return <section className="flowchart-card" aria-labelledby="flowchart-title" aria-busy={pending}>
    <h1 id="flowchart-title">Flowchart</h1>
    <div className="flowchart-options">
      <button type="button" className="flowchart-option" aria-label="插入流程" title="流程" disabled={disabled} onClick={() => onInsert('process')}><span className="process-preview" /></button>
      <button type="button" className="flowchart-option condition-option" aria-label="插入条件" title="条件" disabled={disabled} onClick={() => onInsert('condition')}><img src={conditionIcon} alt="" /></button>
    </div>
    {error ? <p className="error" role="alert">{error}</p> : null}
  </section>;
}
