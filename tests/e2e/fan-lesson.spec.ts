import { expect, test, type Page } from '@playwright/test';

// The K-pop fan lesson (D-060) on the real nine questions shipped with the app.
const field = (page: Page) => page.getByLabel('Your answer in Korean');
const check = (page: Page) => page.getByRole('button', { name: 'Check' });
const counted = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((ok) => {
        const o = indexedDB.open('korvoca');
        o.onsuccess = () => {
          const r = o.result.transaction('dailyUsage').objectStore('dailyUsage').getAll();
          r.onsuccess = () => (o.result.close(), ok(r.result.flatMap((u: { countedWordIds: string[] }) => u.countedWordIds)));
        };
      }),
  );

test('Home → fan lesson → type the expression → graded → when to use it; a reload returns to the same session', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /K-pop Fan Korean/ }).click();
  await expect(page).toHaveURL(/\/study\//);
  const url = page.url();
  await expect(page.getByTestId('lesson-title')).toHaveText('K-pop Fan Korean · How I became a fan');

  // Typed in place, with the English clue; the Korean answer is nowhere on screen yet.
  await expect(field(page)).toBeVisible();
  await expect(page.getByText('When did you first become a fan of this group?')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain('입덕');

  // Reload in the middle: same session, the word is not charged twice.
  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(field(page)).toBeVisible();
  expect(await counted(page)).toEqual(['kpop-ipdeokhada']);

  // Plain speech is named as an ending problem, then the polite form is correct.
  await field(page).fill('입덕했어');
  await check(page).click();
  await expect(page.getByRole('status')).toContainText('match the polite style of this conversation');
  await field(page).fill('입덕했어요');
  await check(page).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  await expect(page.getByTestId('usage-note')).toContainText('When to use it: Fan slang');

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/Did you see the fancam of the group's leader from yesterday's concert\?/)).toBeVisible();
  await field(page).fill('직캠');
  await check(page).click();
  await expect(page.getByTestId('usage-note')).toContainText('Fans and official music shows both post fancams.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await field(page).fill('최애');
  await check(page).click();
  await expect(page.getByTestId('usage-note')).toContainText('the member you like most');
  await page.getByRole('button', { name: 'Continue' }).click();
  // The first word was missed once, so it comes back at the end with the same sentence (the usual rule).
  await expect(page.getByText('When did you first become a fan of this group?')).toBeVisible();
  await field(page).fill('입덕하게 됐어요');
  await check(page).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  expect(await counted(page)).toEqual(['kpop-ipdeokhada', 'kpop-jikcam', 'kpop-choeae']);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await page.getByRole('button', { name: /K-pop Fan Korean/ }).click();
  await expect(page.getByRole('status')).toHaveText('You have studied every expression in this lesson. They come back in your reviews.');
});

// Records that this many free words were already used today (IDs outside the content, as if from elsewhere).
const useFreeWords = (page: Page, used: number) =>
  page.evaluate(
    (used) =>
      new Promise((ok) => {
        const d = new Date();
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const o = indexedDB.open('korvoca');
        o.onsuccess = () => {
          const tx = o.result.transaction('dailyUsage', 'readwrite');
          tx.objectStore('dailyUsage').put({
            localDate: date,
            countedWordIds: ['a', 'b', 'c', 'd', 'e'].slice(0, used),
            completedWordIds: [],
            rewardedWordIds: [],
            goalSnapshot: 5,
            goalMetAt: null,
          });
          tx.oncomplete = () => (o.result.close(), ok(null));
        };
      }),
    used,
  );

test('a learner who used today’s free words sees the usual limit notice', async ({ page }) => {
  await page.goto('/');
  await useFreeWords(page, 5);
  await page.reload();
  await page.getByRole('button', { name: /K-pop Fan Korean/ }).click();
  await expect(page.getByRole('status')).toHaveText('You have used today’s 5 free words.');
  await expect(page).not.toHaveURL(/\/study\//);
});

test('at 320 px the lesson can be typed and submitted without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: /K-pop Fan Korean/ }).click();
  await field(page).fill('입덕했어요');
  await check(page).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('with 4 of 5 free words used, the lesson opens one expression and every screen says one', async ({ page }) => {
  await page.goto('/');
  await useFreeWords(page, 4);
  await page.reload();
  await expect(page.getByText('Free words used today: 4/5')).toBeVisible();
  await page.getByRole('button', { name: /K-pop Fan Korean/ }).click();
  await expect(page.getByTestId('progress')).toHaveText('0/1');
  await expect(page.getByTestId('lesson-title')).toContainText('1 of the lesson’s 3 expressions this time');
  await field(page).fill('입덕했어요');
  await check(page).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  await expect(page.getByText('You completed 1 expression of the lesson’s 3.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/5');
  await expect(page.getByText('Free words used today: 5/5')).toBeVisible();
});

test('the fan card stays on Home: an open fan lesson continues, another open session blocks it with a reason', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('button', { name: /K-pop Fan Korean/ });
  await card.click();
  await expect(page).toHaveURL(/\/study\//);
  const lesson = page.url();
  await page.getByRole('link', { name: 'Pause' }).click();
  await expect(card).toContainText('Continue · How I became a fan (0/3)');
  await card.click();
  await expect(page).toHaveURL(lesson);
  // End it, start the daily study: the fan card is still shown, but cannot start, and says why.
  page.once('dialog', (d) => d.accept()); // the usual "End this session?" confirmation
  await page.getByLabel('Session menu').click();
  await page.getByRole('button', { name: 'End session' }).click();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await page.getByRole('button', { name: /Start study/ }).click();
  await expect(page).toHaveURL(/\/study\//);
  await page.getByRole('link', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: /Continue study/ })).toBeVisible();
  await expect(card).toBeDisabled();
  await expect(card).toHaveAccessibleDescription('Finish or end your current study session to start this lesson.');
});
