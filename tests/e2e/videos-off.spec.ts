import { expect, test } from '@playwright/test';

// The submission build (D-058): no Videos tab or Shorts screens, saved data kept. League is gone (D-066).
// Only the prepared V Drive Vlog lesson is in, on the Lessons screen (D-065).
test('Shorts and League screens are left out; the tab bar is Words, K-culture, Home, Report, Profile', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Words', 'K-culture', 'Home', 'Report', 'Profile']);
  await expect(page.getByRole('link', { name: /Learning from K-culture/ })).toBeVisible();
  for (const path of ['/clips', '/clips/x', '/lessons/mg_qLZcGPFk', '/league']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
  }
});

test('a Short saved by an earlier build is kept, untouched', async ({ page }) => {
  await page.goto('/');
  const clip = { clipId: 'kept-1', videoId: 'abcdefghijk', createdAt: 1, status: 'ready', lines: [], blanks: [] };
  const run = (body: string, arg?: unknown) =>
    page.evaluate(
      ([body, arg]) =>
        new Promise((ok, fail) => {
          const o = indexedDB.open('korvoca');
          o.onsuccess = () => {
            const store = o.result.transaction('clips', 'readwrite').objectStore('clips');
            const r = body === 'put' ? store.put(arg) : store.getAll();
            r.onsuccess = () => (o.result.close(), ok(r.result));
            r.onerror = () => fail(r.error);
          };
        }),
      [body, arg] as const,
    );
  await run('put', clip);
  await page.reload();
  await page.getByRole('button', { name: /Start study/ }).click();
  await expect(page).toHaveURL(/\/study\//);
  expect(await run('all')).toEqual([clip]);
});
