import { expect, test } from '@playwright/test';

test('five tabs navigate without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  for (const name of ['Words', 'Videos', 'Report', 'Profile', 'Home']) {
    await page.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name: { Home: 'Korvoca', Videos: 'Learn from a Short' }[name] ?? name })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('manifest and icons load, and the app reopens offline', async ({ page, context }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await page.request.get(href!)).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) {
    const res = await page.request.get(`/${icon.src}`);
    expect(res.headers()['content-type']).toBe('image/png');
  }
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await page.reload();
  await context.setOffline(true);
  await page.goto('/words');
  await expect(page.getByRole('heading', { name: 'Words' })).toBeVisible();
});
