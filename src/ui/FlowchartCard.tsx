import { Card } from './Card';
import { usePanelDrag } from './drag';
import type { AnnotationAction, AnnotationAssociation, FlowchartOption } from '../shared';
import annotationIcon from './assets/flowchart-annotation.svg';
import conditionIcon from './assets/flowchart-condition.svg';

export function FlowchartCard({ expanded, onExpandedChange, disabled, pending, error, association, onAssociate, onInsert, onDragStart, onDrop }: {
  expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; disabled: boolean; pending: boolean; error: string;
  association?: AnnotationAssociation;
  onAssociate?: (action: AnnotationAction) => void;
  onInsert: (kind: FlowchartOption) => void;
  onDragStart?: () => boolean;
  onDrop?: (kind: FlowchartOption, label: string, clientX: number, clientY: number) => void;
}) {
  const drag = usePanelDrag(onDragStart);
  const linked = association?.status === 'linked' || association?.status === 'missing';
  return <Card expanded={expanded} onExpandedChange={onExpandedChange} className="flowchart-card" title="Flowchart" id="flowchart" pending={pending}>
    <div className="flowchart-options">
      {([
        { kind: 'annotation', label: '标注', icon: annotationIcon },
        { kind: 'number', label: '数字编号', icon: undefined },
        { kind: 'process', label: '流程', icon: undefined },
        { kind: 'condition', label: '条件', icon: conditionIcon },
      ] as const).map(({ kind, label, icon }) => <span className="flowchart-option-wrap" key={kind}>
        <button type="button" className={`flowchart-option ${kind === 'process' ? '' : kind + '-option'}`} aria-label={'插入' + label} disabled={disabled}
          draggable={!disabled}
          onDragStart={event => drag.start(event, label, disabled)}
          onDragEnd={event => drag.end(event, disabled, onDrop ? (x, y) => onDrop(kind, label, x, y) : undefined)}
          onClick={() => onInsert(kind)}>
          {icon ? <img src={icon} alt="" draggable={false} />
            : kind === 'number' ? <span className="flowchart-number-preview" aria-hidden="true">00</span>
              : <span className="process-preview" />}
        </button>
        <span className="tooltip" role="tooltip">{label}</span>
      </span>)}
    </div>
    {association ? <div className="annotation-link-row" aria-busy={pending}>
      <span data-associated={linked} aria-live="polite">{association.label}</span>
      {linked ? <>
        <button type="button" disabled={disabled || association.status === 'missing'} onClick={() => onAssociate?.('locate')}>定位标注</button>
        <button type="button" className="unlink" disabled={disabled} onClick={() => onAssociate?.('unlink')}>解除关联</button>
      </> : <button type="button" disabled={disabled || association.status !== 'ready'} onClick={() => onAssociate?.('link')}>Sync</button>}
    </div> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
  </Card>;
}
