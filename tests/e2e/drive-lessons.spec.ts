import { expect, test, type Locator, type Page } from '@playwright/test';

// The video lesson "Korean on the road · V’s Drive Vlog" (D-062), only in the VITE_VIDEOS=1 build.
// The YouTube player API is faked: this checks what the app asks the player to do, not what is heard.
const FAKE_API = `window.YT = { Player: function (el, o) {
  let base = 0, since = null; window.__calls = window.__calls || [];
  const now = () => base + (since === null ? 0 : (performance.now() - since) / 1000);
  this.seekTo = (t) => { window.__calls.push(['seekTo', t]); base = t; if (since !== null) since = performance.now(); };
  this.playVideo = () => { window.__calls.push(['play']); since = performance.now(); setTimeout(() => o.events.onStateChange({ data: 1 }), 30); };
  this.pauseVideo = () => { base = now(); since = null; window.__calls.push(['pause', +base.toFixed(2)]); o.events.onStateChange({ data: 2 }); };
  this.getCurrentTime = now; this.getPlaybackRate = () => 1; this.destroy = () => {};
  setTimeout(() => o.events.onReady(), 0);
} }; window.onYouTubeIframeAPIReady();`;

const field = (page: Page) => page.getByLabel('Your answer in Korean');
const check = (page: Page) => page.getByRole('button', { name: 'Check' });
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: unknown[] }).__calls ?? []);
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

test.beforeEach(async ({ page }) => {
  await page.route('https://www.youtube.com/embed/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_API }));
});

test('listen to the original on request, fill the blank, then use it in a new sentence; a reload resumes the practice', async ({ page }) => {
  // D-064: the lesson is on the Videos tab, not on Home.
  await page.goto('/');
  await expect(page.getByRole('button', { name: /K-pop Fan Korean/ })).toBeVisible();
  await expect(page.getByText(/V’s Drive Vlog/)).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Videos' }).click();
  await page.getByRole('button', { name: /Korean on the road · V’s Drive Vlog/ }).click();
  await expect(page).toHaveURL(/\/study\//);
  await expect(page.getByTestId('lesson-title')).toHaveText('Korean on the road · V’s Drive Vlog');
  const frame = page.locator('iframe[title="YouTube video player"]');
  await expect(frame).toHaveAttribute('src', /\/embed\/idcJbsGekhw\?.*start=45/);
  await expect(page.getByText("I haven't decided on a destination yet.")).toBeVisible();

  // Nothing plays until the learner asks; each press plays the same range again and stops at its end.
  await page.waitForTimeout(300);
  expect(await calls(page)).toEqual([]);
  const listen = page.getByRole('button', { name: 'Listen to the original' });
  await listen.click();
  await expect.poll(() => calls(page)).toContainEqual(['pause', expect.any(Number)]);
  await listen.click();
  await expect.poll(async () => (await calls(page)).filter((c) => (c as string[])[0] === 'seekTo')).toEqual([
    ['seekTo', 45.02],
    ['seekTo', 45.02],
  ]);
  const stops = (await calls(page)).filter((c) => (c as string[])[0] === 'pause').map((c) => (c as number[])[1]!);
  expect(stops[0]).toBeGreaterThanOrEqual(46.48);
  expect(stops[0]).toBeLessThan(46.8);

  await field(page).fill('정했어요');
  await check(page).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  // The same expression in a new sentence, typed, without the video; a reload comes back here, charged once.
  await expect(page.getByTestId('lesson-title')).toContainText('Now use it in a new situation (practice)');
  await expect(frame).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("I haven't decided on what to have for dinner yet.")).toBeVisible();
  expect(await counted(page)).toEqual(['vdrive-jeonghada']);
  await field(page).fill('정했어요');
  await check(page).click();
  await expect(page.getByText('Practice: this answer does not change the review date.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  // Second expression: its own range; the practice accepts 가보자 as well as 가 보자.
  await expect(frame).toHaveAttribute('src', /start=67/);
  await field(page).fill('가보자');
  await check(page).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await field(page).fill('가보자');
  await check(page).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(frame).toHaveAttribute('src', /start=89/);
  await field(page).fill('밖에');
  await check(page).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await field(page).fill('밖에');
  await check(page).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  await expect(page.getByText('You completed 3 expressions.')).toBeVisible();
  expect(await counted(page)).toEqual(['vdrive-jeonghada', 'vdrive-ga-boda', 'vdrive-bakke']);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByTestId('today')).toHaveText(/^3\//);
});

// D-063: on a 390×844 phone, listening, choosing a method, answering and submitting all happen without scrolling.
test.describe('one screen from listening to submitting', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  // Wholly on the first screen, with the page still at the top.
  const inView = async (page: Page, name: string, target: Locator) => {
    await expect(target, `${name} is on the first screen`).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY), `${name}: the page was not scrolled`).toBe(0);
  };
  for (const [mode, answerIt] of [
    ['Type', async (page: Page) => {
      await inView(page, 'blank', page.getByLabel('Your answer in Korean'));
      await page.getByLabel('Your answer in Korean').tap();
      await page.keyboard.type('정했어요');
      await page.getByRole('button', { name: 'Check' }).tap();
    }],
    ['Words', async (page: Page) => {
      for (const b of await page.getByRole('button', { name: /^(정했어요|갔어요|샀어요|먹었어요)$/ }).all()) await inView(page, 'word card', b);
      await page.getByRole('button', { name: '정했어요', exact: true }).tap();
    }],
    ['Build', async (page: Page) => {
      for (const t of await page.getByTestId('tile').all()) await inView(page, 'tile', t);
      for (const s of ['정', '했', '어', '요']) await page.getByTestId('tile').getByText(s, { exact: true }).tap();
    }],
  ] as const) {
    test(`${mode}`, async ({ page }) => {
      await page.goto('/clips');
      await page.getByRole('button', { name: /V’s Drive Vlog/ }).click();
      await expect(page.getByLabel('Your answer in Korean').or(page.getByRole('button', { name: 'Listen to the original' })).first()).toBeVisible();
      // The keyboard is not opened for the learner: nothing is focused until they tap the blank.
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');
      const listen = page.getByRole('button', { name: 'Listen to the original' });
      await inView(page, 'Listen', listen);
      await listen.tap();
      await expect.poll(() => calls(page)).toContainEqual(['pause', expect.any(Number)]);
      const tabs = page.getByRole('group', { name: 'Input method' });
      await inView(page, 'input methods', tabs);
      if (mode !== 'Type') await tabs.getByRole('button', { name: mode, exact: true }).tap();
      await answerIt(page);
      await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
    });
  }

  test('with the keyboard open, the sentence, the answer and Check stay in view', async ({ page }) => {
    await page.goto('/clips');
    await page.getByRole('button', { name: /V’s Drive Vlog/ }).click();
    await page.getByLabel('Your answer in Korean').tap();
    // Emulation: the keyboard is stood in for by a shorter visible area (a real keyboard was not used here).
    await page.setViewportSize({ width: 390, height: 500 });
    // The page scrolls up (the video may leave the screen) until the sentence, the answer and Check all show.
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await expect(page.locator('.study-card')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Check' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel('Your answer in Korean')).toBeFocused();
    await page.keyboard.type('정했어요');
    await page.getByRole('button', { name: 'Check' }).tap();
    await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
  });
});
