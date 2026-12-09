import { toast } from './toast';
import type { FoundationState } from '../shared';
import payload from '../../experiments/foundation/payload.html?raw';

export function FoundationSetup({ state, onWatch }: {
  state: FoundationState; onWatch: () => void;
}) {
  function copy() {
    let written = false;
    const onCopy = (event: ClipboardEvent) => {
      if (!event.clipboardData) return;
      event.clipboardData.setData('text/html', payload);
      event.clipboardData.setData('text/plain', 'UE Interaction Kit · Foundation & Tutorial');
      event.preventDefault(); written = true;
    };
    document.addEventListener('copy', onCopy);
    const input = document.createElement('textarea');
    input.value = 'UE Interaction Kit · Foundation & Tutorial';
    input.className = 'clipboard-input';
    document.body.appendChild(input); input.focus(); input.select();
    try {
      if (!document.execCommand('copy') || !written) throw new Error('复制失败，请重试。');
      toast('已复制 Foundation，请点击画板并按 Cmd/Ctrl+V 粘贴。'); onWatch();
    } catch { toast('复制失败，请重试 Copy Foundation。', true); }
    finally { document.removeEventListener('copy', onCopy); input.remove(); }
  }
  return <main className="foundation-setup" aria-label="Foundation 初始化">
    <div className="foundation-art" aria-hidden="true">
      <div className="foundation-paper"><i /><i /><i /><i /><i /></div>
    </div>
    <h1>文件需要设置一次Foundation即可使用</h1>
    <div className="foundation-footer">
      <button className="foundation-primary" onClick={copy}>Copy Foundation</button>
      <p>点击Copy foundation 按钮 -&gt; 点击画板-&gt; Cmd/Ctrl+V</p>
      {state.status === 'error' ? <p className="error" role="alert">{state.error}</p> : null}
    </div>
  </main>;
}
