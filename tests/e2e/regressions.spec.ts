import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const questions: { questionId: string; expectedAnswer: string }[] = JSON.parse(
  readFileSync('content/sample/questions.json', 'utf8'),
);
const answerOf = (id: string) => questions.find((q) => q.questionId === id)!.expectedAnswer;

// Fake speech so playback can be observed: `speaking` holds what would still be audible.
declare global {
  interface Window {
    speech: { log: string[]; speaking: string[] };
  }
}
const fakeSpeech = (page: Page) =>
  page.addInitScript(() => {
    window.speech = { log: [], speaking: [] };
    const voice = { lang: 'ko-KR' };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [voice],
        speak: (u: { text: string }) => {
          window.speech.log.push(u.text);
          window.speech.speaking.push(u.text);
        },
        cancel: () => (window.speech.speaking = []),
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
  });
const speaking = (page: Page) => page.evaluate(() => window.speech.speaking);
const spoken = (page: Page) => page.evaluate(() => window.speech.log);
const SENTENCE = '목이 말라서 물을 마셨어요.';

const startButton = (page: Page) => page.getByRole('button', { name: 'Start study' });
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const choose = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** End session sits in the study screen's ⋯ menu; the free-limit screen shows the button directly. */
async function endSession(page: Page) {
  const button = page.getByRole('button', { name: 'End session', exact: true });
  if (!(await button.isVisible())) await page.getByLabel('Session menu').click();
  await button.click();
}
/** Goals below 5 are no longer offered on screen (D-040); short-session tests write the setting directly. */
const setGoal = (page: Page, dailyGoal: number) =>
  page.evaluate(
    (dailyGoal) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('settings', 'readwrite');
          const store = tx.objectStore('settings');
          const get = store.get('me');
          get.onsuccess = () => store.put({ ...get.result, dailyGoal });
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    dailyGoal,
  );
const savedSetting = (page: Page, key: string) =>
  page.evaluate(
    (key) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('settings').objectStore('settings').get('me');
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result[key]);
          };
        };
      }),
    key,
  );
const moreWords =(page: Page) => page.getByRole('button', { name: 'More words a day' }).click();
async function start(page: Page) {
  await page.goto('/');
  await startButton(page).click();
  await expect(page.locator('[data-question]')).toBeVisible();
}

test('a stale tab changing one setting keeps the settings saved in another tab', async ({ page, context }) => {
  await start(page);
  const other = await context.newPage();
  await other.goto('/profile');
  await other.getByLabel('Plan').selectOption('paid');
  await moreWords(other);
  await expect(other.getByTestId('goal')).toHaveText('10');
  await other.getByLabel('Level').selectOption('advanced');
  // The old study tab still holds the earlier settings and changes only the input method.
  await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Type' }).click();
  await expect(page.getByLabel('Your answer in Korean')).toBeVisible();
  await other.reload();
  await expect(other.getByLabel('Plan')).toHaveValue('paid');
  await expect(other.getByTestId('goal')).toHaveText('10');
  await expect(other.getByLabel('Level')).toHaveValue('advanced');
  await expect(other.getByLabel('Input method')).toHaveValue('typing');
});

test('result audio autoplays only after grading and stops on Continue', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  expect(await spoken(page)).toEqual([]);
  await choose(page, '물');
  await heading(page, 'Correct');
  expect(await speaking(page)).toEqual([SENTENCE]);
  await choose(page, 'Continue');
  await expect(page.locator('[data-question="hakgyo-1"]')).toBeVisible();
  expect(await speaking(page)).toEqual([]);
});

test('audio stops on Pause, including manual playback', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  await choose(page, '물');
  await choose(page, 'Play word');
  expect((await speaking(page)).length).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'Pause' }).click();
  await heading(page, 'Korvoca');
  expect(await speaking(page)).toEqual([]);
});

test('audio stops when the screen is left by browser navigation', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  await page.goBack();
  await heading(page, 'Korvoca');
  expect(await speaking(page)).toEqual([]);
});

test('seeing the answer never counts as a clean answer, even after reload', async ({ page }) => {
  await start(page);
  await choose(page, 'Hint');
  await choose(page, 'Show answer');
  await expect(page.getByTestId('blank')).toHaveText('물');
  await page.reload();
  await expect(page.getByTestId('blank')).not.toHaveText('물');
  await choose(page, '물');
  await heading(page, 'Correct, with a hint');
  await expect(page.getByText('You will see this sentence again')).toBeVisible();
  await expect(page.getByTestId('progress')).toHaveText('0/4');
});

test('Home moves to the new day without a reload', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 23, 59, 0) });
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  await page.getByRole('link', { name: 'Pause' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/5');
  await expect(startButton(page)).toHaveCount(0);
  await page.clock.fastForward('02:00');
  await expect(page.getByTestId('today')).toHaveText('0/5');
  await expect(page.getByText('Free words used today: 0/5')).toBeVisible();
  await expect(startButton(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue session from 2026-12-03/ })).toBeVisible();
});

test('Home refreshes when the app comes back to the foreground', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByTestId('today')).toHaveText('0/5');
  const other = await context.newPage();
  await start(other);
  await choose(other, '물');
  await heading(other, 'Correct');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('today')).toHaveText('1/5');
  await expect(page.getByRole('button', { name: /Continue (study|session)/ })).toBeVisible();
});

test('autoplay can be turned off', async ({ page }) => {
  await fakeSpeech(page);
  await page.goto('/profile');
  await page.getByLabel('Play audio on the result screen').uncheck();
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  expect(await spoken(page)).toEqual([]);
  await choose(page, 'Play sentence');
  expect(await speaking(page)).toEqual([SENTENCE]);
});

test('End session asks first, keeps finished words and allows a new session', async ({ page }) => {
  await start(page);
  await choose(page, '물');
  await choose(page, 'Continue');
  await expect(page.locator('[data-question="hakgyo-1"]')).toBeVisible();
  page.once('dialog', (d) => d.dismiss());
  await endSession(page);
  await expect(page.locator('[data-question="hakgyo-1"]')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await endSession(page);
  await heading(page, 'Session ended');
  await expect(page.getByText('You finished 1 of 4 words.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/5');
  await expect(page.getByText('Free words used today: 2/5')).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue (study|session)/ })).toHaveCount(0);
  await startButton(page).click();
  await expect(page.getByTestId('progress')).toHaveText('0/3');
});

// ---- Phase 3.2 ----
const current = async (page: Page) => (await page.locator('[data-question]').getAttribute('data-question'))!;
const field = (page: Page) => page.getByLabel('Your answer in Korean');
const modeButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Input method' }).getByRole('button', { name, exact: true });
async function typeRight(page: Page) {
  const id = await current(page);
  await field(page).fill(answerOf(id));
  await field(page).press('Enter');
  await heading(page, 'Correct');
  return id;
}
async function continueFrom(page: Page, id: string) {
  await choose(page, 'Continue');
  await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
}

test('history between two sessions always shows the session in the address', async ({ page }) => {
  await fakeSpeech(page);
  await page.clock.install({ time: new Date(2026, 11, 3, 12, 0) });
  await page.goto('/profile');
  await setGoal(page, 1);
  await start(page);
  const a = page.url();
  await expect(page.locator('[data-question="mul-1"]')).toBeVisible();
  await page.getByRole('link', { name: 'Pause' }).click();
  await heading(page, 'Korvoca');
  // Next day: session A stays open, so a second session B can start.
  await page.clock.setSystemTime(new Date(2026, 11, 4, 12, 0));
  await page.reload();
  await startButton(page).click();
  await expect(page).toHaveURL(/\/study\//);
  await expect(page.locator('[data-question]')).toBeVisible();
  const b = page.url();
  const qb = await current(page);
  expect(b).not.toBe(a);
  // A draft typed in B stays in B, even when the screen moves while it is being saved.
  await modeButton(page, 'Type').click();
  await field(page).fill('가');
  await page.evaluate(() => history.go(-2)); // straight from /study/B to /study/A
  await expect(page).toHaveURL(a);
  await expect(page.locator('[data-question="mul-1"]')).toBeVisible();
  await expect(modeButton(page, 'Words')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => history.go(2));
  await expect(page).toHaveURL(b);
  await expect(page.locator(`[data-question="${qb}"]`)).toBeVisible();
  await expect(field(page)).toHaveValue('가');
  // B's audio stops when history moves to A.
  await typeRight(page);
  expect((await speaking(page)).length).toBeGreaterThan(0);
  await page.evaluate(() => history.go(-2));
  await expect(page.locator('[data-question="mul-1"]')).toBeVisible();
  expect(await speaking(page)).toEqual([]);
  // One step at a time, through Home.
  await page.goForward();
  await heading(page, 'Korvoca');
  await page.goForward();
  await expect(page).toHaveURL(b);
  await heading(page, 'Correct');
  await page.goBack();
  await heading(page, 'Korvoca');
  await page.goBack();
  await expect(page).toHaveURL(a);
  await expect(page.locator('[data-question="mul-1"]')).toBeVisible();
});

test('End session on the free-limit screen asks first', async ({ page, context }) => {
  await page.goto('/profile');
  await page.getByLabel('Level').selectOption('advanced');
  await page.getByLabel('Input method').selectOption('typing');
  await page.getByLabel('Plan').selectOption('paid');
  await moreWords(page);
  await expect.poll(() => savedSetting(page, 'dailyGoal')).toBe(10); // the control moves at once; wait until it is stored
  await start(page);
  for (let i = 0; i < 5; i++) {
    const id = await typeRight(page);
    if (i < 4) await continueFrom(page, id);
  }
  const other = await context.newPage();
  await other.goto('/profile');
  await other.getByLabel('Plan').selectOption('free');
  await choose(page, 'Continue');
  await expect(page.getByRole('alert')).toContainText('5 free words');
  page.once('dialog', (d) => d.dismiss());
  await endSession(page);
  await expect(page.getByRole('alert')).toContainText('5 free words');
  await other.goto('/');
  await expect(other.getByRole('button', { name: /Continue (study|session)/ })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await endSession(page);
  await heading(page, 'Session ended');
  await expect(page.getByText('You finished 5 of 10 words.')).toBeVisible();
  await other.reload();
  await expect(other.getByRole('button', { name: /Continue (study|session)/ })).toHaveCount(0);
  await expect(other.getByText('Free words used today: 5/5')).toBeVisible();
});

test('using up every word meets the goal at the last answer, before Continue', async ({ page }) => {
  await page.goto('/profile');
  await page.getByLabel('Input method').selectOption('typing');
  await expect.poll(() => savedSetting(page, 'inputMode')).toBe('typing'); // leaving before the save starts in Words
  await start(page);
  for (let i = 0; i < 4; i++) {
    const id = await typeRight(page);
    if (i < 3) await continueFrom(page, id);
  }
  await page.reload();
  await heading(page, 'Correct');
  await page.goto('/');
  await expect(page.getByTestId('today')).toHaveText('4/5');
  await expect(page.getByText('Daily goal reached.')).toBeVisible();
  await page.getByRole('button', { name: /Continue (study|session)/ }).click();
  await choose(page, 'Continue');
  await heading(page, 'Session complete');
});

test('Home shows the goal that applies today', async ({ page }) => {
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  await page.getByRole('link', { name: 'Pause' }).click();
  await setGoal(page, 1);
  await page.goto('/');
  await expect(page.getByTestId('today')).toHaveText('1/5'); // the open session's goal
  await expect(page.getByText('Daily goal reached.')).toHaveCount(0);
  await page.getByRole('button', { name: /Continue (study|session)/ }).click();
  page.once('dialog', (d) => d.accept());
  await endSession(page);
  await heading(page, 'Session ended');
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/1'); // no open session: the setting applies
  await expect(page.getByText('Daily goal reached.')).toBeVisible();
  // Raising the goal later keeps the day met, at the goal it was met with.
  await setGoal(page, 5);
  await page.goto('/');
  await expect(page.getByTestId('today')).toHaveText('1/1');
  await expect(page.getByText(/finished every word/)).toHaveCount(0);
});

test('an ended session never autoplays when opened again', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  page.once('dialog', (d) => d.accept());
  await endSession(page);
  await heading(page, 'Session ended');
  await page.reload();
  await heading(page, 'Session ended');
  expect(await spoken(page)).toEqual([]);
});

test('leaving the page (pagehide) cancels audio', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  expect((await speaking(page)).length).toBeGreaterThan(0);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  expect(await speaking(page)).toEqual([]);
});

test('two tabs starting at once share one session and one charge', async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto('/');
  await other.goto('/');
  await expect(startButton(page)).toBeVisible();
  await expect(startButton(other)).toBeVisible();
  // Clicked in the same instant: a Playwright click would wait for the other tab's Home to refresh first.
  const press = () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent!.startsWith('Start study'))!.click();
  await Promise.all([page.evaluate(press), other.evaluate(press)]);
  await expect(page).toHaveURL(/\/study\//);
  await expect(other).toHaveURL(/\/study\//);
  expect(page.url()).toBe(other.url());
  const home = await context.newPage();
  await home.goto('/');
  await expect(home.getByRole('button', { name: /Continue (study|session)/ })).toHaveCount(1);
  await expect(home.getByText('Free words used today: 1/5')).toBeVisible();
});

// ---- Phase 3.2 F1: every hint is shown only once it is on record ----
/** Notes whether any hint ever reached the screen: the used-hints list, or fewer cards. */
const watchHints = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { hintSeen: boolean; minTiles: number };
    w.hintSeen = false;
    w.minTiles = Infinity;
    (w as { answerSeen?: boolean }).answerSeen = false;
    new MutationObserver(() => {
      const said = document.querySelector('[aria-label="Used hints"]')?.textContent?.trim();
      if (said) w.hintSeen = true;
      (w as { answerSeen?: boolean }).answerSeen ||= Boolean(said?.includes('Answer:'));
      const tiles = document.querySelectorAll('[data-testid="tile"]').length;
      if (tiles) w.minTiles = Math.min(w.minTiles, tiles);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
const hintTrace = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { hintSeen: boolean; minTiles: number };
    return { hintSeen: w.hintSeen, minTiles: w.minTiles };
  });
/** The open question's hints and input method, and the preferred method, read straight from IndexedDB. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ hints: string[]; mode: string | undefined; preferred: string | undefined }>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(['sessions', 'settings']);
          const sessions = tx.objectStore('sessions').getAll();
          const settings = tx.objectStore('settings').get('me');
          tx.oncomplete = () => {
            type Row = { status: string; current: { hints: string[]; inputMode: string } | null };
            const active = (sessions.result as Row[]).find((s) => s.status === 'active');
            open.result.close();
            resolve({
              hints: active?.current?.hints ?? [],
              mode: active?.current?.inputMode,
              preferred: (settings.result as { inputMode?: string } | undefined)?.inputMode,
            });
          };
        };
      }),
  );
const storedHints = async (page: Page) => (await stored(page)).hints;

/** Input method, question, and whether a hint was already taken (so the button reads "Show answer"). */
const HINT_CASES = [
  ['initials', 'Syllables', 'mul-1', false],
  ['first syllable', 'Syllables', 'hakgyo-1', false],
  ['remove cards', 'Words', 'mul-1', false],
  ['show answer', 'Syllables', 'mul-1', true],
] as const;

for (const [name, method, questionId, hinted] of HINT_CASES) {
  for (const failure of ['stale tab', 'failed save'] as const) {
    test(`an unrecorded hint is never shown: ${name}, ${failure}`, async ({ page, context }) => {
      await watchHints(page);
      await start(page);
      if (questionId === 'hakgyo-1') {
        await choose(page, '물');
        await choose(page, 'Continue');
      }
      await expect(page.locator(`[data-question="${questionId}"]`)).toBeVisible();
      if (method === 'Syllables') {
        await modeButton(page, 'Build').click();
        await modeButton(page, 'Syllables').click();
      }
      const inputMode = method === 'Words' ? 'wordCard' : 'syllableCard';
      // Both saves of the mode change are done before anything is made to fail.
      await expect.poll(async () => (await stored(page)).mode).toBe(inputMode);
      await expect.poll(async () => (await stored(page)).preferred).toBe(inputMode);
      if (hinted) {
        await choose(page, 'Hint');
        await expect(page.getByTestId('blank')).toHaveText('ㅁ');
        // What counts from here is whether the answer ever shows, not the clue already on record.
        await page.evaluate(() => Object.assign(window, { hintSeen: false }));
      }
      const tiles = method === 'Words' ? await page.locator('.grid-cols-2 > button').count() : await page.getByTestId('tile').count();
      if (failure === 'stale tab') {
        const other = await context.newPage();
        await other.goto(page.url());
        await choose(other, hinted ? 'Show answer' : 'Hint');
        await expect.poll(async () => (await storedHints(other)).length).toBe(hinted ? 2 : 1); // saved there first
      } else {
        await page.evaluate(() => {
          IDBObjectStore.prototype.put = () => {
            throw new DOMException('Injected failure', 'UnknownError');
          };
        });
      }
      await choose(page, hinted ? 'Show answer' : 'Hint');
      await expect(page.getByRole('alert')).toContainText(failure === 'stale tab' ? 'another tab' : 'could not be saved');
      const trace = await hintTrace(page);
      // The clue recorded earlier may be re-rendered, but "Answer:" must never appear.
      if (hinted) expect(await page.evaluate(() => (window as unknown as { answerSeen: boolean }).answerSeen)).toBe(false);
      else expect(trace.hintSeen).toBe(false);
      if (method === 'Syllables') expect(trace.minTiles).toBe(tiles);
      else expect(tiles).toBe(4);
    });
  }
}

// ---- Phase 4 fix: removed cards shown in another method are on record before they are on screen (R-29) ----
const removalViews = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown[]>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('sessions').objectStore('sessions').getAll();
          all.onsuccess = () => {
            open.result.close();
            const active = (all.result as { status: string; current: { removalViews?: unknown[] } | null }[]).find((s) => s.status === 'active');
            resolve(active?.current?.removalViews ?? []);
          };
        };
      }),
  );

for (const failure of [false, true]) {
  test(`switching methods after removing wrong cards ${failure ? 'is not shown if it cannot be saved' : 'is recorded, then shown'}`, async ({ page }) => {
    await watchHints(page);
    await start(page);
    await modeButton(page, 'Words').click();
    await choose(page, 'Hint');
    await expect.poll(() => storedHints(page)).toEqual(['removeCards']);
    if (failure) {
      await page.evaluate(() => {
        IDBObjectStore.prototype.put = () => {
          throw new DOMException('Injected failure', 'UnknownError');
        };
      });
    }
    await modeButton(page, 'Build').click();
    if (failure) {
      await expect(page.getByRole('alert')).toContainText('could not be saved');
      expect((await hintTrace(page)).minTiles).toBe(Infinity); // the one card left (물) never reached the screen
    } else {
      await expect(page.getByTestId('tile')).toHaveCount(1);
      expect(await removalViews(page)).toEqual([{ at: expect.any(Number), mode: 'syllableCard', syllableCount: true }]);
    }
  });
}

test('a quick double click on a hint records it once and does not reveal the answer', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Hint', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeEnabled();
  await expect.poll(() => storedHints(page)).toEqual(['removeCards']);
  await expect(page.getByTestId('blank')).not.toHaveText('물');
});

// ---- Phase 3 final: a held Enter must not spend correction tries ----
test('holding Enter after a wrong answer does not resubmit it; a deliberate Enter still does', async ({ page }) => {
  await start(page);
  await modeButton(page, 'Type').click();
  await field(page).fill('무'); // close to 물: a correction is offered
  await page.keyboard.down('Enter');
  await expect(page.getByRole('status')).toContainText('Tries left: 2');
  // The key stays down: the browser keeps sending auto-repeated Enter.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(50);
  }
  await page.keyboard.up('Enter');
  await expect(page.getByRole('status')).toContainText('Tries left: 2');
  await expect(page.getByRole('heading', { name: 'Not this time' })).toHaveCount(0);
  // A new press, even of the same answer, is a deliberate try.
  await field(page).press('Enter');
  await expect(page.getByRole('status')).toContainText('Tries left: 1');
  // A corrected answer submits normally.
  await field(page).fill('물');
  await field(page).press('Enter');
  await heading(page, 'Correct');
});
