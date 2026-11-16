import { Card } from './Card';
import type { FlowchartOption } from '../shared';
import annotationIcon from './assets/flowchart-annotation.svg';
import conditionIcon from './assets/flowchart-condition.svg';

export function FlowchartCard({ expanded, onExpandedChange, disabled, pending, error, onInsert }: {
  expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; disabled: boolean; pending: boolean; error: string;
  onInsert: (kind: FlowchartOption) => void;
}) {
  return <Card expanded={expanded} onExpandedChange={onExpandedChange} className="flowchart-card" title="Flowchart" id="flowchart" pending={pending}>
    <div className="flowchart-options">
      <button type="button" className="flowchart-option annotation-option" aria-label="插入标注" title="标注" disabled={disabled} onClick={() => onInsert('annotation')}><img src={annotationIcon} alt="" /></button>
      <button type="button" className="flowchart-option" aria-label="插入流程" title="流程" disabled={disabled} onClick={() => onInsert('process')}><span className="process-preview" /></button>
      <button type="button" className="flowchart-option condition-option" aria-label="插入条件" title="条件" disabled={disabled} onClick={() => onInsert('condition')}><img src={conditionIcon} alt="" /></button>
    </div>
    {error ? <p className="error" role="alert">{error}</p> : null}
  </Card>;
}
