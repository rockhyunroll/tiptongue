import { expect, test, type Page } from '@playwright/test';

// The transcript server is stubbed here; a real run is recorded in docs/16_SHORTS.md.
const SERVER = 'http://localhost:8787';
const LINK = 'https://youtube.com/shorts/mg_qLZcGPFk?si=x';

async function stub(page: Page, job: () => object, post: object | null = { jobId: 'j1', status: 'queued' }) {
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.route(`${SERVER}/jobs`, (r) => (post ? r.fulfill({ status: 202, json: post }) : r.abort('connectionrefused')));
  await page.route(`${SERVER}/jobs/j1`, (r) => r.fulfill({ json: job() }));
}

test('link → preparing → transcript → pick words → blank → check; kept after reopening', async ({ page }) => {
  let job: object = { status: 'processing', stage: 'transcribing' };
  await stub(page, () => job);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Videos' }).click();

  await page.getByLabel('YouTube Shorts link').fill('https://www.youtube.com/watch?v=x');
  await page.getByRole('button', { name: 'Make study material' }).click();
  await expect(page.getByRole('alert')).toContainText('Only YouTube Shorts links');

  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Make study material' }).click();
  await expect(page.getByTestId('clip-status')).toContainText('Writing the transcript');
  await expect(page.locator('iframe[title="YouTube video player"]')).toHaveAttribute('src', /youtube\.com\/embed\/mg_qLZcGPFk/);

  job = { status: 'done', elapsedSec: 50, result: { title: '이의 있음!', engine: 'faster-whisper medium', segments: [{ start: 22.96, end: 24.52, text: '저는 승소율이 매우 높죠' }] } };
  await expect(page.getByTestId('current-utterance')).toContainText('저는 승소율이 매우 높죠');
  await expect(page.getByTestId('position')).toHaveText('1 / 1');

  await page.getByText('Make a blank from this sentence').click();
  await page.getByRole('group', { name: 'Words in this sentence' }).getByRole('button', { name: '높죠' }).click();
  await page.getByRole('button', { name: 'Make blank' }).click();

  const card = page.getByTestId('clip-blank').filter({ visible: true });
  await card.getByLabel('Answer').fill('높아요');
  await card.getByRole('button', { name: 'Check' }).click();
  await expect(card.getByRole('status')).toContainText('Not quite');
  await card.getByLabel('Answer').fill('높죠');
  await card.getByRole('button', { name: 'Check' }).click();
  await expect(card.getByRole('status')).toHaveText('Correct!');

  await page.reload();
  await expect(page.getByTestId('current-utterance')).toContainText('저는 승소율이 매우 높죠');
  await expect(page.getByTestId('clip-blank').filter({ visible: true }).getByRole('status')).toHaveText('Correct!');
  await page.getByRole('link', { name: '‹ Shorts' }).click();
  await expect(page.getByRole('link', { name: /이의 있음! Ready · 1 blanks/ })).toBeVisible();

  // Word study is untouched.
  await page.goto('/');
  await expect(page.getByTestId('today')).toHaveText('0/5');
});

test('server down, unavailable video and no speech are told apart', async ({ page }) => {
  await stub(page, () => ({}), null);
  await page.goto('/clips');
  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Make study material' }).click();
  await expect(page.getByTestId('clip-status')).toContainText('Could not reach the transcript server');

  for (const [kind, text] of [
    ['video_unavailable', 'The video could not be opened'],
    ['no_speech', 'No speech was found'],
  ] as const) {
    await page.unrouteAll();
    await stub(page, () => ({ status: 'failed', error: { kind, message: 'detail' } }));
    await page.goto('/clips');
    await page.getByLabel('YouTube Shorts link').fill(LINK);
    await page.getByRole('button', { name: 'Make study material' }).click();
    await expect(page.getByTestId('clip-status')).toContainText(text);
  }
});

const player = (page: Page) => page.locator('iframe[title="YouTube video player"]');

test('one utterance at a time under the player; prev/next move the player; transcript and fixes behind a disclosure', async ({ page }) => {
  const segments = [
    { start: 13.6, end: 15.88, text: '그래야 마음이' },
    { start: 15.88, end: 17.84, text: '편하게 들어가거든요' },
    { start: 17.84, end: 19, text: '네 맞아요' },
  ];
  await stub(page, () => ({ status: 'done', elapsedSec: 5, result: { title: 'T', engine: 'e', segments } }));
  await page.goto('/clips');
  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Make study material' }).click();

  // Two pieces read as one sentence; review details are not on the study view.
  const current = page.getByTestId('current-utterance');
  await expect(current).toContainText('그래야 마음이 편하게 들어가거든요');
  await expect(current).not.toContainText('pieces joined');
  await expect(page.getByTestId('position')).toHaveText('1 / 2');
  await expect(page.getByTestId('transcript-editor')).not.toHaveAttribute('open');

  await page.getByRole('button', { name: 'Next ›' }).click();
  await expect(page.getByTestId('position')).toHaveText('2 / 2');
  await expect(current).toContainText('네 맞아요'); // a likely reply is not joined
  await expect(player(page)).toHaveAttribute('src', /start=17$/);
  await expect(page.getByRole('button', { name: 'Next ›' })).toBeDisabled();
  await page.getByRole('button', { name: '‹ Prev' }).click();
  await expect(player(page)).toHaveAttribute('src', /start=13$/);
  await page.getByRole('button', { name: '▶ Play' }).click();
  await expect(player(page)).toHaveAttribute('src', /start=13&end=18&autoplay=1/);

  // A blank in the first piece reads inside the whole sentence.
  await page.getByText('Make a blank from this sentence').click();
  await page.getByRole('group', { name: 'Words in this sentence' }).getByRole('button', { name: '마음이' }).click();
  await page.getByRole('button', { name: 'Make blank' }).click();
  const blank = page.getByTestId('clip-blank').filter({ visible: true });
  await expect(blank).toHaveCount(1);
  await expect(blank.locator('p').first()).toHaveText(/^그래야\s+Answer\s+편하게 들어가거든요$/);

  // The pieces, their times and fixes are in the disclosure.
  await page.getByText('Transcript & fixes').click();
  const groups = page.getByTestId('utterance');
  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toContainText('2 pieces joined · 13.6–17.8s');
  await expect(groups.first().getByRole('button', { name: /^14s그래야 마음이$/ })).toBeVisible();
  await groups.first().getByRole('button', { name: /^16s편하게 들어가거든요$/ }).click();
  await page.getByRole('button', { name: 'Fix text' }).click();
  await page.getByRole('textbox', { name: /Fix this line/ }).fill('편하게 들어가거든요.');
  await page.getByRole('button', { name: 'Save line' }).click();
  await expect(page.getByRole('button', { name: /편하게 들어가거든요\.\s*\(edited\)/ })).toBeVisible();
  await expect(page.getByTestId('utterance-text')).toHaveText(/^그래야\s+편하게 들어가거든요\.$/); // the blank (마음이) stays hidden
  await expect(page.getByTestId('clip-blank').filter({ visible: true }).first()).toContainText('그래야');

  // The position survives a reload.
  await page.getByRole('button', { name: 'Next ›' }).click();
  await page.reload();
  await expect(page.getByTestId('position')).toHaveText('2 / 2');
});

test('a Short saved by the earlier version opens in the new view', async ({ page }) => {
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.goto('/clips');
  // Stored exactly as D-049 saved it.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('korvoca');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('clips', 'readwrite');
          tx.objectStore('clips').put({
            clipId: 'old', videoId: 'mg_qLZcGPFk', createdAt: 1, status: 'ready', jobId: 'j', stage: null, error: null,
            title: '이의 있음!', engine: 'faster-whisper medium', elapsedSec: 51.8,
            lines: [{ start: 22.96, end: 24.52, text: '저는 승소율이 매우 높죠', auto: '저는 승소율이 매우 높죠' }],
            blanks: [{ blankId: 'b', line: 0, from: 3, to: 3, answer: '높죠', tried: '높죠', correct: true }],
          });
          tx.oncomplete = () => (open.result.close(), resolve());
        };
      }),
  );
  await page.goto('/clips/old');
  await expect(page.getByTestId('current-utterance')).toContainText('저는 승소율이 매우 높죠');
  await expect(page.getByTestId('clip-blank').filter({ visible: true }).getByRole('status')).toHaveText('Correct!');
});

test('the Shorts study view fits 320–430 px phones without sideways scrolling', async ({ page }, info) => {
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.goto('/clips');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('korvoca');
        open.onsuccess = () => {
          const tx = open.result.transaction('clips', 'readwrite');
          const lines = ['너무 당당하면은', '실례가 안 된다면 좀 승소율에 대해서 좀 여쭤봐도 될까요?', '저는 승소율이 매우 높죠'].map((text, i) => ({ start: i * 2.13, end: i * 2.13 + 2.13, text, auto: text }));
          tx.objectStore('clips').put({ clipId: 'wide', videoId: 'mg_qLZcGPFk', createdAt: 2, status: 'ready', jobId: 'j', stage: null, error: null, title: '아주 긴 제목이 들어가는 쇼츠 영상 제목 테스트입니다 정말 길어요', engine: 'e', elapsedSec: 1, lines, blanks: [{ blankId: 'b', line: 1, from: 4, to: 4, answer: '대해서', tried: null, correct: null }] });
          tx.oncomplete = () => (open.result.close(), resolve());
        };
      }),
  );
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('/clips/wide');
    await expect(page.getByTestId('current-utterance')).toContainText('여쭤봐도 될까요?');
    await page.getByText('Make a blank from this sentence').click();
    const { scroll, client, player } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      player: document.querySelector('iframe')!.getBoundingClientRect().width,
    }));
    expect(scroll).toBeLessThanOrEqual(client);
    expect(player).toBeGreaterThanOrEqual(200); // YouTube's minimum player size
    for (const name of ['‹ Prev', '▶ Play', 'Next ›']) expect((await page.getByRole('button', { name }).boundingBox())!.height).toBeLessThan(50); // one line
    await page.screenshot({ path: info.outputPath(`shorts-${width}.png`), fullPage: true });
  }
});

const SEGS = [
  { start: 13.6, end: 15.88, text: '그래야 마음이' },
  { start: 15.88, end: 17.84, text: '편하게 들어가거든요' },
  { start: 17.84, end: 19.3, text: '네 맞아요' },
];
async function seed(page: Page, blanks: object[] = []) {
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.goto('/clips');
  await page.evaluate(
    ({ segs, blanks }) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('korvoca');
        open.onsuccess = () => {
          const tx = open.result.transaction('clips', 'readwrite');
          tx.objectStore('clips').put({ clipId: 's', videoId: 'mg_qLZcGPFk', createdAt: 3, status: 'ready', jobId: 'j', stage: null, error: null, title: 'T', engine: 'e', elapsedSec: 1, lines: segs.map((x) => ({ ...x, auto: x.text })), blanks });
          tx.oncomplete = () => (open.result.close(), resolve());
        };
      }),
    { segs: SEGS, blanks },
  );
}

test('an unanswered blank is never shown above or in another card; only Show answer or a right answer reveals it', async ({ page }) => {
  await seed(page);
  await page.goto('/clips/s');
  const top = page.getByTestId('utterance-text');
  for (const word of ['마음이', '들어가거든요']) {
    await page.getByText('Make a blank from this sentence').click();
    await page.getByRole('group', { name: 'Words in this sentence' }).getByRole('button', { name: word }).click();
    await page.getByRole('button', { name: 'Make blank' }).click();
    await expect(page.getByRole('group', { name: 'Words in this sentence' })).toBeHidden(); // the picker closes
  }
  await expect(top).toHaveText(/^그래야\s+편하게\s*$/);
  const cards = page.getByTestId('clip-blank').filter({ visible: true });
  await expect(cards).toHaveCount(2);
  for (const i of [0, 1]) await expect(cards.nth(i).locator('p').first()).not.toContainText(/마음이|들어가거든요/);

  // Reopening the picker does not show the hidden words either.
  await page.getByText('Make a blank from this sentence').click();
  await expect(page.getByRole('group', { name: 'Words in this sentence' })).not.toContainText(/마음이|들어가거든요/);

  // Show answer reveals in that card only.
  await cards.nth(0).getByRole('button', { name: 'Show answer' }).click();
  await expect(cards.nth(0)).toContainText('Answer: 마음이');
  await expect(top).not.toContainText('마음이');

  // A right answer shows the word above; the other blank stays hidden.
  await cards.nth(0).getByLabel('Answer').fill('마음이');
  await cards.nth(0).getByRole('button', { name: 'Check' }).click();
  await expect(top).toHaveText(/^그래야\s+마음이\s+편하게\s*$/);
  await expect(cards.nth(1).locator('p').first()).toContainText('마음이');
  await expect(cards.nth(1).locator('p').first()).not.toContainText('들어가거든요');

  // The transcript & fixes view may show the original.
  await page.getByText('Transcript & fixes').click();
  await expect(page.getByTestId('transcript-editor')).toContainText('편하게 들어가거든요');
});

test('after a reload the player sits at the shown utterance, without playing; bad positions fall back safely', async ({ page }) => {
  await seed(page);
  const cases: [string, string, RegExp][] = [
    ['?u=2', '2 / 2', /start=17$/],
    ['?u=1', '1 / 2', /start=13$/],
    ['?u=abc', '1 / 2', /start=13$/],
    ['?u=0', '1 / 2', /start=13$/],
    ['?u=-4', '1 / 2', /start=13$/],
    ['?u=99', '2 / 2', /start=17$/],
    ['?u=1.9', '1 / 2', /start=13$/],
    ['', '1 / 2', /start=13$/],
  ];
  for (const [q, pos, src] of cases) {
    await page.goto(`/clips/s${q}`);
    await expect(page.getByTestId('position')).toHaveText(pos);
    await expect(player(page)).toHaveAttribute('src', src); // no autoplay on load
  }
  // The number of utterances changes after a fix: the position stays in range.
  await page.goto('/clips/s?u=2');
  await page.getByText('Transcript & fixes').click();
  await page.getByRole('button', { name: /그래야 마음이/ }).click();
  await page.getByRole('button', { name: 'Fix text' }).click();
  await page.getByRole('textbox', { name: /Fix this line/ }).fill('그래야 마음이.');
  await page.getByRole('button', { name: 'Save line' }).click();
  await expect(page.getByTestId('position')).toHaveText('2 / 3');
  await page.reload();
  await expect(page.getByTestId('position')).toHaveText('2 / 3');
  await expect(page.getByTestId('utterance-text')).toHaveText('편하게 들어가거든요');
  await expect(player(page)).toHaveAttribute('src', /start=15$/);
});

test('automatic questions: not-configured server, checked output, only checked questions answerable, hidden answer, usage; test input labelled as not AI', async ({ page }) => {
  let questions: { status: number; json: object } = { status: 503, json: { error: { kind: 'generator_not_configured', message: 'No model is set on the server' } } };
  let sent: { lines: { line: number }[] } | null = null;
  await page.route(`${SERVER}/questions`, (r) => ((sent = r.request().postDataJSON()), r.fulfill(questions)));
  await page.setViewportSize({ width: 320, height: 740 });
  await seed(page);
  await page.goto('/clips/s?u=1');
  const box = page.getByTestId('questions');
  await box.getByRole('button', { name: 'Make questions with AI' }).click();
  await expect(box.getByTestId('generation-error')).toContainText('not set up on the server yet');
  expect(sent!.lines.map((l) => l.line)).toEqual([0, 1, 2]);

  // One good question (the ending 거든요 inside 들어가거든요) and one whose answer is not at its position.
  const good = { line: 1, charStart: 7, charEnd: 10, answer: '거든요', choices: ['거든요', '는데요', '잖아요', '더라고요'], targetType: 'ending', target: '-거든요 (giving a reason)', translationEn: 'It makes you feel at ease.', explanationEn: '-거든요 gives a reason the listener may not know.' };
  questions = { status: 200, json: { model: 'claude-test', usage: { inputTokens: 1500, outputTokens: 2200 }, output: { questions: [good, { ...good, charStart: 0, charEnd: 2 }], note: 'Other lines were too short.' } } };
  await box.getByRole('button', { name: 'Make questions with AI' }).click();
  const card = box.getByTestId('question');
  await expect(card).toHaveCount(1); // the failing one is only counted, never stored
  await expect(card.first().getByTestId('question-origin')).toHaveText('AI-generated (claude-test) · not reviewed');
  await expect(box.getByTestId('generation-note')).toContainText('1 new question. Other lines were too short. 1 failed the automatic checks.');
  await expect(box.getByTestId('generation-usage')).toHaveText('Last AI call: claude-test · 1500 input / 2200 output tokens');

  // Not answerable until checked; the review shows everything.
  await expect(card.first()).toContainText('Not shown as a question until you check it in Review.');
  await expect(card.first().getByRole('group', { name: 'Choices' })).toHaveCount(0);
  await card.first().getByTestId('question-review').locator('summary').click();
  await expect(card.first().getByTestId('question-review')).toContainText('It makes you feel at ease.');
  await card.first().getByRole('button', { name: 'Mark checked' }).click();
  await expect(card.first().getByTestId('question-origin')).toHaveText('AI-generated (claude-test) · checked by you');
  await expect(page.getByTestId('utterance-text')).not.toContainText('거든요'); // answer hidden in the sentence above too
  await expect(page.getByTestId('utterance-text')).toContainText('들어가＿');

  await card.first().getByRole('button', { name: '▶ Play this line' }).click();
  await expect(player(page)).toHaveAttribute('src', /start=15&end=18&autoplay=1/);
  await card.first().getByRole('button', { name: '잖아요' }).click();
  await expect(card.first().getByRole('status')).toContainText('Not what was said');
  await card.first().getByRole('button', { name: '거든요' }).click();
  await expect(card.first().getByRole('status')).toContainText('It makes you feel at ease.');
  await expect(page.getByTestId('utterance-text')).toContainText('들어가거든요');
  await page.reload();
  await expect(page.getByTestId('question').first().getByTestId('question-origin')).toHaveText('AI-generated (claude-test) · checked by you');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // Test input on another line: labelled as not AI, unchecked; the checked AI question stays.
  await page.getByText('Developer: load test questions (not AI)').click();
  await page.getByLabel('Test questions JSON').fill(JSON.stringify({ questions: [{ ...good, line: 2, charStart: 2, charEnd: 5, answer: '맞아요', choices: ['맞아요', '맞네요', '맞죠', '맞고요'] }], note: '' }));
  await page.getByRole('button', { name: 'Load test questions' }).click();
  await expect(page.getByTestId('question-origin')).toHaveText(['AI-generated (claude-test) · checked by you', 'Test input, not AI-generated · not reviewed']);

  // Making questions again asks first, and a failure changes nothing.
  questions = { status: 502, json: { error: { kind: 'generation_failed', message: 'HTTP 500' } } };
  let asked = '';
  page.once('dialog', (d) => ((asked = d.message()), void d.accept()));
  await box.getByRole('button', { name: 'Make questions again (replaces these)' }).click();
  await expect(box.getByTestId('generation-error')).toContainText('Existing questions were not changed.');
  expect(asked).toContain('1 unchecked question(s) and their answers will be replaced');
  await expect(page.getByTestId('question')).toHaveCount(2);
});

test('with the player API, Play stops at the fractional end of the utterance without reloading the embed', async ({ page }) => {
  await seed(page);
  // A fake IFrame Player API whose clock runs in real time; the real one is checked by hand (docs/16, D-054).
  await page.route('https://www.youtube.com/iframe_api', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.YT = { Player: function (el, o) {
        let base = 0, since = null; window.__calls = [];
        const now = () => base + (since === null ? 0 : (performance.now() - since) / 1000);
        this.seekTo = (t) => { window.__calls.push(['seekTo', t]); base = t; if (since !== null) since = performance.now(); };
        this.playVideo = () => { window.__calls.push(['play']); since = performance.now(); setTimeout(() => o.events.onStateChange({ data: 1 }), 30); };
        this.pauseVideo = () => { base = now(); since = null; window.__paused = base; o.events.onStateChange({ data: 2 }); };
        this.getCurrentTime = now; this.getPlaybackRate = () => 1; this.destroy = () => {};
        setTimeout(() => o.events.onReady(), 0);
      } }; window.onYouTubeIframeAPIReady();`,
    }),
  );
  await page.goto('/clips/s?u=1');
  const src = await player(page).getAttribute('src');
  expect(src).toContain('enablejsapi=1');
  await expect.poll(() => page.evaluate(() => 'YT' in window)).toBe(true);
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: '▶ Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __paused?: number }).__paused), { timeout: 8000 }).toBeGreaterThan(17.8);
  const paused = await page.evaluate(() => (window as unknown as { __paused: number }).__paused);
  expect(paused).toBeLessThan(17.95); // utterance 1 ends at 17.84; the next one starts there
  expect(await page.evaluate(() => (window as unknown as { __calls: unknown[] }).__calls)).toEqual([['seekTo', 13.6], ['play']]);
  await expect(player(page)).toHaveAttribute('src', src!); // no reload, no autoplay parameter
});

test('YouTube automatic captions open as a separate, labelled Short; a failure says so and leaves the Whisper Short', async ({ page }) => {
  const posts: unknown[] = [];
  const jobs: Record<string, object> = {
    j1: { status: 'done', result: { title: '소녀시대', engine: 'faster-whisper medium', segments: [{ start: 0, end: 3.08, text: '앨범 저 발매되고 유나한테 연락이 왔었어요' }] } },
    j2: { status: 'done', result: { title: '소녀시대', engine: 'YouTube automatic captions (ko)', captions: { lang: 'ko', kind: 'asr', events: [
      { tStartMs: 40, dDurationMs: 3000, segs: [{ utf8: '앨범' }, { utf8: ' 연락이', tOffsetMs: 2120 }] },
      { tStartMs: 2520, dDurationMs: 1920, segs: [{ utf8: '왔었어요.' }] },
      { tStartMs: 3040, dDurationMs: 2040, segs: [{ utf8: '>> 그' }, { utf8: ' 말은', tOffsetMs: 120 }] },
    ] } } },
    j3: { status: 'failed', error: { kind: 'no_captions', message: 'x' } },
  };
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.route(`${SERVER}/jobs`, (r) => {
    posts.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: { jobId: `j${posts.length}` } });
  });
  await page.route(`${SERVER}/jobs/*`, (r) => r.fulfill({ json: jobs[r.request().url().split('/').pop()!] }));

  await page.goto('/clips');
  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Make study material' }).click();
  await expect(page.getByTestId('clip-source')).toHaveText('Transcript: Speech recognition (Whisper)');
  await expect(page.getByTestId('current-utterance')).toContainText('유나한테 연락이 왔었어요');

  await page.goto('/clips');
  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Try YouTube automatic captions' }).click();
  await expect(page.getByTestId('clip-source')).toHaveText('Transcript: YouTube automatic captions · experiment');
  await expect(page.getByTestId('current-utterance')).toContainText('앨범 연락이 왔었어요.');
  await expect(page.getByTestId('position')).toHaveText('1 / 2');
  await expect(page.getByRole('button', { name: /Play/ }).first()).toBeVisible();

  await page.goto('/clips');
  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Try YouTube automatic captions' }).click();
  await expect(page.getByTestId('clip-status')).toContainText('YouTube lists no Korean automatic captions');

  expect(posts.map((p) => (p as { source: string }).source)).toEqual(['whisper', 'youtube-auto', 'youtube-auto']);
  await page.goto('/clips');
  await expect(page.getByRole('link', { name: /^소녀시대 Ready/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /소녀시대 YouTube captions · Ready/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /YouTube captions · Failed/ })).toBeVisible();
});

test('with videos on, the Videos tab takes League\'s place and League still opens by its address', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['Home', 'Words', 'Videos', 'Report', 'Profile']);
  await page.goto('/league');
  await expect(page.getByText(/Simulated league/)).toBeVisible();
});
