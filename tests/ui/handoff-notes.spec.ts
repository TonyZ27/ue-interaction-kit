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
  const box = await menu.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  expect(box!.y + box!.height).toBeLessThanOrEqual(526);
  await page.screenshot({ path: 'test-results/handoff-notes-dropdown.png', fullPage: true });
  await type.press('Escape');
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
