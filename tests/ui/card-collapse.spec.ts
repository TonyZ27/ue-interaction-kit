import { test, expect } from '@playwright/test';

test('isolated independent cards preserve drafts, disable inactive controls, support all closed and keyboard', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/experiments/card-collapse/');
  const connector = page.getByRole('button', { name: 'Connector', exact: true });
  const gesture = page.getByRole('button', { name: 'Gesture', exact: true });
  await expect(connector).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Flowchart', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(gesture).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('textbox', { name: 'Gesture draft' })).toBeHidden();
  await page.getByRole('textbox', { name: 'Connector draft' }).fill('输入中的草稿');
  await connector.click();
  await expect(page.locator('#Connector-body')).toHaveAttribute('inert', '');
  await expect(page.getByRole('textbox', { name: 'Connector draft' })).toBeHidden();
  await expect(page.locator('.connector-card')).toHaveCSS('padding', '16px');
  await expect(page.locator('.gesture-card')).toHaveCSS('padding', '16px');
  await connector.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Connector draft' })).toHaveValue('输入中的草稿');
  await expect(page.locator('.connector-card')).toHaveCSS('padding', '16px');
  await gesture.click();
  await expect(gesture).toHaveAttribute('aria-expanded', 'true');
  await expect(connector).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#Connector-body input')).toBeEnabled();
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).click();
  await expect(gesture).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#Gesture-body button')).toBeDisabled();
  await page.getByRole('button', { name: 'Handoff Notes', exact: true }).click();
  await expect(page.locator('.card-header[aria-expanded="true"]')).toHaveCount(0);
  await gesture.press('Enter');
  await expect(page.locator('.gesture-card')).toHaveCSS('padding', '16px');
  await expect(page.getByRole('textbox', { name: 'Gesture draft' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.card-chevron').first()).toHaveCSS('transition-duration', '0s');
});


test('main cards preserve input through collapse and use the supplied spacing', async ({ page }) => {
  await page.addInitScript(() => window.addEventListener('message', event => {
    if (event.data?.pluginMessage?.type === 'ready') {
      const reply = (pluginMessage: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage } }));
      reply({ type: 'init', settings: { auto: false, colors: [] } });
      reply({ type: 'foundation', state: { status: 'ready' } });
    }
  }));
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('textbox', { name: '内容', exact: true }).fill('保留草稿');
  const header = page.getByRole('button', { name: 'Connector', exact: true });
  await header.click();
  await expect(page.locator('.connector-card')).toHaveCSS('padding', '16px');
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toBeHidden();
  await header.press('Space');
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('保留草稿');
  await expect(page.locator('.connector-card')).toHaveCSS('padding', '16px');
  await expect(page.locator('.gesture-card')).toHaveCSS('padding', '16px');
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await expect(page.locator('.gesture-card')).toHaveCSS('padding', '16px');
  await expect(page.locator('.card-header[aria-expanded="true"]')).toHaveCount(3);
  await expect(page.getByRole('textbox', { name: '内容', exact: true })).toHaveValue('保留草稿');
  await expect(page.getByRole('button', { name: '插入流程' })).toBeEnabled();
  await page.getByRole('button', { name: 'Gesture', exact: true }).click();
  await header.blur();
  await page.screenshot({ path: 'test-results/cards-default.png', fullPage: true });
});
