import { expect, test } from '@playwright/test';

// The submission build (D-058): no Videos tab or video screens, League back in the tab bar, saved data kept.
test('video screens are left out; League is back and labelled as simulated', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Words', 'League', 'Report', 'Profile']);
  // The video lesson (D-062) is not in this build: no card on Home.
  await expect(page.getByRole('button', { name: /K-pop Fan Korean/ })).toBeVisible();
  await expect(page.getByText(/V’s Drive Vlog/)).toHaveCount(0);
  for (const path of ['/clips', '/clips/x', '/lessons/mg_qLZcGPFk']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
  }
  await nav.getByRole('link', { name: 'League' }).click();
  await expect(page.getByText(/Simulated league: the other players are virtual/)).toBeVisible();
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
