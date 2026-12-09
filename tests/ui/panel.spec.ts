import { test, expect, type Page } from '@playwright/test';

// IPC harness verifies the UI only; it does not simulate native Figma capabilities.
async function boot(page: Page, auto = true) {
  await page.addInitScript(({ auto }) => {
    const w = window as any;
    w.requests = [];
    w.toasts = [];
    w.reply = (message: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: message }, source: null }));
    window.addEventListener('message', event => {
      const m = event.data?.pluginMessage;
      if (m?.type === 'ready') {
        w.reply({ type: 'init', settings: { auto, colors: [] } });
        w.reply({ type: 'foundation', state: { status: 'ready' } });
        w.reply({ type: 'selection', selection: { revision: 1, kind: 'empty', ids: [], label: '选择两个对象，可框选或 Shift 追加选择' } });
      }
      if (m?.type === 'toast') w.toasts.push(m);
      if (m?.type === 'apply') {
        w.requests.push(m);
        if (!w.deferResult) w.reply({ type: 'result', requestId: m.requestId, revision: m.revision, draft: m.draft });
      }
      if (m?.type === 'settings') w.reply({ type: 'settings-result', requestId: m.requestId, settings: m.settings });
      if (m?.type === 'insert-gesture') {
        w.requests.push(m);
        if (!w.deferResult) {
          const ids = w.gestureResultIds ?? ['gesture'];
          w.reply({ type: 'selection', selection: { revision: ++w.gestureRevision || (w.gestureRevision = 100), kind: 'gesture', ids, label: '已选中 Gesture，点击其他手势可替换' } });
          w.reply({ type: 'gesture-result', requestId: m.requestId, nodes: ids.map((id: string) => ({ id, name: 'gesture', parentId: 'page', width: 160, height: 160 })) });
        }
      }
      if (m?.type === 'insert-annotation') {
        w.requests.push(m);
        if (!w.deferResult) {
          w.reply({ type: 'selection', selection: { revision: 100, kind: 'annotation', ids: ['mark-a', 'mark-b'], label: '已选中标注，点击标注可继续新增' } });
          w.reply({ type: 'annotation-result', requestId: m.requestId, nodes: ['mark-a', 'mark-b'].map(id => ({ id, name: 'Marking', parentId: 'page', width: 120, height: 120 })) });
        }
      }
      if (m?.type === 'insert-flowchart') {
        w.requests.push(m);
        if (!w.deferResult) w.reply({ type: 'flowchart-result', requestId: m.requestId, node: { id: 'shape', type: 'SHAPE_WITH_TEXT', name: m.kind, parentId: 'page' } });
      }
      if (m?.type === 'flowchart-number-link') w.requests.push(m);
    });
  }, { auto });
  await page.goto('http://127.0.0.1:4173');
  await expect(page.getByRole('switch')).toBeEnabled();
}

async function selected(page: Page, selection: object) {
  await page.evaluate(selection => (window as any).reply({ type: 'selection', selection }), selection);
}

for (const auto of [true, false]) {
  test(`mouse-selected pair ${auto ? 'automatically connects' : 'enables the Connect CTA'}`, async ({ page }) => {
    await boot(page, auto);
    await selected(page, { revision: 2, kind: 'pair', ids: ['a', 'b'], label: 'A → B' });
    if (!auto) {
      await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();
      await expect(page.locator('.selection-hint')).toHaveCount(0);
      expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
      await page.getByRole('button', { name: 'Connect', exact: true }).click();
    }
    await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
    await expect.poll(() => page.evaluate(() => (window as any).toasts)).toEqual([{ type: 'toast', message: '正在连接…', error: false }]);
    expect(await page.evaluate(() => (window as any).requests[0].draft)).toEqual({ number: '', content: '', color: '#3354FF' });
  });
}

test('360px design layout, exact endpoint assets, enabled/disabled controls', async ({ page }) => {
  await boot(page);
  await expect(page.getByRole('navigation', { name: '功能场景' })).toHaveCount(0);
  await expect(page.locator('.connector-card')).toHaveCSS('border-radius', '20px');
  expect(await page.locator('.connector-card').boundingBox()).toMatchObject({ width: 338, x: 11, y: 10 });
  const dimensions = await page.locator('.endpoint img').evaluateAll(images => images.map(img => ({ width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height, loaded: (img as HTMLImageElement).naturalWidth > 0 })));
  expect(dimensions).toEqual([{ width: 21, height: 12, loaded: true }, { width: 9, height: 7, loaded: true }, { width: 23, height: 12, loaded: true }, { width: 9, height: 7, loaded: true }]);
  await expect(page.getByRole('button', { name: '起点：圆点，首版固定样式' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '起点：圆点，首版固定样式' })).toHaveCSS('opacity', '0.35');
  await page.getByRole('button', { name: '不可撤回', exact: true }).focus();
  await expect(page.getByRole('tooltip', { name: '不可撤回', exact: true })).toBeVisible();
  const activeSwatch = page.locator('.swatch[aria-pressed="true"]');
  await activeSwatch.focus();
  await expect(activeSwatch).toHaveCSS('outline-color', 'rgb(118, 86, 216)');
  const content = page.getByRole('textbox', { name: '内容', exact: true });
  await content.focus();
  await expect(content).toHaveCSS('outline-style', 'none');
  await expect(content).toHaveCSS('border-color', 'rgb(31, 31, 31)');
  await page.mouse.move(350, 400);
  await page.screenshot({ path: 'test-results/panel-auto.png' });
});

test('all Flow cards share the same surface and layout foundation', async ({ page }) => {
  await boot(page);
  const styles = await page.locator('.connector-card, .flowchart-card, .gesture-card, .notes-card').evaluateAll(cards => cards.map(card => {
    const style = getComputedStyle(card);
    return Object.fromEntries(['backgroundColor', 'border', 'borderRadius', 'padding', 'gap', 'display', 'flexDirection'].map(key => [key, style[key as keyof CSSStyleDeclaration]]));
  }));
  expect(styles).toHaveLength(4);
  expect(styles[1]).toEqual(styles[0]);
  expect(styles[2]).toEqual(styles[0]);
  expect(styles[3]).toEqual(styles[0]);
  expect(styles[0]).toMatchObject({ backgroundColor: 'rgb(251, 251, 251)', borderRadius: '20px', padding: '16px', gap: 'normal' });
});

test('Flowchart appears below Connector and restores its buttons after native insert failure', async ({ page }) => {
  await boot(page);
  const first = await page.locator('.connector-card').boundingBox();
  expect(await page.locator('.flowchart-card').boundingBox()).toMatchObject({ width: 338, y: first!.y + first!.height + 10 });
  await page.getByRole('button', { name: '插入流程', exact: true }).click();
  await expect(page.getByRole('button', { name: '插入条件', exact: true })).toBeEnabled();
  await page.evaluate(() => { (window as any).deferResult = true; });
  await page.getByRole('button', { name: '插入条件', exact: true }).click();
  await expect(page.getByRole('button', { name: '插入流程', exact: true })).toBeDisabled();
  await expect(page.locator('.flowchart-status')).toHaveCount(0);
  await expect(page.getByText('正在插入…')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).toasts)).toEqual([
    { type: 'toast', message: '正在插入…', error: false },
    { type: 'toast', message: '正在插入…', error: false },
  ]);
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(2);
  await page.evaluate(() => {
    const w = window as any; const last = w.requests.at(-1);
    w.reply({ type: 'flowchart-result', requestId: last.requestId, error: '插入失败，请重试' });
  });
  await expect(page.locator('.flowchart-card').getByRole('alert')).toHaveText('插入失败，请重试');
  await expect(page.getByRole('button', { name: '插入条件', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as any).requests.map((m: any) => m.kind))).toEqual(['process', 'condition']);
});

test('typing continues during a pending auto update and the newer draft is then submitted', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await selected(page, { revision: 2, kind: 'connector', ids: ['line-a'], label: '编辑 A', draft: { number: '', content: '', color: '#3354FF' } });
  const input = page.getByRole('textbox', { name: '内容', exact: true });
  await input.fill('第一段');
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await expect(page.getByText('正在连接或更新…')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).toasts)).toEqual([]);
  await expect(input).toBeFocused();
  await input.fill('第一段加第二段');
  await page.evaluate(() => {
    const w = window as any; const old = w.requests[0];
    w.reply({ type: 'result', requestId: old.requestId, revision: old.revision, draft: old.draft });
  });
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(2);
  expect(await page.evaluate(() => (window as any).requests[1].draft.content)).toBe('第一段加第二段');
});

test('failed live update stops automatic resubmission until user retries', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await selected(page, { revision: 2, kind: 'connector', ids: ['line-a'], label: '编辑 A', draft: { number: '', content: '', color: '#3354FF' } });
  await page.getByRole('textbox', { name: '内容', exact: true }).fill('说明');
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await page.evaluate(() => {
    const w = window as any; const old = w.requests[0];
    w.reply({ type: 'result', requestId: old.requestId, revision: old.revision, error: '字体不可用' });
  });
  await expect(page.getByRole('alert')).toHaveText('字体不可用');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(1);
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(2);
});

test('manual drafts are discarded when selection changes', async ({ page }) => {
  await boot(page, false);
  await selected(page, { revision: 2, kind: 'connector', ids: ['line-a'], label: '编辑选中的 Connector', draft: { number: '1', content: '已保存', color: '#3354FF' } });
  await page.getByRole('textbox', { name: '内容', exact: true }).fill('未提交');
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  await selected(page, { revision: 3, kind: 'connector', ids: ['line-b'], label: '编辑选中的 Connector', draft: { number: '2', content: '另一条', color: '#DE3C10' } });
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('另一条');
  await page.getByRole('button', { name: 'Update connector', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as any).toasts)).toEqual([{ type: 'toast', message: '正在更新连线…', error: false }]);
  expect(await page.evaluate(() => (window as any).requests[0].revision)).toBe(3);
});

test('auto updates wait for IME and acknowledge once without repeated resubmission', async ({ page }) => {
  await boot(page);
  await selected(page, { revision: 2, kind: 'connector', ids: ['line-a'], label: '编辑选中的 Connector', draft: { number: '', content: '', color: '#3354FF' } });
  const content = page.getByRole('textbox', { name: '内容', exact: true });
  await content.dispatchEvent('compositionstart');
  await content.fill('中文输入');
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  await content.dispatchEvent('compositionend');
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(1);
});

test('stale async errors do not overwrite a newly selected connector', async ({ page }) => {
  await boot(page, false);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await selected(page, { revision: 2, kind: 'connector', ids: ['line-a'], label: '编辑 A', draft: { number: '', content: 'A', color: '#3354FF' } });
  await page.getByRole('button', { name: 'Update connector' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await selected(page, { revision: 3, kind: 'connector', ids: ['line-b'], label: '编辑 B', draft: { number: '', content: 'B', color: '#3354FF' } });
  await page.evaluate(() => {
    const w = window as any; const old = w.requests[0];
    w.reply({ type: 'result', requestId: old.requestId, revision: 2, error: '旧操作失败' });
  });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('B');
  await expect(page.getByRole('button', { name: 'Update connector' })).toBeEnabled();
});

test('custom palette supports add, tooltip, edit and removal without connector writes', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: '添加自定义颜色 1' }).click();
  await page.getByRole('textbox', { name: '颜色 HEX' }).fill('#123456');
  await page.getByRole('textbox', { name: '颜色说明' }).fill('审批通过');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '自定义颜色 1：审批通过' }).focus();
  await expect(page.getByRole('tooltip', { name: '审批通过', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '编辑自定义颜色 1' }).click();
  await page.getByRole('button', { name: '移除', exact: true }).click();
  await expect(page.getByRole('button', { name: '添加自定义颜色 1' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
});

for (const control of ['插入流程', '设置 Foundation', 'Auto connect']) {
  test(`first use of ${control} opens Foundation setup without running a feature`, async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as any).reply({ type: 'foundation', state: { status: 'missing' } }));
    if (control === 'Auto connect') await page.getByRole('switch').click();
    else await page.getByRole('button', { name: control, exact: true }).click();
    await expect(page.getByRole('main', { name: 'Foundation 初始化' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy Foundation', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '文件需要设置一次Foundation即可使用' })).toBeVisible();
    await expect(page.getByText('点击Copy foundation 按钮 -> 点击画板-> Cmd/Ctrl+V', { exact: true })).toBeVisible();
    await expect(page.getByText('Tutorial 内容待完善 · TODO', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Foundation 与 Tutorial 将自动收纳到独立资源页，不占用工作画布。', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  });
}

test('Copy Foundation writes native HTML and setup completes without replaying the old selection', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'foundation', state: { status: 'missing' } });
    // Exercise the copy handler in isolation; actual Figma paste requires manual acceptance.
    document.execCommand = () => {
      const clipboardData = new DataTransfer();
      document.dispatchEvent(new ClipboardEvent('copy', { clipboardData, cancelable: true }));
      w.copiedHTML = clipboardData.getData('text/html');
      return true;
    };
  });
  await selected(page, { revision: 2, kind: 'pair', ids: ['a', 'b'], label: 'A → B' });
  await page.getByRole('button', { name: 'Copy Foundation', exact: true }).click();
  expect(await page.evaluate(() => (window as any).copiedHTML)).toContain('(figma)');
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).toasts)).toEqual([{ type: 'toast', message: '已复制 Foundation，请点击画板并按 Cmd/Ctrl+V 粘贴。', error: false }]);
  await expect(page.getByRole('button', { name: '我已粘贴，重新检查' })).toHaveCount(0);
  await page.evaluate(() => (window as any).reply({ type: 'foundation', state: { status: 'ready' } }));
  await expect(page.getByRole('heading', { name: 'Connector', exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  await selected(page, { revision: 3, kind: 'pair', ids: ['c', 'd'], label: 'C → D' });
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
});

test('Foundation loss immediately routes the panel back to recovery', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).reply({ type: 'foundation', required: true, state: { status: 'missing', error: 'Foundation 已丢失' } }));
  await expect(page.getByRole('button', { name: 'Copy Foundation', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Connector', exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/foundation-setup.png' });
});

test('recovering Foundation never clears the selected connector label automatically', async ({ page }) => {
  await boot(page);
  await selected(page, { revision: 2, kind: 'connector', ids: ['existing'], label: '编辑连线', draft: { number: 'A', content: '保留内容', color: '#3354FF' } });
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'foundation', required: true, state: { status: 'missing' } });
    w.reply({ type: 'foundation', state: { status: 'ready' } });
  });
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('保留内容');
});

for (const auto of [true, false]) {
  test(`condition pair picks purple and keeps the tag out of the ${auto ? 'automatic' : 'manual'} label`, async ({ page }) => {
    await boot(page, auto);
    await selected(page, { revision: 2, kind: 'pair', ids: ['a', 'condition'], label: 'A → 条件', condition: true });
    await expect(page.locator('.condition-tag')).toHaveText('条件');
    await expect(page.getByRole('button', { name: '条件', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('');
    if (!auto) await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
    expect(await page.evaluate(() => (window as any).requests[0].draft)).toEqual({ number: '', content: '', color: '#905EFF' });
    const contentInput = page.getByRole('textbox', { name: '内容', exact: true });
    await contentInput.focus();
    await expect(page.locator('.content-field.with-condition')).toHaveCSS('outline-style', 'none');
    await expect(page.locator('.content-field.with-condition')).toHaveCSS('border-color', 'rgb(31, 31, 31)');
    await expect(contentInput).toHaveCSS('outline-style', 'none');
    await expect(contentInput).toHaveCSS('border-top-width', '0px');
    const field = await page.locator('.content-field').boundingBox();
    const input = await contentInput.boundingBox();
    expect(input!.width).toBeGreaterThan(30);
    expect(input!.x + input!.width).toBeLessThanOrEqual(field!.x + field!.width);
    await page.screenshot({ path: `test-results/condition-${auto ? 'auto' : 'manual'}.png` });
  });
}

test('condition pair or single condition node disables non-purple colors; ordinary selection restores all colors and default', async ({ page }) => {
  await boot(page, false);
  await selected(page, { revision: 1, kind: 'one', ids: ['condition'], label: '起点：条件 · Shift 选择终点', condition: true });
  await expect(page.locator('.condition-tag')).toBeVisible();
  await expect(page.getByRole('button', { name: '条件', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: '条件', exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['Default', '不可撤回', '警告', '添加自定义颜色 1']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  }
  await selected(page, { revision: 2, kind: 'pair', ids: ['a', 'condition'], label: '条件', condition: true });
  await expect(page.locator('.condition-tag')).toBeVisible();
  await expect(page.getByRole('button', { name: '条件', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: '条件', exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['Default', '不可撤回', '警告', '添加自定义颜色 1']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  }
  await selected(page, { revision: 3, kind: 'pair', ids: ['c', 'd'], label: '普通', condition: false });
  await expect(page.locator('.condition-tag')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Default', exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['Default', '不可撤回', '警告', '条件', '添加自定义颜色 1']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeEnabled();
  }
});

test('endpoint context only changes the tag and never resets current input or color', async ({ page }) => {
  await boot(page, false);
  await selected(page, { revision: 2, kind: 'connector', ids: ['existing'], label: '编辑连线', draft: { number: '', content: '原有文案', color: '#F8B52C' } });
  await page.getByRole('textbox', { name: '内容', exact: true }).fill('正在输入');
  await page.evaluate(() => (window as any).reply({ type: 'condition-context', revision: 2, condition: true }));
  await expect(page.locator('.condition-tag')).toBeVisible();
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('正在输入');
  await expect(page.getByRole('button', { name: '警告', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
  await selected(page, { revision: 3, kind: 'one', ids: ['a'], label: 'A' });
  await page.evaluate(() => (window as any).reply({ type: 'condition-context', revision: 2, condition: true }));
  await expect(page.locator('.condition-tag')).toHaveCount(0);
});

test('Gesture renders 39 local previews in five columns and shares Flow card styling', async ({ page }) => {
  await boot(page);
  const card = page.getByRole('region', { name: 'Gesture', exact: true });
  await expect(card.getByRole('button', { name: 'Gesture', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await card.getByRole('button', { name: 'Gesture', exact: true }).click();
  await expect(card.locator('.gesture-option')).toHaveCount(39);
  const images = await card.locator('.gesture-option img').evaluateAll(nodes => nodes.map(node => ({ loaded: (node as HTMLImageElement).naturalWidth > 0, width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
  expect(images).toHaveLength(39);
  expect(images.every(image => image.loaded && image.width === 40 && image.height === 40)).toBe(true);
  const buttons = await card.locator('.gesture-option').evaluateAll(nodes => nodes.slice(0, 6).map(node => ({ x: node.getBoundingClientRect().x, y: node.getBoundingClientRect().y, width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
  expect(buttons.map(button => button.x)).toEqual([28, 90, 152, 214, 276, 28]);
  expect(buttons[5].y - buttons[0].y).toBe(62);
  expect(buttons.every(button => button.width === 56 && button.height === 56)).toBe(true);
  await expect(card).toHaveCSS('background-color', 'rgb(251, 251, 251)');
  await expect(card).toHaveCSS('padding', '16px');
  await expect(card).toHaveCSS('height', '595px');
  await expect(card.locator('.gesture-option span').first()).toHaveCSS('font-size', '7px');
  await page.screenshot({ path: 'test-results/gesture-card.png', fullPage: true });
});

test('Gesture results do not trigger auto-connect and subsequent clicks send another gesture choice', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).gestureResultIds = ['gesture-a', 'gesture-b']; });
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await page.getByRole('button', { name: '插入或替换单指单击', exact: true }).click();
  await page.getByRole('button', { name: '插入或替换双指旋转', exact: true }).click();
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => (window as any).requests.map((request: any) => request.type))).toEqual(['insert-gesture', 'insert-gesture']);
  expect(await page.evaluate(() => (window as any).requests[1].gestureId)).toBe('gesture-44103-836');
});

test('Gesture busy state blocks concurrent actions and a matching failure releases it', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await page.getByRole('button', { name: '插入或替换单指单击', exact: true }).click();
  await expect(page.locator('.gesture-card')).toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await expect(page.locator('.flowchart-card button[aria-label="插入流程"]')).toBeDisabled();
  await expect(page.getByRole('button', { name: '插入或替换双指旋转', exact: true })).toBeDisabled();
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'gesture-result', requestId: 9999, error: '过期响应' });
  });
  await expect(page.locator('.gesture-card')).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'gesture-result', requestId: w.requests.at(-1).requestId, error: '批量已撤回' });
  });
  await expect(page.getByRole('button', { name: '插入或替换双指旋转', exact: true })).toBeEnabled();
  await expect(page.locator('.flowchart-card button[aria-label="插入流程"]')).toBeEnabled();
});

test('Gesture entry uses the same Foundation gate', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).reply({ type: 'foundation', state: { status: 'missing' } }));
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await page.getByRole('button', { name: '插入或替换单指单击', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy Foundation', exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
});


test('annotation is the first Flowchart option, uses the source preview, and results never auto-connect', async ({ page }) => {
  await boot(page);
  const options = page.locator('.flowchart-options button');
  await expect(options).toHaveCount(4);
  await expect(options.first()).toHaveAttribute('aria-label', '插入标注');
  await expect(options.nth(1)).toHaveAttribute('aria-label', '插入数字编号');
  const image = options.first().locator('img');
  await expect(image).toHaveCSS('width', '40px');
  expect(await image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120);
  await options.first().click();
  await page.getByRole('button', { name: '插入标注', exact: true }).click();
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => (window as any).requests.map((request: any) => request.type))).toEqual(['insert-annotation', 'insert-annotation']);
  await page.screenshot({ path: 'test-results/annotation-panel.png', fullPage: true });
});

test('Flowchart shows Sync only for number selections and handles pending and linked states', async ({ page }) => {
  await boot(page);
  const card = page.locator('.flowchart-card');
  const sync = card.getByRole('button', { name: 'Sync', exact: true });
  await selected(page, { revision: 2, kind: 'annotation', ids: ['mark'], label: '选中标注' });
  await expect(sync).toHaveCount(0);
  await card.getByRole('button', { name: '插入数字编号' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests[0]?.kind)).toBe('number');
  await expect(card.getByRole('button', { name: '插入数字编号' })).toBeEnabled();
  await selected(page, { revision: 101, kind: 'annotation', ids: ['number'], label: '选中数字编号', numberAssociation: { status: 'waiting', label: '请同时选中一个数字编号和一个标注' } });
  await expect(sync).toBeDisabled();
  await selected(page, { revision: 102, kind: 'annotation', ids: ['number', 'mark'], label: '选中数字编号', numberAssociation: { status: 'ready', label: '同步后使用标注编号 03' } });
  await sync.click();
  await expect(sync).toBeDisabled();
  await expect.poll(() => page.evaluate(() => (window as any).requests[1])).toMatchObject({ type: 'flowchart-number-link', action: 'link', revision: 102 });
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'flowchart-number-link-result', revision: 102, requestId: w.requests[1].requestId });
    w.reply({ type: 'selection', selection: { revision: 103, kind: 'annotation', ids: ['number'], label: '选中数字编号', numberAssociation: { status: 'linked', label: '已同步标注编号' } } });
  });
  await expect(card.getByRole('button', { name: '定位标注' })).toBeEnabled();
  await expect(card.getByRole('button', { name: '解除关联' })).toBeEnabled();
  await expect(sync).toHaveCount(0);
});

test('annotation blocks concurrent actions and ignores stale completion; failure releases controls', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await page.getByRole('button', { name: '插入标注', exact: true }).click();
  await expect(page.locator('.flowchart-card')).toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await expect(page.getByRole('button', { name: '插入流程', exact: true })).toBeDisabled();
  await expect(page.locator('input[aria-label="Auto connect"]')).toBeDisabled();
  await page.evaluate(() => (window as any).reply({ type: 'annotation-result', requestId: 9999, error: 'stale' }));
  await expect(page.locator('.flowchart-card')).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'annotation-result', requestId: w.requests.at(-1).requestId, error: 'import failed' });
  });
  await expect(page.getByRole('button', { name: '插入标注', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: '插入流程', exact: true })).toBeEnabled();
  await expect(page.locator('.flowchart-card [role="alert"]')).toHaveCount(0);
});

test('annotation uses Foundation setup before sending an insert request', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).reply({ type: 'foundation', state: { status: 'missing' } }));
  await page.getByRole('button', { name: '插入标注', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy Foundation', exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
});


test('Gesture size defaults to source, persists for new insert requests and validates input', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  const size = page.getByRole('textbox', { name: 'Gesture 尺寸', exact: true });
  await expect(size).toHaveValue('160');
  const field = page.locator('.gesture-size');
  await expect(field).toHaveCSS('width', '70px'); await expect(field).toHaveCSS('height', '28px');
  expect(await field.locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(12);
  await size.fill('80');
  await page.getByRole('button', { name: '插入或替换单指单击', exact: true }).click();
  await selected(page, { revision: 101, kind: 'empty', ids: [], label: '空选择' });
  await page.getByRole('button', { name: '插入或替换双指旋转', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests.map((m: any) => m.size))).toEqual([80, 80]);
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await expect(size).toHaveValue('80');
  for (const invalid of ['', '0', '1', 'abc']) {
    await size.fill(invalid);
    await expect(size).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: '插入或替换单指单击', exact: true })).toBeDisabled();
  }
  await size.fill('160');
  await page.getByRole('button', { name: '插入或替换单指单击', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(3);
  expect(await page.evaluate(() => (window as any).requests.at(-1).size)).toBeUndefined();
  await page.screenshot({ path: 'test-results/gesture-sizing-panel.png' });
});

test('Gesture expansion anchors Flowchart bottom with breathing room and size input respects IME and busy state', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  const header = page.getByRole('button', { name: 'Gesture', exact: true });
  await header.focus(); await header.press('Enter');
  await expect.poll(() => page.locator('.flowchart-card').evaluate(node => node.getBoundingClientRect().bottom)).toBeCloseTo(16, 0);
  await expect(header).toBeFocused();
  const size = page.getByRole('textbox', { name: 'Gesture 尺寸', exact: true });
  await expect(size).toBeInViewport();
  await size.dispatchEvent('compositionstart'); await size.fill('80');
  await expect(page.getByRole('button', { name: '插入或替换单指单击', exact: true })).toBeDisabled();
  await size.dispatchEvent('compositionend');
  await page.evaluate(() => { (window as any).deferResult = true; });
  await page.getByRole('button', { name: '插入或替换单指单击', exact: true }).click();
  await expect(size).toBeDisabled();
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'gesture-result', requestId: w.requests.at(-1).requestId, error: '重试' });
  });
  await expect(size).toBeEnabled(); await expect(size).toHaveValue('80');
  await page.evaluate(() => window.scrollTo({ top: window.scrollY + document.querySelector('.flowchart-card')!.getBoundingClientRect().bottom - 16, behavior: 'instant' }));
  await page.screenshot({ path: 'test-results/gesture-sizing-anchor.png' });
});

test('number association follows focus and canvas selection without a separate text entry', async ({ page }) => {
  await boot(page, false);
  const number = page.getByRole('textbox', { name: '编号', exact: true });
  const content = page.getByRole('textbox', { name: '内容', exact: true });
  const link = page.getByRole('button', { name: '关联编号', exact: true });
  const row = page.locator('.annotation-link-row');
  const draft = { number: '02', content: '正文', color: '#3354FF' };
  const line = { kind: 'connector', ids: ['line'], connectorIds: ['line'], label: 'Connector', draft };
  await selected(page, { ...line, revision: 2 });
  await expect(page.getByRole('button', { name: '关联标注', exact: true })).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await number.focus();
  await expect(link).toBeDisabled();
  await link.focus();
  await expect(row).toBeVisible();
  const color = page.getByRole('button', { name: '不可撤回', exact: true });
  await color.click();
  await expect(row).toHaveCount(0);
  await expect(color).toHaveAttribute('aria-pressed', 'true');

  await selected(page, { kind: 'annotation', revision: 3, ids: ['line', 'mark'], label: '', association: { status: 'ready', label: '关联后使用标注编号 03' } });
  await expect(link).toBeEnabled();
  await page.evaluate(() => {
    const w = window as any;
    window.addEventListener('message', event => {
      const message = event.data?.pluginMessage;
      if (message?.type === 'annotation-link') w.requests.push(message);
    });
  });
  await link.click();
  await expect.poll(() => page.evaluate(() => (window as any).requests[0])).toMatchObject({ type: 'annotation-link', action: 'link', revision: 3 });
  await selected(page, { ...line, revision: 4, draft: { ...draft, number: '03' }, association: { status: 'linked', label: '已关联' } });
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'annotation-link-result', requestId: w.requests[0].requestId, revision: 3 });
  });
  await expect(number).toHaveAttribute('readonly', '');
  await content.fill('未提交的正文');
  await expect(row).toBeVisible();
  await expect(row).toHaveCSS('min-height', '44px');
  await expect(page.getByRole('button', { name: '定位标注' })).toHaveCSS('height', '24px');
  await page.evaluate(() => (window as any).reply({ type: 'annotation-link-context', revision: 4, association: { status: 'linked', label: '已关联' }, number: '05' }));
  await expect(number).toHaveValue('05');
  await expect(content).toHaveValue('未提交的正文');
  await page.mouse.move(350, 400);
  await page.screenshot({ path: 'test-results/annotation-link-panel.png' });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('Auto connect stays active with three expanded cards and pending writes disable insertions', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await expect(page.locator('.card-header[aria-expanded="true"]')).toHaveCount(3);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await selected(page, { revision: 2, kind: 'pair', ids: ['a', 'b'], label: 'ready' });
  await expect.poll(() => page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'apply').length)).toBe(1);
  await expect(page.getByRole('button', { name: '插入流程' })).toBeDisabled();
  await expect(page.locator('.gesture-option').first()).toBeDisabled();
  await page.getByRole('button', { name: 'Flowchart', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Connector', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => {
    const w = window as any;
    const request = w.requests.find((m: any) => m.type === 'apply');
    w.reply({ type: 'result', requestId: request.requestId, revision: request.revision });
  });
  await expect(page.locator('.gesture-option').first()).toBeEnabled();
});

test('Flowchart and Gesture options post pluginDrop outside panel, ignore inside/Escape, and track drop busy state', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.pluginDrops = [];
    window.addEventListener('message', event => {
      if (event.data?.pluginDrop) w.pluginDrops.push(event.data.pluginDrop);
    });
  });
  await boot(page);

  const process = page.getByRole('button', { name: '插入流程', exact: true });
  await expect(process).toHaveAttribute('draggable', 'true');
  await process.dispatchEvent('dragend', { clientX: 20, clientY: 20 });
  expect(await page.evaluate(() => (window as any).pluginDrops.length)).toBe(0);

  await process.dispatchEvent('dragstart');
  await page.keyboard.press('Escape');
  await process.dispatchEvent('dragend', { clientX: 500, clientY: 200 });
  expect(await page.evaluate(() => (window as any).pluginDrops.length)).toBe(0);

  await process.dispatchEvent('dragstart');
  await process.dispatchEvent('dragend', { clientX: 500, clientY: 200 });
  await expect.poll(() => page.evaluate(() => (window as any).pluginDrops.length)).toBe(1);
  const firstDrop = await page.evaluate(() => (window as any).pluginDrops[0]);
  expect(firstDrop).toMatchObject({
    clientX: 500,
    clientY: 200,
    items: [{ type: 'text/plain', data: '流程' }],
    files: [],
    dropMetadata: { source: 'ue-panel-drop', card: 'flowchart', kind: 'process' },
  });

  // drop-start engages pending busy state and drop-result releases it
  await page.evaluate(requestId => (window as any).reply({ type: 'drop-start', card: 'flowchart', requestId }), firstDrop.dropMetadata.requestId);
  await expect(process).toBeDisabled();
  await page.evaluate(requestId => (window as any).reply({ type: 'drop-result', card: 'flowchart', requestId }), firstDrop.dropMetadata.requestId);
  await expect(process).toBeEnabled();

  // Gesture card drag with custom size and invalid-size block
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  const sizeInput = page.getByRole('textbox', { name: 'Gesture 尺寸' });
  const firstGesture = page.locator('.gesture-option').first();
  await sizeInput.fill('0');
  await expect(firstGesture).toBeDisabled();
  await expect(firstGesture).toHaveAttribute('draggable', 'false');

  await sizeInput.fill('240');
  await expect(firstGesture).toBeEnabled();
  await firstGesture.dispatchEvent('dragstart');
  await firstGesture.dispatchEvent('dragend', { clientX: 600, clientY: 240 });
  await expect.poll(() => page.evaluate(() => (window as any).pluginDrops.length)).toBe(2);
  expect(await page.evaluate(() => (window as any).pluginDrops[1])).toMatchObject({
    clientX: 600,
    clientY: 240,
    files: [],
    dropMetadata: { source: 'ue-panel-drop', card: 'gesture', kind: 'gesture', size: 240 },
  });
});

test('dragging a Flowchart option before Foundation is ready routes to Foundation setup', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.pluginDrops = [];
    window.addEventListener('message', event => {
      if (event.data?.pluginDrop) w.pluginDrops.push(event.data.pluginDrop);
    });
  });
  await boot(page);
  await page.evaluate(() => (window as any).reply({ type: 'foundation', state: { status: 'missing' } }));
  await page.getByRole('button', { name: '插入流程', exact: true }).dispatchEvent('dragstart');
  await expect(page.getByRole('button', { name: 'Copy Foundation' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).pluginDrops.length)).toBe(0);
});

test('Auto connect switch defaults to off before init arrives', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  const toggle = page.getByRole('switch', { name: 'Auto connect' });
  await expect(toggle).toBeDisabled();
  await expect(toggle).not.toBeChecked();
});
