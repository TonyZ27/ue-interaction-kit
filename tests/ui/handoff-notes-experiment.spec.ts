import { test, expect, type Page } from '@playwright/test';

async function target(page: Page, valid = true, revision = 1) {
  await page.evaluate(({ valid, revision }) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: { type: 'note-selection', target: { valid, revision, reason: valid ? '' : 'Select layers to add notes' } } } })), { valid, revision });
}
async function open(page: Page) {
  await page.addInitScript(() => { (window as any).notesMessages = []; window.addEventListener('message', event => { if (event.data?.pluginMessage) (window as any).notesMessages.push(event.data.pluginMessage); }); });
  await page.goto('http://127.0.0.1:4173/experiments/handoff-notes/');
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).click();
}

test('starts collapsed, reuses Card spacing, five types and original chevron without overflow', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/experiments/handoff-notes/');
  const header = page.getByRole('button', { name: 'Handoff Notes', exact: true });
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toBeHidden();
  await header.press('Enter');
  await expect(page.locator('.notes-card')).toHaveCSS('padding', '16px');
  await expect(page.getByRole('combobox', { name: 'Note Type' })).toHaveText('Update');
  await page.getByRole('combobox', { name: 'Note Type' }).click();
  await expect(page.getByRole('option')).toHaveCount(5);
  await page.getByRole('combobox', { name: 'Note Type' }).press('Escape');
  await expect(page.getByRole('button', { name: 'Select layers to add notes' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Select layers to add notes' })).toHaveCSS('opacity', '0.35');
  await expect(page.getByRole('switch', { name: 'Href' })).not.toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Href 链接' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.note-type-trigger img').getAttribute('src')).not.toContain('figma.com');
  await page.screenshot({ path: 'test-results/handoff-notes-off.png', fullPage: true });
});

test('version is required, filters letters and rejects incomplete dotted numbers; content is optional', async ({ page }) => {
  await open(page); await target(page);
  const add = page.getByRole('button', { name: 'Add Note', exact: true }), version = page.getByRole('textbox', { name: '版本号', exact: true });
  await expect(add).toBeDisabled();
  await version.fill('v1.2beta'); await expect(version).toHaveValue('1.2'); await expect(add).toBeEnabled();
  await version.fill('1..2'); await expect(add).toBeDisabled();
  await expect(version).toHaveAttribute('aria-invalid', 'true');
  await version.fill('1.2.3'); await expect(add).toBeEnabled();
  await page.getByRole('combobox', { name: 'Note Type' }).click();
  await page.getByRole('option', { name: 'NEW', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Note Type' })).toHaveCSS('background-color', 'rgb(1, 181, 13)');
  await add.click();
  await expect.poll(() => page.evaluate(() => (window as any).notesMessages.some((message: any) => message.type === 'add-note'))).toBe(true);
  const request = await page.evaluate(() => (window as any).notesMessages.findLast((message: any) => message.type === 'add-note'));
  expect(request.draft).toEqual({ type: 'New', version: '1.2.3', content: '', href: '' });
  await expect(page.getByRole('button', { name: 'Adding Note…' })).toBeDisabled();
});

test('Href on requires a URL, off keeps its draft, and collapse preserves all inputs', async ({ page }) => {
  await open(page); await target(page);
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('2.1');
  const add = page.getByRole('button', { name: 'Add Note', exact: true });
  await page.getByRole('switch', { name: 'Href' }).check(); await expect(add).toBeDisabled();
  const href = page.getByRole('textbox', { name: 'Href 链接' });
  await href.fill('javascript:alert(1)'); await expect(add).toBeDisabled();
  await href.fill('https://www.figma.com/design/example'); await expect(add).toBeEnabled();
  await page.getByRole('textbox', { name: '说明内容', exact: true }).fill('中文交付说明');
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).click();
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).press('Space');
  await expect(href).toHaveValue('https://www.figma.com/design/example');
  await expect(page.getByRole('textbox', { name: '说明内容', exact: true })).toHaveValue('中文交付说明');
  await page.screenshot({ path: 'test-results/handoff-notes-on.png', fullPage: true });
  await page.getByRole('switch', { name: 'Href' }).uncheck(); await expect(add).toBeEnabled();
  await add.click();
  await expect.poll(() => page.evaluate(() => (window as any).notesMessages.some((message: any) => message.type === 'add-note'))).toBe(true);
  expect(await page.evaluate(() => (window as any).notesMessages.findLast((message: any) => message.type === 'add-note').draft.href)).toBe('');
});

test('IME composition blocks submission and selection changes preserve drafts', async ({ page }) => {
  await open(page); await target(page);
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('1');
  const content = page.getByRole('textbox', { name: '说明内容', exact: true }), add = page.getByRole('button', { name: 'Add Note', exact: true });
  await content.dispatchEvent('compositionstart'); await content.fill('中文合成中'); await expect(add).toBeDisabled();
  await target(page, false, 2); await target(page, true, 3); await expect(add).toBeDisabled();
  await content.dispatchEvent('compositionend'); await expect(add).toBeEnabled(); await expect(content).toHaveValue('中文合成中');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(page.locator('.card-chevron')).toHaveCSS('transition-duration', '0s');
});

test('only matching result clears pending; failure retains draft for retry', async ({ page }) => {
  await open(page); await target(page);
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('1'); await page.getByRole('button', { name: 'Add Note', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: { type: 'note-result', requestId: 999 } } })));
  await expect(page.getByRole('button', { name: 'Adding Note…' })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: { type: 'note-result', requestId: 1, revision: 1, error: '组件导入失败' } } })));
  await expect(page.getByRole('alert')).toHaveText('组件导入失败');
  await expect(page.getByRole('button', { name: 'Add Note', exact: true })).toBeEnabled();
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toHaveValue('1');
});

test('an old target error releases pending without overwriting the new selection state', async ({ page }) => {
  await open(page); await target(page);
  await page.getByRole('textbox', { name: '版本号', exact: true }).fill('1');
  await page.getByRole('button', { name: 'Add Note', exact: true }).click();
  await target(page, true, 2);
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: { type: 'note-result', requestId: 1, revision: 1, error: '旧目标导入失败' } } })));
  await expect(page.getByRole('button', { name: 'Add Note', exact: true })).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
});


test('Type dropdown supports keyboard confirmation, cancellation, outside dismissal and selected color markers', async ({ page }) => {
  await open(page); await target(page);
  const type = page.getByRole('combobox', { name: 'Note Type' });
  await type.click();
  await expect(page.getByRole('option', { name: 'Update', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.note-type-swatch')).toHaveCount(5);
  await expect(page.getByRole('option', { name: 'NEW', exact: true }).locator('.note-type-swatch')).toHaveCSS('background-color', 'rgb(1, 181, 13)');
  await type.press('ArrowDown');
  await expect(type).toHaveText('Update');
  await type.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(type).toHaveText('Update');
  await type.press('ArrowDown'); await type.press('ArrowDown'); await type.press('Enter');
  await expect(type).toHaveText('NEW');
  await expect(type).toBeFocused();
  await expect(type).toHaveCSS('background-color', 'rgb(1, 181, 13)');
  await type.click();
  await expect(page.getByRole('option', { name: 'NEW', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('textbox', { name: '版本号', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await type.click(); await type.press('End'); await type.press(' ');
  await expect(type).toHaveText('热区');
  await type.click(); await type.press('Home'); await type.press('Enter');
  await expect(type).toHaveText('Update');
  await type.click(); await type.press('Tab');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '版本号', exact: true })).toBeFocused();
  await type.click();
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
});
