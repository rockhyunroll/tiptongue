import { expect, test } from '@playwright/test';

test('five tabs navigate without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  const heading = { Home: 'Tiptongue', 'K-culture': 'Learning from K-culture' } as Record<string, string>;
  for (const name of ['Words', 'K-culture', 'Report', 'Profile', 'Home']) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name: heading[name] ?? name })).toBeVisible();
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

test('the demo guide sits beside the phone frame on a wide PC screen only, and its steps open screens (D-072)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const guide = page.getByRole('complementary', { name: '시연 안내' });
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: /^6 학습 기록/ }).click();
  await expect(page).toHaveURL(/\/report$/);
  await expect(page.getByRole('heading', { name: 'Report' })).toBeVisible();
  await guide.getByRole('button', { name: /멤버십/ }).click(); // reloads with the simulated plan
  await expect(guide.getByRole('button', { name: /멤버십/ })).toHaveAttribute('aria-pressed', 'true');
  await guide.getByRole('button', { name: '시연 기록 지우고 처음부터' }).click(); // no confirm step, by request
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole('heading', { name: 'Tiptongue' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(guide).toBeHidden();
});
