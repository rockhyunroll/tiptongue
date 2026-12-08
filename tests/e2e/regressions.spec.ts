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
    revealed: boolean;
  }
}
/** Notes whether the answer to the first question (물) was ever on screen as a hint. */
const watchReveal = (page: Page) =>
  page.addInitScript(() => {
    window.revealed = false;
    new MutationObserver(() => {
      if (document.body?.innerText.includes('Answer: 물')) window.revealed = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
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

const startButton = (page: Page) => page.getByRole('button', { name: 'Start today’s study' });
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const choose = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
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
  await other.getByLabel(/Daily goal/).selectOption('10');
  await other.getByLabel('Level').selectOption('advanced');
  // The old study tab still holds the earlier settings and changes only the input method.
  await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Type' }).click();
  await expect(page.getByLabel('Your answer in Korean')).toBeVisible();
  await other.reload();
  await expect(other.getByLabel('Plan')).toHaveValue('paid');
  await expect(other.getByLabel(/Daily goal/)).toHaveValue('10');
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

test('hearing the answer as a hint never counts as a clean answer, even after reload', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  await page.getByText('Hints (the word will come back)').click();
  await choose(page, 'Listen');
  // Phase 3.2: the answer plays only once the hint is saved, so wait for it.
  await expect.poll(() => spoken(page)).toEqual(['물']);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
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
  await expect(page.getByRole('button', { name: /Resume session from 2026-12-03/ })).toBeVisible();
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
  await expect(page.getByRole('button', { name: /Resume/ })).toBeVisible();
});

test('a mode change cancels hint audio, and autoplay can be turned off', async ({ page }) => {
  await fakeSpeech(page);
  await page.goto('/profile');
  await page.getByLabel('Play audio on the result screen').uncheck();
  await start(page);
  await page.getByText('Hints (the word will come back)').click();
  await choose(page, 'Listen');
  await expect.poll(() => speaking(page)).toEqual(['물']); // Phase 3.2: plays once the hint is saved
  await page.getByRole('button', { name: 'Build', exact: true }).click();
  await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Syllables' }).click();
  expect(await speaking(page)).toEqual([]);
  await page.getByTestId('tile').getByText('물', { exact: true }).click();
  await heading(page, 'Correct, with a hint');
  expect(await spoken(page)).toEqual(['물']);
  await choose(page, 'Play sentence');
  expect(await speaking(page)).toEqual([SENTENCE]);
});

for (const mode of ['Syllables', 'Jamo'] as const) {
  test(`removing wrong cards leaves only the answer cards (${mode})`, async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Build', exact: true }).click();
    await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: mode }).click();
    const parts = mode === 'Syllables' ? ['물'] : ['ㅁ', 'ㅜ', 'ㄹ'];
    expect(await page.getByTestId('tile').count()).toBeGreaterThan(parts.length);
    await page.getByText('Hints (the word will come back)').click();
    await choose(page, 'Remove wrong cards');
    await expect(page.getByTestId('tile')).toHaveCount(parts.length);
    expect((await page.getByTestId('tile').allTextContents()).sort()).toEqual([...parts].sort());
    for (const part of parts) await page.getByTestId('tile').getByText(part, { exact: true }).click();
    await heading(page, 'Correct, with a hint');
  });
}

test('End session asks first, keeps finished words and allows a new session', async ({ page }) => {
  await start(page);
  await choose(page, '물');
  await choose(page, 'Continue');
  await expect(page.locator('[data-question="hakgyo-1"]')).toBeVisible();
  page.once('dialog', (d) => d.dismiss());
  await choose(page, 'End session');
  await expect(page.locator('[data-question="hakgyo-1"]')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await choose(page, 'End session');
  await heading(page, 'Session ended');
  await expect(page.getByText('You finished 1 of 4 words.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/5');
  await expect(page.getByText('Free words used today: 2/5')).toBeVisible();
  await expect(page.getByRole('button', { name: /Resume/ })).toHaveCount(0);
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
  await page.getByLabel(/Daily goal/).selectOption('1');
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
  await page.getByLabel(/Daily goal/).selectOption('10');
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
  await choose(page, 'End session');
  await expect(page.getByRole('alert')).toContainText('5 free words');
  await other.goto('/');
  await expect(other.getByRole('button', { name: /Resume/ })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await choose(page, 'End session');
  await heading(page, 'Session ended');
  await expect(page.getByText('You finished 5 of 10 words.')).toBeVisible();
  await other.reload();
  await expect(other.getByRole('button', { name: /Resume/ })).toHaveCount(0);
  await expect(other.getByText('Free words used today: 5/5')).toBeVisible();
});

for (const hint of ['Listen', 'Show answer'] as const) {
  test(`a hint from a stale tab neither plays nor shows the answer (${hint})`, async ({ page, context }) => {
    await fakeSpeech(page);
    await watchReveal(page);
    await start(page);
    const other = await context.newPage();
    await other.goto(page.url());
    await choose(other, '물');
    await heading(other, 'Correct'); // shown only after the other tab's answer is saved
    await page.getByText('Hints (the word will come back)').click();
    await choose(page, hint);
    await expect(page.getByRole('alert')).toContainText('another tab');
    expect(await spoken(page)).toEqual([]);
    expect(await page.evaluate(() => window.revealed)).toBe(false);
  });
}

test('using up every word meets the goal at the last answer, before Continue', async ({ page }) => {
  await page.goto('/profile');
  await page.getByLabel('Input method').selectOption('typing');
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
  await page.getByRole('button', { name: /Resume/ }).click();
  await choose(page, 'Continue');
  await heading(page, 'Session complete');
});

test('Home shows the goal that applies today', async ({ page }) => {
  await start(page);
  await choose(page, '물');
  await heading(page, 'Correct');
  await page.getByRole('link', { name: 'Pause' }).click();
  await page.goto('/profile');
  await page.getByLabel(/Daily goal/).selectOption('1');
  await page.goto('/');
  await expect(page.getByTestId('today')).toHaveText('1/5'); // the open session's goal
  await expect(page.getByText('Daily goal reached.')).toHaveCount(0);
  await page.getByRole('button', { name: /Resume/ }).click();
  page.once('dialog', (d) => d.accept());
  await choose(page, 'End session');
  await heading(page, 'Session ended');
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText('1/1'); // no open session: the setting applies
  await expect(page.getByText('Daily goal reached.')).toBeVisible();
  // Raising the goal later keeps the day met, at the goal it was met with.
  await page.goto('/profile');
  await page.getByLabel(/Daily goal/).selectOption('5');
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
  await choose(page, 'End session');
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
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Start today’s study')!.click();
  await Promise.all([page.evaluate(press), other.evaluate(press)]);
  await expect(page).toHaveURL(/\/study\//);
  await expect(other).toHaveURL(/\/study\//);
  expect(page.url()).toBe(other.url());
  const home = await context.newPage();
  await home.goto('/');
  await expect(home.getByRole('button', { name: /Resume/ })).toHaveCount(1);
  await expect(home.getByText('Free words used today: 1/5')).toBeVisible();
});

// ---- Phase 3.2 F1: every hint is shown only once it is on record ----
/** Notes whether any hint ever reached the screen: the used-hints list, or fewer cards. */
const watchHints = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { hintSeen: boolean; minTiles: number };
    w.hintSeen = false;
    w.minTiles = Infinity;
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Used hints"]')?.textContent?.trim()) w.hintSeen = true;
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

const HINT_CASES = [
  ['Meaning', 'mul-1'],
  ['Initial consonants', 'mul-1'],
  ['Reveal a syllable', 'hakgyo-1'],
  ['Listen', 'mul-1'],
  ['Remove wrong cards', 'mul-1'],
  ['Show answer', 'mul-1'],
] as const;

for (const [hint, questionId] of HINT_CASES) {
  for (const failure of ['stale tab', 'failed save'] as const) {
    test(`an unrecorded hint is never shown or played: ${hint}, ${failure}`, async ({ page, context }) => {
      await fakeSpeech(page);
      await watchHints(page);
      await start(page);
      if (questionId === 'hakgyo-1') {
        await choose(page, '물');
        await choose(page, 'Continue');
      }
      await expect(page.locator(`[data-question="${questionId}"]`)).toBeVisible();
      await modeButton(page, 'Build').click();
      await modeButton(page, 'Syllables').click();
      const tiles = await page.getByTestId('tile').count();
      // Both saves of the mode change are done before anything is made to fail.
      await expect.poll(() => stored(page)).toEqual({ hints: [], mode: 'syllableCard', preferred: 'syllableCard' });
      if (failure === 'stale tab') {
        const other = await context.newPage();
        await other.goto(page.url());
        await other.getByText('Hints (the word will come back)').click();
        await other.getByRole('button', { name: 'Meaning', exact: true }).click();
        await expect(other.getByText(/^Meaning:/)).toBeVisible(); // saved there first
      } else {
        await page.evaluate(() => {
          IDBObjectStore.prototype.put = () => {
            throw new DOMException('Injected failure', 'UnknownError');
          };
        });
      }
      const heard = (await spoken(page)).length; // earlier result-screen audio does not count
      await page.getByText('Hints (the word will come back)').click();
      await choose(page, hint);
      await expect(page.getByRole('alert')).toContainText(failure === 'stale tab' ? 'another tab' : 'could not be saved');
      expect((await spoken(page)).slice(heard)).toEqual([]);
      expect(await hintTrace(page)).toEqual({ hintSeen: false, minTiles: tiles });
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
    await page.getByText('Hints (the word will come back)').click();
    await choose(page, 'Remove wrong cards');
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

test('a quick double click on a hint records and plays it once', async ({ page }) => {
  await fakeSpeech(page);
  await start(page);
  await page.getByText('Hints (the word will come back)').click();
  await page.getByRole('button', { name: 'Listen', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  await expect.poll(() => storedHints(page)).toEqual(['audio']);
  expect(await spoken(page)).toEqual(['물']);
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
