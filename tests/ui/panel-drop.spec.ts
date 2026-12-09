import { test, expect } from '@playwright/test';

test('isolated drop UI forwards outside release coordinates and ignores inside drops or invalid sizes', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as any;
    state.drops = [];
    window.addEventListener('message', event => {
      if (event.data?.pluginDrop) state.drops.push(event.data.pluginDrop);
      if (event.data?.pluginMessage?.type === 'ready') {
        window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: {
          type: 'catalog', gestures: [{ id: 'tap', name: 'Tap' }],
        } } }));
      }
    });
  });
  await page.goto('http://127.0.0.1:4173/experiments/panel-drop/ui.html');
  await expect(page.getByRole('button', { name: 'Tap', exact: true })).toBeVisible();
  const process = page.getByRole('button', { name: '流程', exact: true });
  await process.dispatchEvent('dragend', { clientX: 20, clientY: 20 });
  expect(await page.evaluate(() => (window as any).drops.length)).toBe(0);
  await process.dispatchEvent('dragend', { clientX: 500, clientY: 200 });
  await expect.poll(() => page.evaluate(() => (window as any).drops.length)).toBe(1);
  expect(await page.evaluate(() => (window as any).drops[0])).toMatchObject({
    clientX: 500,
    clientY: 200,
    items: [{ type: 'text/plain', data: '流程' }],
    files: [],
    dropMetadata: { source: 'ue-panel-drop', kind: 'process', size: 160 },
  });
  await page.getByRole('spinbutton', { name: '尺寸' }).fill('0');
  await page.getByRole('button', { name: 'Tap', exact: true }).dispatchEvent('dragend', { clientX: 500, clientY: 200 });
  await expect(page.locator('#result')).toHaveText('尺寸至少为 1.6px。');
  expect(await page.evaluate(() => (window as any).drops.length)).toBe(1);
  await page.getByRole('spinbutton', { name: '尺寸' }).fill('240');
  await page.getByRole('button', { name: 'Tap', exact: true }).dispatchEvent('dragend', { clientX: 500, clientY: 200 });
  expect(await page.evaluate(() => (window as any).drops[1].dropMetadata)).toMatchObject({
    source: 'ue-panel-drop', kind: 'gesture', gestureId: 'tap', size: 240,
  });
});
