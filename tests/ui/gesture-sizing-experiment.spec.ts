import { test, expect } from '@playwright/test';

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`gesture expansion anchors Flowchart bottom with 16px breathing room (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('http://127.0.0.1:4173/experiments/gesture-sizing/');
    const header = page.getByRole('button', { name: 'Gesture', exact: true });
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await header.focus(); await header.press('Enter');
    await expect.poll(() => page.locator('.flowchart-card').evaluate(node => node.getBoundingClientRect().bottom)).toBeCloseTo(16, 0);
    await expect(header).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Gesture 尺寸' })).toBeInViewport();
    await expect(page.getByRole('textbox', { name: 'Gesture 尺寸' })).toHaveValue('160');
    await page.getByRole('textbox', { name: 'Gesture 尺寸' }).fill('80');
    await page.locator('.gesture-option').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.gesture-option').last()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await header.scrollIntoViewIfNeeded(); await header.click(); await header.click();
    await expect(page.getByRole('textbox', { name: 'Gesture 尺寸' })).toHaveValue('80');
  });
}
