import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import vdQ from '../../content/draft/v-drive/questions.json';
import vdV from '../../content/draft/v-drive/vocabulary.json';
import { content as base } from '../../src/data/content';
import { questionSchema, vocabularySchema } from '../../src/data/content-schema';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createStudy, type Study } from '../../src/data/study';
import type { Session } from '../../src/data/types';
import { validateContent } from '../../src/domain/content/validate';
import { grade } from '../../src/domain/grading/grade';
import { wordRows } from '../../src/domain/report/rows';

// The video lesson (D-062): per expression, the sentence heard in the video (rated as usual), then the same
// expression in a new sentence (practice: logged, never rated, never requeued). Unit tests run without
// VITE_VIDEOS, so the lesson content is added here the way a VITE_VIDEOS=1 build adds it.
const content = {
  ...base,
  vocabulary: [...base.vocabulary, ...vdV.map((v) => vocabularySchema.parse(v))],
  questions: [...base.questions, ...vdQ.map((q) => questionSchema.parse(q))],
};
const WORDS = ['vdrive-jeonghada', 'vdrive-ga-boda', 'vdrive-bakke'];

let db: KorvocaDb;
let study: Study;
let n = 0;
beforeEach(() => {
  db = createDb(`video-${n++}`);
  study = createStudy(db, content, () => new Date(2026, 11, 15, 12));
});
afterEach(() => db.delete());

const q = (s: Session) => content.questions.find((x) => x.questionId === s.current!.questionId)!;
async function start() {
  const result = await study.start('videoLesson');
  if (!('session' in result)) throw new Error(result.reason);
  return result.session;
}
async function open(s: Session) {
  const shown = await study.present(s);
  if (shown === 'limit') throw new Error('limit');
  return shown;
}
const usage = async () => (await db.dailyUsage.toArray())[0]!;

test('content: 3 expressions × (original + application), drafts; only the originals carry a clip, timed from captions', () => {
  expect(validateContent(vdV, vdQ, 'draft')).toEqual([]);
  expect(vdV.map((v) => v.wordId)).toEqual(WORDS);
  const clips = vdQ.filter((x) => 'clip' in x).map((x) => [x.questionId, (x as { clip: object }).clip]);
  expect(clips).toEqual([
    ['vdrive-jeonghada-1', { videoId: 'idcJbsGekhw', start: 45.02, end: 46.51, timing: 'channel-captions' }],
    ['vdrive-ga-boda-1', { videoId: 'idcJbsGekhw', start: 67.63, end: 69.04, timing: 'channel-captions' }],
    ['vdrive-bakke-1', { videoId: 'idcJbsGekhw', start: 89.4, end: 90.97, timing: 'channel-captions' }],
  ]);
  for (const x of vdQ) {
    expect(x.reviewStatus).toBe('draft');
    expect(x.sourceRefs[0]!.startsWith('clip' in x ? 'youtube:idcJbsGekhw@' : 'draft:'), x.questionId).toBe(true);
  }
});

test('application answers: 정했어요, 가 보자 (가보자 too), 밖에', () => {
  const app = (id: string) => content.questions.find((x) => x.questionId === id)!;
  expect(grade('정했어요', app('vdrive-jeonghada-2'), 'typing').verdict).toBe('correct');
  expect(grade('가 보자', app('vdrive-ga-boda-2'), 'typing').verdict).toBe('correct');
  expect(['correct', 'accepted']).toContain(grade('가보자', app('vdrive-ga-boda-2'), 'typing').verdict);
  expect(grade('밖에', app('vdrive-bakke-2'), 'typing').verdict).toBe('correct');
});

test('two questions per expression; the practice one resumes after a reload, charges nothing more and is not rated', async () => {
  const s = await start();
  expect(s.queue.map((x) => [x.questionId, !!x.practice])).toEqual([
    ['vdrive-jeonghada-1', false],
    ['vdrive-jeonghada-2', true],
    ['vdrive-ga-boda-1', false],
    ['vdrive-ga-boda-2', true],
    ['vdrive-bakke-1', false],
    ['vdrive-bakke-2', true],
  ]);
  expect(s.target).toBe(3);

  let first = await open(s);
  expect(first.current!.inputMode).toBe('typing');
  first = await study.next(await study.answer(first, q(first).expectedAnswer));
  expect((await usage()).countedWordIds).toEqual(['vdrive-jeonghada']);
  expect((await usage()).completedWordIds).toEqual(['vdrive-jeonghada']);
  expect(await db.fsrsReviews.count()).toBe(1);

  // A reload reads the stored session: the practice question comes next, and the word is not charged again.
  const reloaded = (await study.getSession(s.sessionId))!;
  expect(reloaded.queue[0]).toEqual({ wordId: 'vdrive-jeonghada', questionId: 'vdrive-jeonghada-2', practice: true });
  const practice = await open(reloaded);
  expect(practice.current!.practice).toBe(true);
  const again = (await study.getSession(s.sessionId))!; // a second reload with the question open
  expect(again.current!.questionId).toBe('vdrive-jeonghada-2');
  expect((await usage()).countedWordIds).toEqual(['vdrive-jeonghada']);

  const before = await db.wordStates.get('vdrive-jeonghada');
  await study.next(await study.answer(again, '정했어요'));
  expect(await db.fsrsReviews.count()).toBe(1);
  expect(await db.wordStates.get('vdrive-jeonghada')).toEqual(before); // review date and next sentence unchanged
  expect((await db.reviewLogs.toArray()).map((l) => [l.questionId, !!l.practice])).toEqual([
    ['vdrive-jeonghada-1', false],
    ['vdrive-jeonghada-2', true],
  ]);
});

test('a whole set counts one expression; a missed practice is not requeued; the report shows one row per expression', async () => {
  let s = await start();
  while (s.status === 'active') {
    s = await open(s);
    if (!s.current!.practice) s = await study.answer(s, q(s).expectedAnswer);
    else while (!s.current!.attempts.outcome) s = await study.answer(s, '먹었어요'); // wrong until it is over
    s = await study.next(s);
  }
  expect(s.status).toBe('completed');
  const u = await usage();
  expect(u.countedWordIds).toEqual(WORDS);
  expect(u.completedWordIds).toEqual(WORDS);
  expect(await db.fsrsReviews.count()).toBe(3);
  const rows = wordRows(await db.reviewLogs.toArray(), await db.sessions.toArray(), await db.fsrsReviews.toArray(), () => 'beginner');
  expect(rows.map((r) => [r.wordId, r.showings, r.firstTryCorrect])).toEqual(WORDS.map((w) => [w, 1, true]));
});

test('ending the session on a practice question rates nothing more', async () => {
  let s = await open(await start());
  s = await study.next(await study.answer(s, q(s).expectedAnswer));
  s = await open(s);
  expect(s.current!.practice).toBe(true);
  await study.end(s);
  expect(await db.fsrsReviews.count()).toBe(1);
});
