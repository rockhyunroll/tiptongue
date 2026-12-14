import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import advancedQ from '../../content/draft/advanced/questions.json';
import beginnerQ from '../../content/draft/beginner/questions.json';
import intermediateQ from '../../content/draft/intermediate/questions.json';
import fanQ from '../../content/draft/kpop-fan/questions.json';
import fanV from '../../content/draft/kpop-fan/vocabulary.json';
import sampleQ from '../../content/sample/questions.json';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createStudy, type Study } from '../../src/data/study';
import type { Session } from '../../src/data/types';
import { validateContent } from '../../src/domain/content/validate';
import { grade } from '../../src/domain/grading/grade';

// The K-pop fan lesson (D-059, D-060): its own course and IDs, new words only through the lesson,
// reviews through the usual flow, the same free limit.
const FAN = ['kpop-ipdeokhada', 'kpop-jikcam', 'kpop-choeae'];

let db: KorvocaDb;
let study: Study;
let clock: Date;
let n = 0;
beforeEach(() => {
  db = createDb(`fan-${n++}`);
  clock = new Date(2026, 11, 15, 12);
  study = createStudy(db, content, () => clock);
});
afterEach(() => db.delete());

const right = (s: Session) => content.questions.find((q) => q.questionId === s.current!.questionId)!.expectedAnswer;
async function start(type: Session['type']) {
  const result = await study.start(type);
  if (!('session' in result)) throw new Error(result.reason);
  return result.session;
}
async function finish(s: Session) {
  while (s.status === 'active') {
    const open = await study.present(s);
    if (open === 'limit') throw new Error('limit');
    s = await study.next(await study.answer(open, right(open)));
  }
  return s;
}

test('the fan content passes the content checks: 3 words × 3 questions, drafts, IDs of its own', () => {
  expect(validateContent(fanV, fanQ, 'draft')).toEqual([]);
  expect(fanV.map((v) => v.wordId)).toEqual(FAN);
  expect(fanV.every((v) => v.course === 'kpop-fan' && v.nuance)).toBe(true);
  expect(fanQ).toHaveLength(9);
  const others = new Set([...beginnerQ, ...intermediateQ, ...advancedQ, ...sampleQ].map((q) => q.questionId));
  expect(fanQ.filter((q) => others.has(q.questionId))).toEqual([]);
  for (const q of fanQ) {
    expect(q.reviewStatus).toBe('draft');
    expect(q.englishText, q.questionId).not.toMatch(/[가-힣]/); // the clue never shows the Korean answer
    expect(q.hintData.meaning, q.questionId).not.toMatch(/[가-힣]/);
    expect(q.englishText.split(q.targetHighlight).length - 1, q.questionId).toBe(1); // highlighted exactly once
  }
});

test('other polite forms are accepted; plain speech and the wrong tense are named, not just marked wrong', () => {
  const q = content.questions.find((x) => x.questionId === 'kpop-ipdeokhada-2')!;
  expect(grade('입덕했어요', q, 'typing').verdict).toBe('correct');
  expect(grade('입덕하게 됐어요', q, 'typing').verdict).toBe('accepted');
  expect(grade('입덕했어', q, 'typing').verdict).toBe('inflection');
  expect(grade('입덕해요', q, 'typing').verdict).toBe('tense');
  const cam = content.questions.find((x) => x.questionId === 'kpop-jikcam-1')!;
  expect(grade('팬캠', cam, 'typing').verdict).toBe('synonym');
});

test('daily study never introduces fan words, and the basic course order is unchanged', async () => {
  const daily = await start('daily');
  expect(daily.wordIds.some((id) => FAN.includes(id))).toBe(false);
  await finish(daily);
  // The sample has 4 beginner words: once they are done there is nothing new, fan words included.
  expect(await study.start('daily')).toEqual({ reason: 'nothing' });
});

test('the fan lesson: its three words, first sentences, typed answers, charged once; reopening returns it', async () => {
  const s = await start('fanLesson');
  expect(s.wordIds).toEqual(FAN);
  expect(s.queue.map((q) => q.questionId)).toEqual(['kpop-ipdeokhada-1', 'kpop-jikcam-1', 'kpop-choeae-1']);
  const open = await study.present(s);
  if (open === 'limit') throw new Error('limit');
  expect(open.current!.inputMode).toBe('typing');
  // A reload asks for the same session and presents it again: no second session, no second charge.
  const again = await study.start('fanLesson');
  expect('session' in again && again.session.sessionId).toBe(s.sessionId);
  await study.present(open);
  expect((await db.dailyUsage.get('2026-12-15'))!.countedWordIds).toEqual(['kpop-ipdeokhada']);
  expect(await db.sessions.count()).toBe(1);
});

test('the fan lesson uses the same free limit, and a learner who used it up is told so', async () => {
  const daily = await finish(await start('daily')); // 4 free words
  expect(daily.status).toBe('completed');
  const s = await start('fanLesson');
  expect(s.wordIds).toEqual(['kpop-ipdeokhada']); // one free word left
  await finish(s);
  expect(await study.start('fanLesson')).toEqual({ reason: 'limit' });
});

test('finished fan words come back through daily reviews when due, not as new words', async () => {
  await finish(await start('fanLesson'));
  const states = await db.wordStates.bulkGet(FAN);
  expect(states.every((w) => w?.completedAt && w.fsrs)).toBe(true);
  expect(await study.start('fanLesson')).toEqual({ reason: 'nothing' });

  // Next day: the basic course gives new words, not the fan words (they are not due yet).
  clock = new Date(2026, 11, 16, 12);
  const next = await start('daily');
  expect(next.wordIds.some((id) => FAN.includes(id))).toBe(false);
  await study.end(next);

  // Once due, the daily session reviews them first, with the next sentence of each.
  clock = new Date(2027, 0, 30, 12);
  const review = await start('daily');
  expect(review.wordIds.filter((id) => FAN.includes(id)).sort()).toEqual([...FAN].sort());
  expect(review.queue.filter((q) => FAN.includes(q.wordId)).map((q) => q.questionId).sort()).toEqual(
    ['kpop-choeae-2', 'kpop-ipdeokhada-2', 'kpop-jikcam-2'],
  );
});

test('finishing the fan lesson counts toward today, and the goal check still looks only at basic new words', async () => {
  await finish(await start('fanLesson'));
  const usage = (await db.dailyUsage.get('2026-12-15'))!;
  expect(usage.completedWordIds).toEqual(FAN);
  expect(usage.goalMetAt).toBeNull(); // basic words are still there to study
  const daily = await start('daily');
  expect(daily.target).toBe(2); // goal 5, 3 already done; the free limit leaves 2 as well
});
