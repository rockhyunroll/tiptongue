import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const questions: { questionId: string; expectedAnswer: string }[] = JSON.parse(
  readFileSync('content/sample/questions.json', 'utf8'),
);
const answerOf = (id: string) => questions.find((q) => q.questionId === id)!.expectedAnswer;

const shot = async (page: Page, name: string) => {
  // Opt in with SCREENSHOTS=1, so ordinary test runs do not rewrite files under docs/.
  if (process.env.SCREENSHOTS && test.info().project.name === 'mobile') await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: true });
};
const current = async (page: Page) => (await page.locator('[data-question]').getAttribute('data-question'))!;
const mode = async (page: Page, name: 'Words' | 'Syllables' | 'Jamo' | 'Type') => {
  const button = (n: string) => page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: n, exact: true });
  if (name === 'Syllables' || name === 'Jamo') await button('Build').click();
  await button(name).click();
};
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const next = (page: Page) => page.getByRole('button', { name: 'Continue' }).click();
const field = (page: Page) => page.getByLabel('Your answer in Korean');
const storedGoal = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('settings').objectStore('settings').get('me');
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result.dailyGoal);
          };
        };
      }),
  );

async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start study' }).click();
  await expect(page.locator('[data-question]')).toBeVisible();
}

async function tapCards(page: Page, parts: string[]) {
  for (const part of parts) {
    await page.getByTestId('tile').and(page.locator(':enabled')).getByText(part, { exact: true }).first().click();
  }
  const check = page.getByRole('button', { name: 'Check' });
  if (await check.isVisible()) await check.click();
}

async function typeAnswer(page: Page, text: string) {
  await mode(page, 'Type');
  await field(page).fill(text);
  await field(page).press('Enter');
}

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

test('word, syllable, jamo cards and typing each complete a word, then Home shows progress', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await shot(page, '01-word-cards');
  await page.getByRole('button', { name: answerOf(await current(page)), exact: true }).click();
  await heading(page, 'Correct');
  await shot(page, '02-correct');
  await next(page);

  await mode(page, 'Syllables');
  await shot(page, '03-syllable-cards');
  await tapCards(page, [...answerOf(await current(page))]);
  await heading(page, 'Correct');
  await next(page);

  await mode(page, 'Jamo');
  await shot(page, '04-jamo-cards');
  const answer = answerOf(await current(page));
  const keys: string[] = await page.evaluate(
    // 2-set keys of the answers in this test: 먹어요
    (a) => ({ 먹어요: [...'ㅁㅓㄱㅇㅓㅇㅛ'] })[a]!,
    answer,
  );
  await tapCards(page, keys);
  await heading(page, 'Correct');
  await next(page);

  await mode(page, 'Type');
  await field(page).fill(answerOf(await current(page)));
  await shot(page, '05-typing');
  await field(page).press('Enter');
  await heading(page, 'Correct');
  await next(page);

  await heading(page, 'Session complete');
  await shot(page, '10-complete');
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('4/5');
  await expect(page.getByText('Daily goal reached. You finished every word')).toBeVisible();
  await shot(page, '11-home-after');
});

test('Enter during IME composition does not submit', async ({ page }) => {
  await start(page);
  await mode(page, 'Type');
  await field(page).fill('물');
  await field(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await field(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await field(page).press('Enter');
  await heading(page, 'Correct');
});

test('on-screen keyboard composes syllables, deletes by jamo and submits with Check', async ({ page }) => {
  await start(page);
  await mode(page, 'Type');
  await page.getByRole('button', { name: 'Use on-screen Korean keyboard' }).click();
  const keyboard = page.getByRole('group', { name: 'Korean keyboard' });
  const press = async (keys: string) => {
    for (const k of keys) await keyboard.getByRole('button', { name: k, exact: true }).click();
  };
  await press('ㅁㅜㄹㄱ');
  await expect(field(page)).toHaveValue('묽');
  await keyboard.getByRole('button', { name: 'Delete' }).click();
  await expect(field(page)).toHaveValue('물');
  await expect(field(page)).toHaveAttribute('inputmode', 'none');
  await shot(page, '06-app-keyboard');
  await page.getByRole('button', { name: 'Check' }).click();
  await heading(page, 'Correct');
});

test('correction, hints, requeue, pause, reload and completion', async ({ page }) => {
  await start(page);
  const first = await current(page); // mul-1
  await typeAnswer(page, '무');
  await expect(page.getByRole('status')).toContainText('Tries left: 2');
  await expect(page.getByRole('status')).not.toContainText('물');
  await shot(page, '07-correction');
  // Each Enter is one try; wait for each to be graded before the next.
  await field(page).press('Enter');
  await expect(page.getByRole('status')).toContainText('Tries left: 1');
  await field(page).press('Enter');
  await heading(page, 'Not this time');
  await expect(page.getByText('You will see this sentence again')).toBeVisible();
  await shot(page, '08-wrong');
  await next(page);

  // hakgyo-1 with hints, left half-done
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.getByTestId('blank')).toHaveText('학○');
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await field(page).fill('학');
  await shot(page, '09-hints');
  const second = await current(page);
  await page.getByRole('link', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: /Continue study \(0\/4\)/ })).toBeVisible();
  await page.reload();
  await shot(page, '12-home-resume');
  await page.getByRole('button', { name: /Continue (study|session)/ }).click();
  await expect(field(page)).toHaveValue('학');
  await expect(page.getByTestId('blank')).toHaveText('학○');
  expect(await current(page)).toBe(second);
  await shot(page, '13-resumed');
  await field(page).fill('학교');
  await field(page).press('Enter');
  await heading(page, 'Correct, with a hint');
  // Reload on the result screen keeps the result; Continue is still needed.
  await page.reload();
  await heading(page, 'Correct, with a hint');
  await next(page);
  await expect(page.locator(`[data-question="${second}"]`)).toHaveCount(0);

  const seen: string[] = [];
  while (!(await page.getByRole('heading', { name: 'Session complete' }).isVisible())) {
    const id = await current(page);
    seen.push(id);
    await typeAnswer(page, answerOf(id));
    await next(page);
    await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
  }
  expect(seen.slice(-2)).toEqual([first, second]); // same sentences, back at the end
});

test('word cards: hint removes wrong cards; the shown answer goes away when answering', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  const answer = answerOf(await current(page));
  await expect(page.getByRole('button', { name: answer, exact: true })).toBeVisible();
  await expect(page.locator('.grid-cols-2 > button')).toHaveCount(2);
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByTestId('blank')).toHaveText(answer);
  await mode(page, 'Type'); // switching takes the answer away and keeps the used hints
  await expect(page.getByTestId('blank')).not.toHaveText(answer);
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByTestId('blank')).toHaveText(answer);
  await field(page).fill('가'); // typing takes it away too
  await expect(page.getByTestId('blank')).not.toHaveText(answer);
  await field(page).fill(answer);
  await field(page).press('Enter');
  await heading(page, 'Correct, with a hint');
  await expect(page.getByTestId('next-review')).toHaveText('Again in this session'); // not a long-term date
});

test('hiding the syllable count switches cards to manual Check', async ({ page }) => {
  await page.goto('/profile');
  await page.getByLabel('Show answer syllable count').uncheck();
  await page.getByLabel('Input method').selectOption('syllableCard');
  await start(page);
  await expect(page.getByTestId('blank')).not.toContainText('○');
  await page.getByTestId('tile').getByText('물', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Check' }).click();
  await heading(page, 'Correct');
});

test('a repeated Enter does not skip the feedback', async ({ page }) => {
  await start(page);
  await typeAnswer(page, '물');
  await heading(page, 'Correct');
  const button = page.getByRole('button', { name: 'Continue' });
  await expect(button).toBeFocused();
  await button.dispatchEvent('keydown', { key: 'Enter', repeat: true });
  await expect(button).toBeVisible();
  await button.press('Enter');
  await expect(button).toHaveCount(0);
});

test('a second tab cannot overwrite progress', async ({ page, context }) => {
  await start(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator('[data-question]')).toBeVisible();
  await page.getByRole('button', { name: '물', exact: true }).click();
  await heading(page, 'Correct');
  await other.getByRole('button', { name: '물', exact: true }).click();
  await expect(other.getByRole('alert')).toContainText('another tab');
  errors = []; // the rejected save is logged on purpose
});

test('free limit blocks a sixth word; the paid demo switch lifts it', async ({ page }) => {
  await page.goto('/profile');
  await page.getByLabel('Level').selectOption('advanced');
  await page.getByLabel('Input method').selectOption('typing');
  await start(page);
  while (!(await page.getByRole('heading', { name: 'Session complete' }).isVisible())) {
    const id = await current(page);
    await field(page).fill(answerOf(id));
    await field(page).press('Enter');
    await next(page);
    await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByText('Free words used today: 5/5')).toBeVisible();
  await page.getByRole('button', { name: 'Start study' }).click();
  await expect(page.getByRole('status')).toContainText('goal is done');
  await page.goto('/profile');
  await page.getByLabel('Plan').selectOption('paid');
  await page.getByRole('button', { name: 'More words a day' }).click();
  await expect.poll(() => storedGoal(page)).toBe(10); // the control moves at once; wait until it is stored
  await start(page);
  await expect(page.getByTestId('progress')).toHaveText('0/5');
});
