import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HandoffNotesCard } from './HandoffNotesCard';
import type { NoteDraft } from './notes';

const post = (message: object) => parent.postMessage({ pluginMessage: message }, '*');
function Experiment() {
  const [target, setTarget] = useState({ valid: false, reason: 'Select frames to add notes', revision: 0 });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState('');
  const sequence = useRef(0), activeRequest = useRef<number | null>(null);
  const currentRevision = useRef(0);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const message = event.data?.pluginMessage;
      if (message?.type === 'note-selection') { currentRevision.current = message.target.revision; setTarget(message.target); setError(''); }
      if (message?.type === 'note-result' && message.requestId === activeRequest.current) {
        activeRequest.current = null; setPending(false);
        if (message.revision === currentRevision.current) setError(message.error ?? '');
        setReport(JSON.stringify(message, null, 2));
      }
      if (message?.type === 'probe-result' && message.requestId === activeRequest.current) {
        activeRequest.current = null; setPending(false); setReport(JSON.stringify(message.result, null, 2));
      }
    };
    window.addEventListener('message', receive); post({ type: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);
  function request(type: string, draft?: NoteDraft) {
    const requestId = ++sequence.current; activeRequest.current = requestId; setPending(true); setError('');
    post({ type, requestId, revision: target.revision, ...(draft ? { draft } : {}) });
  }
  return <div className="app">
    <nav className="tabs" aria-label="功能场景"><span aria-current="page">Flow</span></nav>
    <main><HandoffNotesCard disabled={false} pending={pending} target={target} error={error} onAdd={draft => request('add-note', draft)} /></main>
    <aside className="probe-tools">
      <p>独立开发插件实验 · 仅在 Kit / Test 页运行。套件只创建本次测试区，不修改原设计。</p>
      <div className="probe-actions">
        <button disabled={pending} onClick={() => request('run')}>Run native suite</button>
        <button disabled={pending} onClick={() => request('inspect')}>Inspect after reopen</button>
        <button disabled={pending} onClick={() => request('cleanup')}>Clean probe nodes</button>
      </div>
      <textarea aria-label="实验结果 JSON" readOnly value={report} />
    </aside>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Experiment />);
