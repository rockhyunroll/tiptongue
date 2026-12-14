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
  await page.getByRole('link', { name: 'Learn from a YouTube Short' }).click();

  await page.getByLabel('YouTube Shorts link').fill('https://www.youtube.com/watch?v=x');
  await page.getByRole('button', { name: 'Make study material' }).click();
  await expect(page.getByRole('alert')).toContainText('Only YouTube Shorts links');

  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Make study material' }).click();
  await expect(page.getByTestId('clip-status')).toContainText('Writing the transcript');
  await expect(page.locator('iframe[title="YouTube video player"]')).toHaveAttribute('src', /youtube\.com\/embed\/mg_qLZcGPFk/);

  job = { status: 'done', elapsedSec: 50, result: { title: '이의 있음!', engine: 'faster-whisper medium', segments: [{ start: 22.96, end: 24.52, text: '저는 승소율이 매우 높죠' }] } };
  await expect(page.getByTestId('auto-notice')).toContainText('Made automatically by speech recognition');

  await page.getByRole('button', { name: /저는 승소율이 매우 높죠/ }).click();
  await page.getByRole('group', { name: 'Words in this line' }).getByRole('button', { name: '높죠' }).click();
  await page.getByRole('button', { name: 'Make blank' }).click();

  const card = page.getByTestId('clip-blank');
  await card.getByLabel('Answer').fill('높아요');
  await card.getByRole('button', { name: 'Check' }).click();
  await expect(card.getByRole('status')).toContainText('Not quite');
  await card.getByLabel('Answer').fill('높죠');
  await card.getByRole('button', { name: 'Check' }).click();
  await expect(card.getByRole('status')).toHaveText('Correct!');

  await page.reload();
  await expect(page.getByRole('button', { name: /저는 승소율이 매우 높죠/ })).toBeVisible();
  await expect(page.getByTestId('clip-blank').getByRole('status')).toHaveText('Correct!');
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

test('pieces that continue each other are grouped; each piece keeps its time, fixes and blanks', async ({ page }) => {
  const segments = [
    { start: 13.6, end: 15.88, text: '그래야 마음이' },
    { start: 15.88, end: 17.84, text: '편하게 들어가거든요' },
    { start: 17.84, end: 19, text: '네 맞아요' },
  ];
  await stub(page, () => ({ status: 'done', elapsedSec: 5, result: { title: 'T', engine: 'e', segments } }));
  await page.goto('/clips');
  await page.getByLabel('YouTube Shorts link').fill(LINK);
  await page.getByRole('button', { name: 'Make study material' }).click();

  const groups = page.getByTestId('utterance');
  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toContainText('2 pieces joined · 13.6–17.8s');
  await expect(groups.first().getByRole('button', { name: /^14s그래야 마음이$/ })).toBeVisible();
  await expect(groups.first().getByRole('button', { name: /^16s편하게 들어가거든요$/ })).toBeVisible();
  await expect(groups.nth(1)).toContainText('네 맞아요'); // a likely reply is not joined

  // A blank in the first piece, then a fix in the second: the blank stays, the grouping follows the fix.
  await page.getByRole('button', { name: /그래야 마음이/ }).click();
  await page.getByRole('group', { name: 'Words in this line' }).getByRole('button', { name: '마음이' }).click();
  await page.getByRole('button', { name: 'Make blank' }).click();
  await page.getByRole('button', { name: /편하게 들어가거든요/ }).click();
  await page.getByRole('button', { name: 'Fix text' }).click();
  await page.getByRole('textbox', { name: /Fix this line/ }).fill('편하게 들어가거든요.');
  await page.getByRole('button', { name: 'Save line' }).click();
  await expect(page.getByRole('button', { name: /편하게 들어가거든요\.\s*\(edited\)/ })).toBeVisible();
  await expect(page.getByTestId('clip-blank')).toHaveCount(1);

  await page.reload();
  await expect(page.getByTestId('utterance')).toHaveCount(2);
  await expect(page.getByTestId('clip-blank')).toContainText('그래야');
});
