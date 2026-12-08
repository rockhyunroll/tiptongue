import { expect, test, type Page } from '@playwright/test';

// Phase 5 setup from a blank browser (docs/12). Mobile project = Pixel 7 emulation, not a real phone.
test.use({ storageState: { cookies: [], origins: [] } });

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

/** Record counts and settings straight from IndexedDB (no app code). */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ counts: Record<string, number>; settings: Record<string, unknown> }>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const names = ['dailyUsage', 'wordStates', 'reviewLogs', 'sessions', 'fsrsReviews', 'cueCarries', 'rewards', 'diagnoses'];
          const tx = open.result.transaction([...names, 'settings']);
          const counts: Record<string, number> = {};
          for (const n of names) tx.objectStore(n).count().onsuccess = (e) => (counts[n] = (e.target as IDBRequest<number>).result);
          const s = tx.objectStore('settings').get('me');
          tx.oncomplete = () => {
            open.result.close();
            resolve({ counts, settings: s.result });
          };
        };
      }),
  );
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('first visit: welcome, level, input practice and goal; setup leaves no study record', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('link', { name: 'Start without account' }).click();
  await expect(page.getByText('I can read Hangul slowly')).toBeVisible();
  await page.getByRole('button', { name: 'Intermediate', exact: true }).click();

  await expect(page.getByText('Suggested for your level: Typing')).toBeVisible();
  await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Typing' }).click();
  await page.getByLabel('Your answer in Korean').fill('우유');
  await page.getByLabel('Your answer in Korean').press('Enter');
  await expect(page.getByRole('status')).toContainText('Correct');
  await page.getByRole('button', { name: 'Use Typing' }).click();

  await expect(page.getByText('The free plan allows up to 5 words a day.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Words per day' }).getByRole('button')).toHaveCount(5);
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: 'Start learning' }).click();
  await expect(page.getByTestId('today')).toHaveText('0/3');
  await expect(page.getByText('Free words used today: 0/5')).toBeVisible();
  const { counts, settings } = await stored(page);
  expect(settings).toMatchObject({ onboardingDone: true, level: 'intermediate', inputMode: 'typing', dailyGoal: 3 });
  expect(counts).toMatchObject({ dailyUsage: 0, wordStates: 0, reviewLogs: 0, sessions: 0 });
  await page.reload();
  await expect(page).toHaveURL(/\/$/); // setup is not offered again
});

test('simulated Google sign-in saves the provider and goes on to setup', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.locator('[data-sim]')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/welcome\/level$/);
  expect((await stored(page)).settings).toMatchObject({ account: 'google', onboardingDone: false });
});

test('setup left half way is offered again, keeping the level chosen', async ({ page }) => {
  await page.goto('/welcome/level');
  await page.getByRole('button', { name: 'Advanced', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\/input$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
  expect((await stored(page)).settings).toMatchObject({ level: 'advanced', onboardingDone: false });
});

test('setup screens fit a 320 px wide phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/welcome', '/welcome/level', '/welcome/input', '/welcome/goal']) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    expect(await noSideScroll(page), path).toBe(true);
  }
  await page.goto('/welcome/input');
  for (const mode of ['Build cards', 'Jamo', 'Typing']) {
    await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: mode }).click();
    expect(await noSideScroll(page), mode).toBe(true);
  }
});
