import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { Card } from '../../src/ui/Card';
import '../../src/ui/style.css';

function Experiment() {
  const [active, setActive] = useState<string[]>(['Connector', 'Flowchart']);
  return <main>{['Connector', 'Flowchart', 'Gesture', 'Handoff Notes'].map(title => <Card key={title} title={title} id={title} className={`${title === 'Handoff Notes' ? 'notes' : title.toLowerCase()}-card`} expanded={active.includes(title)} onExpandedChange={open => setActive(previous =>
      !open ? previous.filter(item => item !== title) : title === 'Handoff Notes' ? [title] :
        [...previous.filter(item => item !== 'Handoff Notes'), title])}>
    <input aria-label={`${title} draft`} defaultValue="保留草稿" /><button>测试操作</button>
  </Card>)}</main>;
}
createRoot(document.getElementById('root')!).render(<Experiment />);
