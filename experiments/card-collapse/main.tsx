import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { Card } from '../../src/ui/Card';
import '../../src/ui/style.css';

function Experiment() {
  const [active, setActive] = useState<string | null>('Connector');
  return <main>{['Connector', 'Flowchart', 'Gesture', 'Handoff Notes'].map(title => <Card key={title} title={title} id={title} className={`${title === 'Handoff Notes' ? 'notes' : title.toLowerCase()}-card`} expanded={active === title} onExpandedChange={open => setActive(open ? title : null)}>
    <input aria-label={`${title} draft`} defaultValue="保留草稿" /><button>测试操作</button>
  </Card>)}</main>;
}
createRoot(document.getElementById('root')!).render(<Experiment />);
