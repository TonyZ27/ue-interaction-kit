import { test, expect, type Page } from '@playwright/test';

// IPC harness verifies the UI only; it does not simulate native Figma capabilities.
async function boot(page: Page, auto = true) {
  await page.addInitScript(({ auto }) => {
    const w = window as any;
    w.requests = [];
    w.reply = (message: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: message }, source: null }));
    window.addEventListener('message', event => {
      const m = event.data?.pluginMessage;
      if (m?.type === 'ready') {
        w.reply({ type: 'init', settings: { auto, colors: [] } });
        w.reply({ type: 'selection', selection: { revision: 1, kind: 'empty', ids: [], label: '选择两个 Frame，可框选或 Shift 追加选择' } });
      }
      if (m?.type === 'apply') {
        w.requests.push(m);
        if (!w.deferResult) w.reply({ type: 'result', requestId: m.requestId, revision: m.revision, draft: m.draft });
      }
      if (m?.type === 'settings') w.reply({ type: 'settings-result', requestId: m.requestId, settings: m.settings });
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
      expect(await page.evaluate(() => (window as any).requests.length)).toBe(0);
      await page.getByRole('button', { name: 'Connect', exact: true }).click();
    }
    await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
    expect(await page.evaluate(() => (window as any).requests[0].draft)).toEqual({ number: '', content: '', color: '#3354FF' });
  });
}

test('360px design layout, exact endpoint assets, enabled/disabled controls', async ({ page }) => {
  await boot(page);
  await expect(page.locator('.connector-card')).toHaveCSS('border-radius', '20px');
  expect(await page.locator('.connector-card').boundingBox()).toMatchObject({ width: 338, x: 11, y: 58 });
  const dimensions = await page.locator('.endpoint img').evaluateAll(images => images.map(img => ({ width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height, loaded: (img as HTMLImageElement).naturalWidth > 0 })));
  expect(dimensions).toEqual([{ width: 21, height: 12, loaded: true }, { width: 9, height: 7, loaded: true }, { width: 23, height: 12, loaded: true }, { width: 9, height: 7, loaded: true }]);
  await expect(page.getByRole('button', { name: '起点：圆点，首版固定样式' })).toBeDisabled();
  await page.getByRole('button', { name: '不可撤回', exact: true }).focus();
  await expect(page.getByRole('tooltip', { name: '不可撤回', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: '内容', exact: true }).focus();
  await page.mouse.move(350, 400);
  await page.screenshot({ path: 'test-results/panel-auto.png' });
});

test('typing continues during a pending auto update and the newer draft is then submitted', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).deferResult = true; });
  await selected(page, { revision: 2, kind: 'connector', ids: ['line-a'], label: '编辑 A', draft: { number: '', content: '', color: '#3354FF' } });
  const input = page.getByRole('textbox', { name: '内容', exact: true });
  await input.fill('第一段');
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(1);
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
