import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Phase 6: stair climb on Home, virtual league, streak and badges (docs/13).
const questions: { questionId: string; expectedAnswer: string }[] = JSON.parse(readFileSync('content/sample/questions.json', 'utf8'));
const answerOf = (id: string) => questions.find((q) => q.questionId === id)!.expectedAnswer;

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

/** Today's session (4 sample beginner words), answered by typing, then back to Home. */
async function finishSession(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start today’s study' }).click();
  const done = page.getByRole('heading', { name: 'Session complete' });
  const question = page.locator('[data-question]');
  while (true) {
    await expect(question.or(done)).toBeVisible();
    if (await done.isVisible()) break;
    const id = (await question.getAttribute('data-question'))!;
    const field = page.getByLabel('Your answer in Korean');
    if (!(await field.isVisible())) await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Type', exact: true }).click();
    await field.fill(answerOf(id));
    await field.press('Enter');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Back to Home' }).click();
}

const stairs = (page: Page) => page.getByTestId('stairs');
const skip = (page: Page) => page.getByRole('button', { name: 'Skip' });

test('after a session Home climbs the new stairs once; a reload does not climb again', async ({ page }) => {
  await page.goto('/');
  await expect(stairs(page)).toHaveText('0 stairs');
  await finishSession(page);
  await expect(skip(page)).toBeVisible(); // climbing
  await expect(stairs(page)).toHaveText('4 stairs');
  await expect(skip(page)).toHaveCount(0);
  await expect(page.getByText('26 stairs to Region 2')).toBeVisible();
  await page.reload();
  await expect(stairs(page)).toHaveText('4 stairs');
  await expect(skip(page)).toHaveCount(0);
});

test('Skip ends the climb at once and it is not played again', async ({ page }) => {
  await finishSession(page);
  await skip(page).click();
  await expect(stairs(page)).toHaveText('4 stairs');
  await page.reload();
  await expect(skip(page)).toHaveCount(0);
});

test('with reduced motion the result is shown without climbing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await finishSession(page);
  await expect(stairs(page)).toHaveText('4 stairs');
  await expect(skip(page)).toHaveCount(0);
});

test('Report shows the streak and the earned badge from real records', async ({ page }) => {
  await finishSession(page);
  await page.getByRole('link', { name: 'Report' }).click();
  await expect(page.getByTestId('streak')).toHaveText('1'); // the goal was met by the shortage rule (4 of 5)
  await expect(page.getByRole('listitem').filter({ hasText: 'First steps' })).toContainText('earned');
  await expect(page.getByRole('listitem').filter({ hasText: '10 words' })).toContainText('not earned yet');
});

test('league: virtual players are labelled; the week closes on Monday 00:00', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 12, 0) }); // Thursday
  await finishSession(page);
  await page.getByRole('link', { name: 'League' }).click();
  await expect(page.getByText(/Simulated league/)).toBeVisible();
  const rows = page.getByRole('list', { name: 'This week' }).getByRole('listitem');
  await expect(rows).toHaveCount(10);
  await expect(rows.filter({ hasText: '(virtual)' })).toHaveCount(9);
  await expect(rows.filter({ hasText: 'You' })).toContainText('40');
  await expect(page.getByTestId('last-week')).toHaveCount(0);

  await page.clock.setSystemTime(new Date(2026, 11, 6, 23, 59)); // Sunday: still open
  await page.reload();
  await expect(page.getByTestId('last-week')).toHaveCount(0);

  await page.clock.setSystemTime(new Date(2026, 11, 7, 0, 0)); // Monday
  await page.reload();
  await expect(page.getByTestId('last-week')).toContainText('week of 2026-11-30');
  await expect(rows.filter({ hasText: 'You' })).toContainText('0');
});

test('320px: Home, League and Report fit without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/league', '/report']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});
