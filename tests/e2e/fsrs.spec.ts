import { expect, test, type Page } from '@playwright/test';

// Phase 4 in the browser (docs/11 7: R-21 E2E part, clock E2E, R-14). Chromium's real IndexedDB, faked clock.
let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
});
test.afterEach(() => expect(errors).toEqual([]));

const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const choose = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** End session sits in the study screen's ⋯ menu; the free-limit screen shows the button directly. */
async function endSession(page: Page) {
  const button = page.getByRole('button', { name: 'End session', exact: true });
  if (!(await button.isVisible())) await page.getByLabel('Session menu').click();
  await button.click();
}
const nextReview = (page: Page) => page.getByTestId('next-review');

/** The stored card of a word, read with plain IndexedDB in the page (no app code). */
const storedCard = (page: Page, wordId: string) =>
  page.evaluate(
    (id) =>
      new Promise<{ dueIsDate: boolean; lastIsDate: boolean; due: number; reps: number; version: number }>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('wordStates').objectStore('wordStates').get(id);
          get.onsuccess = () => {
            const { fsrs, cardVersion } = get.result;
            resolve({
              dueIsDate: fsrs.card.dueAt instanceof Date,
              lastIsDate: fsrs.card.lastReviewAt instanceof Date,
              due: fsrs.card.dueAt.getTime(),
              reps: fsrs.card.reps,
              version: cardVersion,
            });
            open.result.close();
          };
        };
      }),
    wordId,
  );

async function learnFirstWord(page: Page) {
  await page.clock.install({ time: new Date(2026, 11, 3, 12) });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start study' }).click();
  await choose(page, '물'); // word cards: Hard, due in 2 days
  await heading(page, 'Correct');
  await expect(nextReview(page)).toHaveText('Review in 2 days');
}

test('a word learned today is due on its date, reviewed from the stored card, and rescheduled', async ({ page }) => {
  await learnFirstWord(page);
  const first = await storedCard(page, 'mul');
  expect(first).toMatchObject({ dueIsDate: true, lastIsDate: true, reps: 1, version: 1 });
  expect(first.due - new Date(2026, 11, 5, 12).getTime()).toBeGreaterThanOrEqual(0); // the faked clock keeps running
  expect(first.due - new Date(2026, 11, 5, 12).getTime()).toBeLessThan(60_000);

  // Ended, so its words are free for later sessions (an open session keeps its words to itself).
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-question]')).toBeVisible();
  await endSession(page);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('due')).toHaveCount(0);

  // Two days later, early in the morning: due by date although its time (12:00) has not come yet.
  await page.clock.setSystemTime(new Date(2026, 11, 5, 8));
  await page.reload();
  await expect(page.getByTestId('due')).toHaveText('1 review');
  await page.getByRole('button', { name: 'Start study' }).click();
  await expect(page.locator('[data-question="mul-2"]')).toBeVisible(); // the review comes first, next sentence
  await choose(page, '물');
  await heading(page, 'Correct');
  await expect(nextReview(page)).toHaveText(/^Review in \d+ days$/);
  const second = await storedCard(page, 'mul');
  expect(second).toMatchObject({ dueIsDate: true, reps: 2, version: 2 });
  expect(second.due).toBeGreaterThan(new Date(2026, 11, 7).getTime());
});

test('studying a word before its review date keeps the schedule and says so', async ({ page }) => {
  await learnFirstWord(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-question]')).toBeVisible();
  await endSession(page);
  await page.getByRole('link', { name: 'Back to Home' }).click();

  await page.clock.setSystemTime(new Date(2026, 11, 4, 12));
  await page.goto('/profile'); // extra study is paid (D-028)
  await page.getByLabel('Plan').selectOption('paid');
  // The control moves at once and the save follows: wait until it is stored before leaving the page.
  const storedPlan = () =>
    page.evaluate(
      () =>
        new Promise<string>((ok) => {
          const o = indexedDB.open('korvoca');
          o.onsuccess = () => {
            const r = o.result.transaction('settings').objectStore('settings').get('me');
            r.onsuccess = () => (o.result.close(), ok(r.result.plan));
          };
        }),
    );
  await expect.poll(storedPlan).toBe('paid');
  await page.goto('/');
  await page.getByRole('button', { name: 'Extra study', exact: true }).click();
  await page.getByLabel('Type').selectOption('extraReview');
  await page.getByRole('combobox', { name: 'Words', exact: true }).selectOption('1'); // "Saved words" is an option of Type
  await page.getByRole('button', { name: 'Start extra study' }).click();
  await choose(page, '물');
  await heading(page, 'Correct');
  await expect(nextReview(page)).toHaveText('Review tomorrow');
  await expect(page.getByText('Studied before its review date, so the date stays.')).toBeVisible();
  const card = await storedCard(page, 'mul');
  expect(card).toMatchObject({ reps: 1, version: 1 });
  expect(card.due - new Date(2026, 11, 5, 12).getTime()).toBeLessThan(60_000);
});
