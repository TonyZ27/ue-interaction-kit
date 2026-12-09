import { test, expect } from '@playwright/test';

test('main Notes pauses Auto connect, validates input and preserves drafts across exclusive cards', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any; w.messages = [];
    w.reply = (pluginMessage: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage } }));
    window.addEventListener('message', event => {
      const message = event.data?.pluginMessage;
      if (!message) return;
      w.messages.push(message);
      if (message.type === 'ready') {
        w.reply({ type: 'init', settings: { auto: true, colors: [] } });
        w.reply({ type: 'foundation', state: { status: 'ready' } });
      }
    });
  });
  await page.goto('http://127.0.0.1:4173');
  await expect(page.locator('.card-header[aria-expanded="true"]')).toHaveText('Connector');
  const notes = page.getByRole('button', { name: 'Handoff Notes', exact: true });
  await notes.click();
  await page.evaluate(() => {
    const w = window as any;
    w.reply({ type: 'selection', selection: { revision: 2, kind: 'pair', ids: ['a', 'b'], label: 'A → B' } });
    w.reply({ type: 'note-selection', revision: 2, valid: true, reason: '' });
  });
  const add = page.getByRole('button', { name: 'Add Note', exact: true });
  await expect(add).toBeDisabled();
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('1.2');
  await expect(add).toBeEnabled();
  await page.getByRole('switch', { name: 'Href', exact: true }).check();
  await expect(add).toBeDisabled();
  await page.getByRole('textbox', { name: 'Href 链接', exact: true }).fill('https://www.figma.com/');
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await expect(notes).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.notes-card input').first()).toBeDisabled();
  await notes.click();
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toHaveValue('1.2');
  await expect(add).toBeEnabled();
  const type = page.getByRole('combobox', { name: 'Note Type' });
  await type.click();
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  await page.getByRole('option', { name: 'NEW', exact: true }).hover();
  const options = await menu.getByRole('option').evaluateAll(nodes => nodes.slice(0, 2).map(node => ({
    y: node.getBoundingClientRect().y,
    height: node.getBoundingClientRect().height,
    bg: getComputedStyle(node).backgroundColor,
  })));
  expect(options[1].y - (options[0].y + options[0].height)).toBe(2);
  expect(options[0].bg).toBe('rgb(240, 234, 252)');
  expect(options[1].bg).toBe('rgba(0, 0, 0, 0.05)');
  const box = await menu.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  expect(box!.y + box!.height).toBeLessThanOrEqual(526);
  await page.screenshot({ path: 'test-results/handoff-notes-dropdown.png', fullPage: true });
  await type.press('Home');
  await expect(menu.getByRole('option', { name: 'Update' })).toHaveCSS('outline-style', 'solid');
  await type.press('End');
  await type.press('Enter');
  await expect(type).toHaveText('热区');
  await expect(type).toHaveCSS('color', 'rgb(20, 20, 20)');
  await type.press('ArrowDown');
  await type.press('Home');
  await type.press('Enter');
  await expect(type).toHaveText('Update');
  await type.press('ArrowDown');
  await type.press('Escape');
  await expect(menu).toBeHidden();
  await add.click();
  await expect.poll(() => page.evaluate(() => (window as any).messages.filter((m: any) => m.type === 'insert-note').length)).toBe(1);
  expect(await page.evaluate(() => (window as any).messages.filter((m: any) => m.type === 'apply' || m.type === 'settings'))).toEqual([]);
  await expect(page.locator('input[aria-label="Auto connect"]')).toBeChecked();
  await page.evaluate(() => {
    const w = window as any, request = w.messages.findLast((m: any) => m.type === 'insert-note');
    w.reply({ type: 'note-result', requestId: request.requestId, revision: 2 });
  });
  await expect(add).toBeEnabled();
  await page.screenshot({ path: 'test-results/handoff-notes-main.png', fullPage: true });
});

test('switching away and back releases old Note receipt without displaying its stale error', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any; w.request = null;
    w.reply = (pluginMessage: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage } }));
    window.addEventListener('message', event => {
      const m = event.data?.pluginMessage;
      if (m?.type === 'ready') {
        w.reply({ type: 'init', settings: { auto: true, colors: [] } });
        w.reply({ type: 'foundation', state: { status: 'ready' } });
        w.reply({ type: 'note-selection', revision: 0, valid: true, reason: '' });
      }
      if (m?.type === 'insert-note') w.request = m;
    });
  });
  await page.goto('http://127.0.0.1:4173');
  const notes = page.getByRole('button', { name: 'Handoff Notes', exact: true });
  await notes.click();
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('3');
  await page.getByRole('button', { name: 'Add Note', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).request))).toBe(true);
  await page.getByRole('button', { name: 'Flowchart', exact: true }).click();
  await notes.click();
  await page.evaluate(() => { const w = window as any; w.reply({ type: 'note-result', requestId: w.request.requestId, revision: 0, error: '旧请求已取消' }); });
  await expect(page.getByRole('button', { name: 'Add Note', exact: true })).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toHaveValue('3');
});

test('Href validation and note errors use Toast instead of inline panel alerts, and selecting a Note supports updating it', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any; w.messages = []; w.toasts = [];
    w.reply = (pluginMessage: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage } }));
    window.addEventListener('message', event => {
      const m = event.data?.pluginMessage;
      if (!m) return;
      w.messages.push(m);
      if (m.type === 'toast') w.toasts.push(m);
      if (m.type === 'ready') {
        w.reply({ type: 'init', settings: { auto: true, colors: [] } });
        w.reply({ type: 'foundation', state: { status: 'ready' } });
      }
    });
  });
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).click();
  await page.evaluate(() => (window as any).reply({ type: 'note-selection', revision: 1, valid: true, mode: 'add', reason: '' }));
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('1.0');
  await page.getByRole('switch', { name: 'Href', exact: true }).check();
  const href = page.getByRole('textbox', { name: 'Href 链接', exact: true });
  await href.fill('not-a-url');
  await href.blur();
  await expect.poll(() => page.evaluate(() => (window as any).toasts)).toEqual([
    { type: 'toast', message: '请填写有效的 http(s) 链接。', error: true },
  ]);
  await expect(page.locator('.notes-card [role="alert"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Note', exact: true })).toBeDisabled();

  await page.evaluate(() => (window as any).reply({
    type: 'selection',
    selection: { revision: 2, kind: 'one', ids: ['note-1'], label: '已选 1 个对象' },
  }));
  await page.evaluate(() => (window as any).reply({
    type: 'note-selection',
    revision: 2,
    valid: true,
    mode: 'update',
    reason: '',
    draft: { type: 'New', version: '2.5', content: '已有说明', href: 'https://www.figma.com/file/abc' },
  }));
  await expect(page.getByRole('combobox', { name: 'Note Type' })).toHaveText('NEW');
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toHaveValue('2.5');
  await expect(page.getByRole('textbox', { name: '说明内容', exact: true })).toHaveValue('已有说明');
  await expect(href).toHaveValue('https://www.figma.com/file/abc');
  const updateButton = page.getByRole('button', { name: 'Update Note', exact: true });
  await expect(updateButton).toBeEnabled();
  await page.getByRole('textbox', { name: '说明内容', exact: true }).fill('更新后说明');
  await updateButton.click();
  await expect.poll(() => page.evaluate(() => (window as any).messages.find((m: any) => m.type === 'update-note'))).toMatchObject({
    type: 'update-note',
    revision: 2,
    draft: { type: 'New', version: '2.5', content: '更新后说明', href: 'https://www.figma.com/file/abc' },
  });

  await page.evaluate(() => {
    const w = window as any, req = w.messages.findLast((m: any) => m.type === 'update-note');
    w.reply({ type: 'note-result', requestId: req.requestId, revision: 2, error: '更新失败' });
  });
  await expect(page.locator('.notes-card [role="alert"]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).toasts.at(-1))).toEqual({ type: 'toast', message: '更新失败', error: true });

  await page.evaluate(() => (window as any).reply({ type: 'note-selection', revision: 3, valid: false, mode: 'add', reason: 'Select layers to add notes' }));
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toHaveValue('');
  await expect(page.getByRole('switch', { name: 'Href', exact: true })).not.toBeChecked();
});
