import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Card } from '../../src/ui/Card';
import { GestureSize } from './GestureSize';
import '../../src/ui/style.css';
import { gestures } from '../../src/gestures';
import { gesturePreviews } from '../../src/ui/gesture-previews';

function Experiment() {
  const [size, setSize] = useState('160');
  return <main>
    <Card title="Connector" id="connector" className="connector-card"><div style={{ height: 150 }} /></Card>
    <Card title="Flowchart" id="flowchart" className="flowchart-card"><div style={{ height: 56 }} /></Card>
    <Card title="Gesture" id="gesture" className="gesture-card" defaultExpanded={false} anchorPrevious>
      <GestureSize value={size} onChange={setSize} disabled={false} />
      <div className="gesture-options">{gestures.map(item => <button className="flowchart-option gesture-option" key={item.id}><img src={gesturePreviews[item.id]} alt="" /><span>{item.name}</span></button>)}</div>
    </Card>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Experiment />);
