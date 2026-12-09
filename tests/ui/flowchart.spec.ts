import { test, expect } from '@playwright/test';

test('independent Flowchart card preserves the Kit geometry and sends the two native source choices', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).requests = [];
    window.addEventListener('message', event => {
      const message = event.data?.pluginMessage;
      if (message?.type === 'insert') {
        (window as any).requests.push(message);
        window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: { type: 'result', success: true, kind: message.kind } } }));
      }
    });
  });
  await page.goto('http://127.0.0.1:4173/experiments/flowchart/dist/ui.html');
  expect(await page.locator('.card').boundingBox()).toMatchObject({ width: 338, height: 107, x: 11, y: 58 });
  expect(await page.locator('.process').boundingBox()).toMatchObject({ width: 40, height: 20 });
  expect(await page.locator('.condition img').boundingBox()).toMatchObject({ width: 56, height: 56 });
  expect(await page.locator('.condition img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/flowchart-probe.png' });
  await page.getByRole('button', { name: '插入流程', exact: true }).click();
  await expect(page.getByRole('button', { name: '插入流程', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '插入条件', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).requests.length)).toBe(2);
  expect(await page.evaluate(() => (window as any).requests.map((r: any) => r.kind))).toEqual(['process', 'condition']);
});

test('Flowchart shows each item name on hover and keyboard focus', async ({ page }) => {
  await page.addInitScript(() => window.addEventListener('message', event => {
    if (event.data?.pluginMessage?.type === 'ready') {
      for (const pluginMessage of [{ type: 'init', settings: { auto: false, colors: [] } }, { type: 'foundation', state: { status: 'ready' } }]) {
        window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage } }));
      }
    }
  }));
  await page.goto('http://127.0.0.1:4173');
  for (const name of ['标注', '数字编号', '流程', '条件']) {
    await page.getByRole('button', { name: '插入' + name }).hover();
    await expect(page.getByRole('tooltip', { name, exact: true })).toBeVisible();
  }
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: '插入标注' }).focus();
  await expect(page.getByRole('tooltip', { name: '标注', exact: true })).toBeVisible();
});
