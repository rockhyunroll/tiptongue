import { expect, test, type Page } from '@playwright/test';

// The K-pop Fan Korean and MZ Korean mini lessons (D-065) on the real content shipped with the app.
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

const lessons = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'K-culture' }).click();
  await expect(page.getByRole('heading', { name: 'Learning from K-culture' })).toBeVisible();
};
const lesson = (page: Page, lemma: string) => page.getByRole('button', { name: new RegExp(`^\\d+ ${lemma} `) });

test('the K-culture tab shows the three areas: 10 K-pop, 10 MZ and the video lesson', async ({ page }) => {
  await lessons(page);
  for (const [area, first, last] of [['K-pop Fan Korean', '입덕하다', '팬싸'], ['MZ Korean', '갓생', '찐친']] as const) {
    const section = page.getByRole('region', { name: area });
    await expect(section.getByRole('button')).toHaveCount(10);
    await expect(section.getByRole('button').first()).toContainText(first);
    await expect(section.getByRole('button').last()).toContainText(last);
  }
  const video = page.getByRole('region', { name: 'Learn with K-pop videos' }).getByRole('button', { name: /V’s Drive Vlog/ });
  await page.getByRole('navigation', { name: 'Lesson areas' }).getByRole('button', { name: 'K-pop videos' }).click();
  await expect(video).toBeInViewport();
});

test('a K-pop lesson: the chosen expression first, then two practice sentences; a reload returns to the same session', async ({ page }) => {
  await lessons(page);
  await lesson(page, '입덕하다').click();
  await expect(page).toHaveURL(/\/study\//);
  const url = page.url();
  await expect(page.getByTestId('lesson-title')).toHaveText('K-pop Fan Korean · Lesson 1');
  await expect(page.getByTestId('progress')).toHaveText('0/1');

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

  // The same expression in its other two sentences, as practice.
  await expect(page.getByTestId('lesson-title')).toContainText('Now use it in a new situation (practice)');
  await expect(page.getByText("I became a fan after watching a fancam my friend sent me.")).toBeVisible();
  await field(page).fill('입덕했어요');
  await check(page).click();
  await expect(page.getByText('Practice: this answer does not change the review date.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText("You'll become a fan in no time.")).toBeVisible();
  await field(page).fill('입덕할 거예요');
  await check(page).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  // The first sentence was missed once, so it comes back at the end (the usual rule).
  await expect(page.getByText('When did you first become a fan of this group?')).toBeVisible();
  await field(page).fill('입덕하게 됐어요');
  await check(page).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  await expect(page.getByText('You completed 1 expression.')).toBeVisible();
  expect(await counted(page)).toEqual(['kpop-ipdeokhada']);
  await lessons(page);
  await expect(lesson(page, '입덕하다')).toContainText('Studied ✓');
  await lesson(page, '입덕하다').click();
  await expect(page.getByRole('status')).toHaveText('You have studied this expression. It comes back in your reviews.');
});

test('an MZ lesson starts with the chosen expression and finishes in three sentences', async ({ page }) => {
  await lessons(page);
  await lesson(page, '국룰').click();
  await expect(page.getByTestId('lesson-title')).toHaveText('MZ Korean · Lesson 6');
  await expect(page.getByText('Eating cup ramen after swimming is an unwritten rule, right?')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await field(page).fill('국룰');
    await check(page).click();
    await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/5');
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
  await lessons(page);
  await lesson(page, '갓생').click();
  await expect(page.getByRole('status')).toHaveText('You have used today’s 5 free words.');
  await expect(page).not.toHaveURL(/\/study\//);
});

test('at 320 px the lesson list and a lesson work without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await lessons(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await lesson(page, '내돈내산').click();
  await field(page).fill('내돈내산');
  await check(page).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('an open lesson continues from the list; another open session blocks the other lessons with a reason', async ({ page }) => {
  await lessons(page);
  await lesson(page, '포카').click();
  await expect(page).toHaveURL(/\/study\//);
  const open = page.url();
  await page.getByRole('link', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: /Continue lesson \(0\/1\)/ })).toBeVisible();
  await lessons(page);
  await expect(lesson(page, '포카')).toContainText('Continue');
  await expect(lesson(page, '갓생')).toBeDisabled();
  await expect(lesson(page, '갓생')).toHaveAccessibleDescription(
    'One session at a time: finish or end your current study session to start another lesson.',
  );
  await lesson(page, '포카').click();
  await expect(page).toHaveURL(open);
});
