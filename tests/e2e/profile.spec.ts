import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Phase 7: export, reset, report statistics, problem reports and simulated screens (docs/14, D-023).
const questions: { questionId: string; expectedAnswer: string }[] = JSON.parse(readFileSync('content/sample/questions.json', 'utf8'));
const answerOf = (id: string) => questions.find((q) => q.questionId === id)!.expectedAnswer;

let errors: string[];
let outside: string[];
test.beforeEach(({ page }) => {
  errors = [];
  outside = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Nothing may leave the device (docs/05): every request stays on the app's own origin.
  page.on('request', (r) => !/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url()) && outside.push(r.url()));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

/** Today's session (4 sample beginner words), the first word missed once with `wrong`, then back to Home. */
async function studyWithOneMiss(page: Page, wrong = 'zzz') {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start study' }).click();
  const done = page.getByRole('heading', { name: 'Session complete' });
  const question = page.locator('[data-question]');
  let first = true;
  while (true) {
    await expect(question.or(done)).toBeVisible();
    if (await done.isVisible()) break;
    const id = (await question.getAttribute('data-question'))!;
    const field = page.getByLabel('Your answer in Korean');
    if (!(await field.isVisible())) await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Type', exact: true }).click();
    const next = page.getByRole('button', { name: 'Continue' });
    // The first word is answered wrong until the corrections run out; it comes back at the end and is then right.
    while (true) {
      await expect(field).toBeEnabled();
      await field.fill(first ? wrong : answerOf(id));
      await field.press('Enter');
      await expect(next.or(page.getByText(/Tries left/))).toBeVisible();
      if (await next.isVisible()) break;
    }
    first = false;
    await next.click();
    await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Back to Home' }).click();
}

async function saveFiles(page: Page) {
  const names: string[] = [];
  const texts: string[] = [];
  const files: Record<string, string> = {};
  page.on('download', async (d) => {
    const text = readFileSync((await d.path())!, 'utf8');
    files[d.suggestedFilename()] = text;
    names.push(d.suggestedFilename());
    texts.push(text);
  });
  await page.getByRole('button', { name: 'Save files' }).click();
  await expect(page.getByText('Files saved')).toBeVisible();
  await expect.poll(() => texts.length).toBeGreaterThanOrEqual(2);
  return { names, texts, files };
}

test('export: nothing until consent; then a JSON and a CSV without the typed answers', async ({ page }) => {
  await studyWithOneMiss(page, '=HYPERLINK(1)');
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Export study log' }).click();
  const save = page.getByRole('button', { name: 'Save files' });
  await expect(save).toBeDisabled();
  await page.getByLabel('I understand what is in the files').check();
  const { names, texts } = await saveFiles(page);
  expect(names.sort()).toEqual([expect.stringMatching(/^korvoca-log-.*\.csv$/), expect.stringMatching(/^korvoca-log-.*\.json$/)]);
  const json = JSON.parse(texts.find((t) => t.trim().startsWith('{'))!);
  expect(json).toMatchObject({ format: 'korvoca-study-log', version: 1 });
  expect(json.rows).toHaveLength(4);
  expect(json.rows.filter((r: { firstTryCorrect: boolean }) => !r.firstTryCorrect)).toHaveLength(1);
  expect(texts.join('')).not.toContain('HYPERLINK');
});

test('problem report: saved on the device only, and exported only when chosen', async ({ page }) => {
  await page.goto('/words');
  await page.getByRole('list', { name: 'Word list' }).getByRole('link').first().click();
  await page.getByText('Report a problem').click();
  await page.getByLabel('English translation').check();
  await page.getByLabel('Note (optional)').fill('=odd wording');
  await page.getByRole('button', { name: 'Save report' }).click();
  await expect(page.getByText('Saved on this device only. Nothing was sent.')).toBeVisible();
  await page.goto('/profile/export');
  await page.getByLabel(/Also include my problem reports \(1\)/).check();
  await page.getByLabel('I understand what is in the files').check();
  const { names, files } = await saveFiles(page);
  await expect.poll(() => names.length).toBe(3);
  const reports = Object.entries(files).find(([name]) => name.startsWith('korvoca-reports-'))![1];
  expect(reports).toContain(",'=odd wording");
});

test('reset: two steps and RESET typed; afterwards setup starts again', async ({ page }) => {
  await studyWithOneMiss(page);
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Reset all data' }).click();
  await expect(page.getByText('This cannot be undone.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Export your study log first' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  const confirm = page.getByRole('button', { name: 'Delete everything' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Type RESET to confirm').fill('reset');
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Type RESET to confirm').fill('RESET');
  await confirm.click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
});

test('reset can be cancelled and then deletes nothing', async ({ page }) => {
  await studyWithOneMiss(page);
  await page.goto('/profile/reset');
  await page.getByRole('link', { name: 'Cancel' }).click();
  await page.goto('/report');
  await expect(page.getByTestId('words-total')).toHaveText('4');
});

test('Report shows real statistics from the session', async ({ page }) => {
  await studyWithOneMiss(page);
  await page.getByRole('link', { name: 'Report' }).click();
  await expect(page.getByTestId('words-total')).toHaveText('4');
  await expect(page.getByTestId('first-try')).toHaveText('75%');
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('row').last()).toContainText('4');
  await expect(page.getByRole('list', { name: 'Study calendar' }).getByLabel(/goal reached/)).toHaveCount(1);
});

const SIMULATED = ['/profile/account', '/profile/plans', '/profile/checkout', '/profile/character', '/league', '/report', '/words/mistakes', '/words/topics'];

test('every simulated or example screen says so and asks for no email, password or card', async ({ page }) => {
  for (const path of SIMULATED) {
    await page.goto(path);
    await expect(page.locator('[data-sim]').first(), path).toBeVisible();
    await expect(page.locator('input[type=email], input[type=password], input[autocomplete^=cc-]'), path).toHaveCount(0);
  }
});

test('purchase sheet turns the membership on without payment; cancelling turns it off', async ({ page }) => {
  await page.goto('/profile/plans');
  await expect(page.getByText('$9.99/year')).toBeVisible();
  await page.getByRole('link', { name: 'Get Membership' }).click();
  await expect(page.getByText('Demo: no payment is made')).toBeVisible();
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByRole('heading', { name: "You're all set" })).toBeVisible();
  await page.getByRole('button', { name: 'Start studying' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/profile/plans');
  await expect(page.getByTestId('plan')).toHaveText('Membership');
  await page.getByRole('button', { name: 'Cancel membership' }).click();
  await expect(page.getByTestId('plan')).toHaveText('Free');
});

test('simulated sign-in from Profile goes Home and shows the provider', async ({ page }) => {
  await page.goto('/profile/account');
  await expect(page.locator('[data-sim]')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Apple' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/profile');
  await expect(page.getByText('Signed in with Apple (demo)')).toBeVisible();
});

test('320px: new screens fit without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [...SIMULATED, '/profile', '/profile/export', '/profile/reset']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320);
  }
});
