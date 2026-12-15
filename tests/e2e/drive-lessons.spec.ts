import { expect, test, type Page } from '@playwright/test';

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
  await page.goto('/');
  await page.getByRole('button', { name: /Korean on the road · V’s Drive Vlog/ }).click();
  await expect(page).toHaveURL(/\/study\//);
  await expect(page.getByTestId('lesson-title')).toContainText('From the video');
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
