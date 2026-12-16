import { expect, test, type Page } from '@playwright/test';

// Phase 5 word list and saved words (docs/12 6), as a learner who has finished setup.
let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
});
test.afterEach(() => expect(errors).toEqual([]));

const search = (page: Page) => page.getByLabel('Search words');
const list = (page: Page) => page.getByRole('list', { name: 'Word list' });
const setPlan = async (page: Page, plan: 'free' | 'paid') => {
  await page.goto('/profile');
  await page.getByLabel('Plan').selectOption(plan);
  await expect(page.getByLabel('Plan')).toHaveValue(plan);
};

/** End session sits in the study screen's ⋯ menu; the free-limit screen shows the button directly. */
async function endSession(page: Page) {
  const button = page.getByRole('button', { name: 'End session', exact: true });
  if (!(await button.isVisible())) await page.getByLabel('Session menu').click();
  await button.click();
}
test('levels, search in Korean and English, details with three examples, and study status', async ({ page }) => {
  await page.goto('/words');
  await expect(list(page).getByRole('listitem')).toHaveCount(4); // beginner sample words
  await page.getByRole('group', { name: 'Level' }).getByRole('button', { name: 'Advanced' }).click();
  await expect(list(page)).toContainText('극복하다');
  await search(page).fill('WATER');
  await expect(list(page).getByRole('listitem')).toHaveCount(1);
  await search(page).fill('학');
  await expect(list(page)).toContainText('학교');
  await search(page).fill('zzz');
  await expect(page.getByText('No words found.')).toBeVisible();
  await search(page).fill('물');
  // New is the default, so the list leaves it out (D-068); the word page still says it.
  await expect(list(page)).not.toContainText('New');
  await list(page).getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: '물' })).toBeVisible();
  await expect(page.getByText('New', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Examples' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('Romanization')).toHaveCount(0); // not in the sample: not made up

  // Answered in today's study: Completed.
  await page.goto('/');
  await page.getByRole('button', { name: 'Start study' }).click();
  await page.getByRole('button', { name: '물', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  await page.goto('/words');
  await expect(list(page).getByRole('listitem').filter({ hasText: '물' })).toContainText('Completed');
  await expect(list(page).getByRole('listitem').filter({ hasText: '학교' })).not.toContainText(/Completed|In progress/);
});

test('saving words is paid; saved words are studied on their own and kept, locked, on the free plan', async ({ page }) => {
  await page.goto('/words/geukbokhada');
  await expect(page.getByText('Saving words is a paid feature.')).toBeVisible();
  await page.goto('/words/saved');
  await expect(page.getByText('Saved words are a paid feature.')).toBeVisible();
  await expect(page.getByText('The paid plan here is a local simulation: no real account or payment.')).toBeVisible();

  await setPlan(page, 'paid');
  await page.goto('/words/geukbokhada');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await page.goto('/words/saved');
  await expect(page.getByRole('list', { name: 'Saved word list' })).toContainText('극복하다');

  await page.goto('/');
  await page.getByRole('button', { name: 'Extra study', exact: true }).click();
  await page.getByLabel('Type').selectOption('favorites');
  await page.getByRole('button', { name: 'Start extra study' }).click();
  await expect(page.locator('[data-question^="geukbokhada-"]')).toBeVisible(); // an advanced word, level beginner
  await endSession(page);
  await expect(page.getByRole('link', { name: 'Back to Home' })).toBeVisible(); // the end is saved

  await setPlan(page, 'free');
  await page.goto('/words/saved');
  await expect(page.getByText('Your saved words are kept and come back with the paid plan.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByLabel('Type')).toHaveCount(0); // free: no extra study at all (D-028)
  await expect(page.getByRole('link', { name: 'Get Membership' })).toBeVisible();
});

test('the word screens fit a 320 px wide phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/words', '/words/bulgapihada', '/words/saved']) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), path).toBe(true);
  }
});
