import { expect, test, type Page } from '@playwright/test';

// Prepared video lessons (D-056): shipped with the app, so they must work on a first visit with no transcript server.
test.use({ storageState: { cookies: [], origins: [] } });

const FAKE_API = `window.YT = { Player: function (el, o) {
  let base = 0, since = null; window.__calls = [];
  const now = () => base + (since === null ? 0 : (performance.now() - since) / 1000);
  this.seekTo = (t) => { window.__calls.push(['seekTo', t]); base = t; if (since !== null) since = performance.now(); };
  this.playVideo = () => { window.__calls.push(['play']); since = performance.now(); setTimeout(() => o.events.onStateChange({ data: 1 }), 30); };
  this.pauseVideo = () => { base = now(); since = null; window.__paused = base; o.events.onStateChange({ data: 2 }); };
  this.getCurrentTime = now; this.getPlaybackRate = () => 1; this.destroy = () => {};
  window.__error = (code) => o.events.onError({ data: code });
  setTimeout(() => o.events.onReady(), 0);
} }; window.onYouTubeIframeAPIReady();`;

async function offline(page: Page) {
  const server: string[] = [];
  await page.route('http://localhost:8787/**', (r) => (server.push(r.request().url()), r.abort('connectionrefused')));
  await page.route('https://www.youtube.com/embed/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_API }));
  return server;
}

const outsideChoices = (page: Page) =>
  page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[aria-label="Choices"]').forEach((e) => e.remove());
    return clone.innerText;
  });

test('a first-time visitor opens the prepared lesson from a watch link with no server, listens, answers and moves on', async ({ page }) => {
  const server = await offline(page);
  await page.goto('/clips');
  await page.getByLabel('YouTube video link').fill('https://www.youtube.com/watch?v=mg_qLZcGPFk&feature=share');
  await page.getByRole('button', { name: 'Open lesson' }).click();
  await expect(page).toHaveURL(/\/lessons\/mg_qLZcGPFk$/);
  await expect(page.getByText('made in advance, not analysed live')).toBeVisible();
  await expect(page.getByTestId('position')).toHaveText('1 / 3');

  // The answer is nowhere on screen except among the choices.
  // The study screen's card: the Korean with its blank (one slot per syllable), then the English.
  await expect(page.getByTestId('blank')).toHaveText('○○○');
  await expect(page.getByTestId('lesson-sentence')).toContainText("In court, too, you have to read the judge's mood carefully.");
  expect(await outsideChoices(page)).not.toContain('눈치를');

  // The first sentence plays by itself once the player is ready, through the player API, and stops at its end.
  const paused = () => page.evaluate(() => (window as unknown as { __paused?: number }).__paused);
  const calls = () => page.evaluate(() => (window as unknown as { __calls: unknown[] }).__calls);
  await expect.poll(paused, { timeout: 8000 }).toBeGreaterThan(1.62);
  expect(await paused()).toBeLessThan(1.72); // the next phrase starts at ~1.75 s
  expect(await calls()).toEqual([['seekTo', 0], ['play']]);
  // Listen plays it again.
  await page.getByRole('button', { name: '▶ Listen to this sentence' }).click();
  await expect.poll(calls).toEqual([['seekTo', 0], ['play'], ['seekTo', 0], ['play']]);

  const choices = page.getByRole('group', { name: 'Choices' });
  await choices.getByRole('button', { name: '기분을' }).click();
  await expect(page.getByRole('status')).toContainText('Not what was said');
  expect(await outsideChoices(page)).not.toContain('눈치를');
  await choices.getByRole('button', { name: '눈치를' }).click();
  await expect(page.getByRole('status')).toContainText('Correct!');
  await expect(page.getByTestId('lesson-sentence')).toContainText('법정도 판사님 눈치를 잘 봐야 돼요.');

  await page.getByRole('button', { name: 'Next sentence ›' }).click();
  await expect(page.getByTestId('position')).toHaveText('2 / 3');
  await expect.poll(calls).toContainEqual(['seekTo', 20.05]); // the next sentence plays by itself too
  expect(await outsideChoices(page)).not.toContain('여쭤봐도');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByRole('status')).toContainText('The answer is 여쭤봐도.');
  await expect(page.getByRole('group', { name: 'Choices' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next sentence ›' }).click();
  await page.getByRole('group', { name: 'Choices' }).getByRole('button', { name: '높죠' }).click();
  await page.getByRole('button', { name: 'Next sentence ›' }).click();
  await expect(page.getByText('You finished all 3 sentences.')).toBeVisible();

  // The second Listen used the API too: still no reload of the embed.
  expect(server).toEqual([]);
});

test('other forms of the link open the same lesson; unsupported and non-YouTube links are told apart', async ({ page }) => {
  await offline(page);
  for (const link of ['https://youtu.be/mg_qLZcGPFk?si=x', 'https://m.youtube.com/shorts/mg_qLZcGPFk']) {
    await page.goto('/clips');
    await page.getByLabel('YouTube video link').fill(link);
    await page.getByRole('button', { name: 'Open lesson' }).click();
    await expect(page).toHaveURL(/\/lessons\/mg_qLZcGPFk$/);
  }
  await page.goto('/clips');
  await page.getByLabel('YouTube video link').fill('https://www.youtube.com/shorts/KrTt0B_3xrk');
  await page.getByRole('button', { name: 'Open lesson' }).click();
  await expect(page.getByRole('alert')).toHaveText('This video is not supported yet. Try one of the prepared videos below.');
  await page.getByLabel('YouTube video link').fill('https://evil.example/youtube.com/shorts/mg_qLZcGPFk');
  await page.getByRole('button', { name: 'Open lesson' }).click();
  await expect(page.getByRole('alert')).toHaveText('That does not look like a YouTube video link.');
  await expect(page).toHaveURL(/\/clips$/);
  await page.goto('/lessons/KrTt0B_3xrk');
  await expect(page.getByRole('alert')).toContainText('not supported yet');
});

test('the prepared link can be copied, a player error is explained, and saved Shorts and study data are untouched', async ({ page, context, browserName }) => {
  await offline(page);
  await page.goto('/clips');
  const before = await page.evaluate(
    () =>
      new Promise((ok) => {
        const o = indexedDB.open('korvoca');
        o.onsuccess = () => ok(Array.from(o.result.objectStoreNames));
      }),
  );
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('list', { name: 'Prepared videos' }).getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://www.youtube.com/shorts/mg_qLZcGPFk');

  await page.goto('/lessons/mg_qLZcGPFk');
  await expect.poll(() => page.evaluate(() => '__error' in window)).toBe(true);
  await page.evaluate(() => (window as unknown as { __error: (c: number) => void }).__error(150));
  await expect(page.getByRole('alert')).toContainText('its owner does not allow playing it in other apps');
  await page.getByRole('group', { name: 'Choices' }).getByRole('button', { name: '눈치를' }).click();
  await expect(page.getByRole('status')).toContainText('Correct!');

  // Lessons write nothing: no clip is stored for the lesson video.
  const clips = await page.evaluate(
    () =>
      new Promise((ok) => {
        const o = indexedDB.open('korvoca');
        o.onsuccess = () => {
          const r = o.result.transaction('clips').objectStore('clips').getAll();
          r.onsuccess = () => ok(r.result.length);
        };
      }),
  );
  expect(before).toContain('clips');
  expect(clips).toBe(0);
});

test('the lesson fits a 320 px phone and its main buttons are reachable', async ({ page }) => {
  await offline(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/lessons/mg_qLZcGPFk');
  for (const name of ['▶ Listen to this sentence', '눈치를', 'Show answer']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();
  }
  const box = await page.getByRole('button', { name: 'Show answer' }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
