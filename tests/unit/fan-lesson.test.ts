import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import advancedQ from '../../content/draft/advanced/questions.json';
import beginnerQ from '../../content/draft/beginner/questions.json';
import intermediateQ from '../../content/draft/intermediate/questions.json';
import fanQ from '../../content/draft/kpop-fan/questions.json';
import fanV from '../../content/draft/kpop-fan/vocabulary.json';
import mzQ from '../../content/draft/mz/questions.json';
import mzV from '../../content/draft/mz/vocabulary.json';
import sampleQ from '../../content/sample/questions.json';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createStudy, type Study } from '../../src/data/study';
import type { Session } from '../../src/data/types';
import { validateContent } from '../../src/domain/content/validate';
import { grade } from '../../src/domain/grading/grade';

// The K-pop Fan Korean and MZ Korean courses (D-059, D-060, D-065): their own IDs, one expression per mini
// lesson (first sentence rated, the other two practice), new words only through a lesson, reviews through the
// usual flow, the same free limit.
const FAN = fanV.map((v) => v.wordId);
const MZ = mzV.map((v) => v.wordId);
const COURSE = [...FAN, ...MZ];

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
async function start(type: Session['type'], wordId?: string) {
  const result = await study.start(type, 0, wordId);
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

test.each([
  ['kpop-fan', fanV, fanQ, 'kpop-'],
  ['mz', mzV, mzQ, 'mz-'],
] as const)('%s: 10 expressions × 3 questions, drafts, IDs of its own, English clues', (course, vocab, questions, prefix) => {
  expect(validateContent(vocab, questions, 'draft')).toEqual([]);
  expect(vocab).toHaveLength(10);
  expect(questions).toHaveLength(30);
  expect(vocab.every((v) => v.course === course && v.nuance && v.wordId.startsWith(prefix))).toBe(true);
  const others = new Set([...beginnerQ, ...intermediateQ, ...advancedQ, ...sampleQ].map((q) => q.questionId));
  expect(questions.filter((q) => others.has(q.questionId))).toEqual([]);
  for (const q of questions) {
    expect(q.reviewStatus).toBe('draft');
    expect(q.englishText, q.questionId).not.toMatch(/[가-힣]/); // the clue never shows the Korean answer
    expect(q.hintData.meaning, q.questionId).not.toMatch(/[가-힣]/);
    expect(q.englishText.split(q.targetHighlight).length - 1, q.questionId).toBe(1); // highlighted exactly once
  }
});

test('the two courses share no expression and no ID, and all their content passes together', () => {
  const lemmas = [...fanV, ...mzV].map((v) => v.lemma);
  expect(new Set(lemmas).size).toBe(20);
  expect(validateContent([...fanV, ...mzV], [...fanQ, ...mzQ], 'draft')).toEqual([]);
});

test('other polite forms are accepted; the wrong style, tense or a synonym is named, not just marked wrong', () => {
  const at = (id: string) => content.questions.find((x) => x.questionId === id)!;
  expect(grade('입덕했어요', at('kpop-ipdeokhada-2'), 'typing').verdict).toBe('correct');
  expect(grade('입덕하게 됐어요', at('kpop-ipdeokhada-2'), 'typing').verdict).toBe('accepted');
  expect(grade('입덕했어', at('kpop-ipdeokhada-2'), 'typing').verdict).toBe('inflection');
  expect(grade('입덕해요', at('kpop-ipdeokhada-2'), 'typing').verdict).toBe('tense');
  expect(grade('팬캠', at('kpop-jikcam-1'), 'typing').verdict).toBe('synonym');
  expect(grade('포토카드', at('kpop-poka-1'), 'typing').verdict).toBe('synonym');
  expect(grade('덕질했어요', at('kpop-deokjilhada-1'), 'typing').verdict).toBe('tense');
  // Between friends the casual ending is the answer; the polite one is named as a style problem.
  expect(grade('킹받아', at('mz-kingbatda-1'), 'typing').verdict).toBe('accepted');
  expect(grade('킹받네요', at('mz-kingbatda-1'), 'typing').verdict).toBe('inflection');
  expect(grade('웃퍼요', at('mz-utpeuda-2'), 'typing').verdict).toBe('inflection');
  expect(grade('절친', at('mz-jjinchin-1'), 'typing').verdict).toBe('synonym');
});

test('daily study never introduces K-pop or MZ words', async () => {
  const daily = await start('daily');
  expect(daily.wordIds.some((id) => COURSE.includes(id))).toBe(false);
  await finish(daily);
  // The sample has 4 beginner words: once they are done there is nothing new, course words included.
  expect(await study.start('daily')).toEqual({ reason: 'nothing' });
});

test.each([
  ['fanLesson', 'kpop-seongdeok'],
  ['mzLesson', 'mz-gungnul'],
] as const)('%s: the chosen expression comes first, then its other two sentences as practice; charged once', async (type, word) => {
  const s = await start(type, word);
  expect(s.wordIds).toEqual([word]);
  expect(s.target).toBe(1);
  expect(s.queue.map((q) => [q.questionId, !!q.practice])).toEqual([
    [`${word}-1`, false],
    [`${word}-2`, true],
    [`${word}-3`, true],
  ]);
  const open = await study.present(s);
  if (open === 'limit') throw new Error('limit');
  expect(open.current!.inputMode).toBe('typing');
  // A reload asks for the same session and presents it again: no second session, no second charge.
  const again = await study.start(type, 0, word);
  expect('session' in again && again.session.sessionId).toBe(s.sessionId);
  const done = await finish(open);
  expect(done.status).toBe('completed');
  expect((await db.dailyUsage.get('2026-12-15'))!.countedWordIds).toEqual([word]);
  expect(await db.fsrsReviews.count()).toBe(1); // only the first sentence is rated
  const logs = await db.reviewLogs.toArray();
  expect(logs.map((l) => [l.questionId, !!l.practice])).toEqual([
    [`${word}-1`, false],
    [`${word}-2`, true],
    [`${word}-3`, true],
  ]);
});

test('the lessons use the same free limit, and a learner who used it up is told so', async () => {
  const daily = await finish(await start('daily')); // 4 free words
  expect(daily.status).toBe('completed');
  await finish(await start('mzLesson', 'mz-gatsaeng')); // the fifth
  expect(await study.start('fanLesson', 0, 'kpop-poka')).toEqual({ reason: 'limit' });
});

test('a studied expression comes back through daily reviews when due, with its next sentence', async () => {
  await finish(await start('fanLesson', 'kpop-ipdeokhada'));
  const state = await db.wordStates.get('kpop-ipdeokhada');
  expect(state?.completedAt && state.fsrs).toBeTruthy();
  expect(state!.lastQuestionId).toBe('kpop-ipdeokhada-1'); // practice sentences do not move the rotation
  expect(await study.start('fanLesson', 0, 'kpop-ipdeokhada')).toEqual({ reason: 'nothing' });

  // Next day: the basic course gives new words, not course words (they are not due yet).
  clock = new Date(2026, 11, 16, 12);
  const next = await start('daily');
  expect(next.wordIds.some((id) => COURSE.includes(id))).toBe(false);
  await study.end(next);

  // Once due, the daily session reviews it first, with the next sentence, as a single rated item.
  clock = new Date(2027, 0, 30, 12);
  const review = await start('daily');
  expect(review.queue.filter((q) => q.wordId === 'kpop-ipdeokhada')).toEqual([{ wordId: 'kpop-ipdeokhada', questionId: 'kpop-ipdeokhada-2' }]);
});

test('finishing a lesson counts toward today, and the goal check still looks only at basic new words', async () => {
  await finish(await start('mzLesson', 'mz-ounwan'));
  const usage = (await db.dailyUsage.get('2026-12-15'))!;
  expect(usage.completedWordIds).toEqual(['mz-ounwan']);
  expect(usage.goalMetAt).toBeNull();
  expect((await start('daily')).target).toBe(4); // goal 5, 1 already done
});
