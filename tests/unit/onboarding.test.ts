import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createOnboarding, type Onboarding } from '../../src/data/onboarding';
import { StaleSessionError } from '../../src/data/repository';
import { createStudy, type Study } from '../../src/data/study';
import type { Level, Session } from '../../src/data/types';
import { grade, normalize } from '../../src/domain/grading/grade';
import { assemble, toJamo } from '../../src/domain/input/hangul';
import { levelNow, nextLevel, pickQuestion, recommend, TOTAL, type Answered } from '../../src/domain/onboarding/diagnosis';

// Phase 5 setup, level check and saved words (docs/12, D-019).
let db: KorvocaDb;
let study: Study;
let setup: Onboarding;
let n = 0;
const clock = new Date(2026, 11, 3, 12);
beforeEach(() => {
  db = createDb(`onboarding-${n++}`);
  study = createStudy(db, content, () => clock);
  setup = createOnboarding(db, content, study, () => clock);
});
afterEach(() => db.delete());

const B: Level = 'beginner', I: Level = 'intermediate', A: Level = 'advanced';
/** A finished check from five-question scores, levels following the stage rule. */
function check(...scores: number[]): Answered[] {
  const items: Answered[] = [];
  for (const score of scores) {
    const level = levelNow(items);
    for (let i = 0; i < 5; i++) items.push({ level, correct: i < score });
  }
  return items;
}

// ---- Rules (D-019) ----
test('stage moves: 4–5 up, 3 stay, 0–2 down; the ends hold', () => {
  expect([5, 4, 3, 2, 0].map((c) => nextLevel(I, c))).toEqual([A, A, I, B, B]);
  expect(nextLevel(A, 5)).toBe(A);
  expect(nextLevel(B, 0)).toBe(B);
  expect(levelNow([])).toBe(I);
  expect(check(5).map((x) => x.level)).toEqual([I, I, I, I, I]);
  expect(levelNow(check(5))).toBe(A);
  expect(levelNow(check(5).slice(0, 3))).toBe(I); // mid-stage: same level
});

test.each([
  [[5, 4, 3], [I, A, A], A],
  [[4, 2, 5], [I, A, I], I],
  [[3, 3, 2], [I, I, I], B],
  [[2, 4, 3], [I, B, I], I],
  [[1, 1, 0], [I, B, B], B],
  [[5, 5, 5], [I, A, A], A],
  [[0, 0, 3], [I, B, B], B],
] as const)('docs/12 path %j at %j recommends %s', (scores, levels, result) => {
  const items = check(...scores);
  expect([0, 5, 10].map((i) => items[i]!.level)).toEqual(levels);
  expect(recommend(items)).toBe(result);
});

test('an unfinished check recommends nothing; an untried level is never suggested', () => {
  expect(recommend(check(5, 5).concat(check(5).slice(0, 4)))).toBeNull();
  expect(recommend(check(3, 3, 5))).toBe(I); // all intermediate: advanced was never asked
});

test('question choice: a word once, unseen sentences first; the sample takes another level, then stops', () => {
  const input = { questions: content.questions, vocabulary: content.vocabulary, level: I as Level, seenBefore: new Set<string>(), seed: 's' };
  const asked: string[] = [];
  for (let i = 0; i < 3; i++) asked.push(pickQuestion({ ...input, asked }, false)!.questionId);
  const wordOf = (id: string) => content.questions.find((q) => q.questionId === id)!.wordId;
  expect(new Set(asked.map(wordOf)).size).toBe(3); // the 3 intermediate words
  expect(pickQuestion({ ...input, asked }, false)).toBeNull(); // a real check never repeats a word
  const other = pickQuestion({ ...input, asked }, true)!; // the sample: an unasked word of another level
  expect(asked.map(wordOf)).not.toContain(other.wordId);
  const all = content.vocabulary.map((v) => content.questions.find((q) => q.wordId === v.wordId)!.questionId);
  expect(pickQuestion({ ...input, asked: all }, true)).toBeNull(); // every word asked: the sample ends
  // Earlier checks' sentences come last.
  const seen = new Set(content.questions.filter((q) => q.wordId === 'yaksok' || q.wordId === 'billida').map((q) => q.questionId));
  expect(pickQuestion({ ...input, asked: [], seenBefore: seen }, false)!.wordId).toBe('pyeollihada');
});

test('the 15-question engine on a pool large enough for a real check: 15 different words, each at its stage level', () => {
  // Synthetic pool (no real level-check content exists yet): 15 words per level, one sentence each.
  const vocabulary = [B, I, A].flatMap((level) =>
    Array.from({ length: 15 }, (_, i) => ({ ...content.vocabulary[0]!, wordId: `${level}${i}`, level })),
  );
  const questions = vocabulary.map((v) => ({ ...content.questions[0]!, wordId: v.wordId, questionId: `${v.wordId}-q` }));
  for (const scores of [[5, 4, 3], [4, 2, 5], [3, 3, 2], [2, 4, 3], [1, 1, 0]]) {
    const items: (Answered & { wordId: string })[] = [];
    while (items.length < TOTAL) {
      const level = levelNow(items);
      const q = pickQuestion({ questions, vocabulary, level, asked: items.map((x) => `${x.wordId}-q`), seenBefore: new Set(), seed: 'r' }, false)!;
      expect(vocabulary.find((v) => v.wordId === q.wordId)!.level).toBe(level);
      items.push({ level, wordId: q.wordId, correct: items.length % 5 < scores[Math.floor(items.length / 5)]! });
    }
    expect(new Set(items.map((x) => x.wordId)).size).toBe(TOTAL);
    expect(recommend(items)).toBe(recommend(check(...scores)));
  }
});

// ---- Storage: separate from study (Q6) ----
const STUDY_TABLES = ['dailyUsage', 'wordStates', 'reviewLogs', 'sessions', 'fsrsReviews', 'cueCarries', 'rewards'] as const;
const snapshot = () => Promise.all(STUDY_TABLES.map((t) => db.table(t).toArray()));

async function runCheck(pick: (choices: string[], answer: string) => string | null) {
  let d = await setup.start();
  while (d.status === 'active') {
    const { question, choices } = setup.question(d)!;
    d = await setup.answer(d, pick(choices, question.expectedAnswer));
  }
  return d;
}

test('a whole sample check writes nothing to study records and suggests no level', async () => {
  // Some study first, so "unchanged" is checked on real records too.
  const s = await study.start('daily');
  if (!('session' in s)) throw new Error();
  const shown = (await study.present(s.session)) as Session;
  await study.answer(shown, '물');
  const before = await snapshot();
  const settings = await study.settings();

  const d = await runCheck((_, answer) => answer);
  expect(d).toMatchObject({ mode: 'sample', status: 'finished', result: null, appliedLevel: null, pending: null, finishedAt: clock.getTime() });
  // One question per sample word, then it ends: nothing is repeated to reach 15.
  expect(setup.total(d)).toBe(10);
  expect(d.items).toHaveLength(10);
  expect(new Set(d.items.map((i) => i.wordId)).size).toBe(10);
  expect(d.items.every((i) => i.correct)).toBe(true);
  await expect(setup.chooseLevel(A, d)).rejects.toThrow('not applied'); // never applied
  expect((await db.diagnoses.get(d.diagnosisId))!.appliedLevel).toBeNull();
  expect(await snapshot()).toEqual(before);
  expect(await study.settings()).toEqual(settings); // the check itself changes no setting
});

test('the check’s words stay New: not charged, not shown, not studied', async () => {
  await runCheck(() => null); // "I don't know" throughout
  const lib = await study.library();
  expect(lib.shown.size + lib.states.size).toBe(0);
  const s = await study.start('daily');
  if (!('session' in s)) throw new Error();
  expect(s.session.wordIds).toEqual(['mul', 'hakgyo', 'meokda', 'chupda']); // usual order
});

test('"I don’t know" and wrong cards score as wrong; a stale copy is refused; a reload resumes the same question', async () => {
  let d = await setup.start();
  const first = setup.question(d)!;
  expect(first.choices).toHaveLength(4);
  d = await setup.answer(d, null);
  expect(d.items[0]).toMatchObject({ choice: null, correct: false, level: I });
  const stale = { ...d, items: [] };
  await expect(setup.answer(stale, 'x')).rejects.toThrow(StaleSessionError);
  const resumed = await setup.start();
  expect(resumed).toEqual(d);
  expect(setup.question(resumed)!.question.questionId).toBe(setup.question(d)!.question.questionId);
  const wrong = setup.question(d)!.choices.find((c) => normalize(c) !== normalize(setup.question(d)!.question.expectedAnswer))!;
  d = await setup.answer(d, wrong);
  expect(d.items[1]!.correct).toBe(false);
});

test('a second check asks sentences not asked before and counts any repeats', async () => {
  const first = await runCheck((_, a) => a);
  const before = new Set(first.items.map((i) => i.questionId));
  const second = await runCheck((_, a) => a);
  expect(second.items.filter((i) => before.has(i.questionId))).toEqual([]); // 3 sentences a word: room for 3 checks
  expect(second.seenBefore).toBe(0);
  await runCheck((_, a) => a);
  const fourth = await runCheck((_, a) => a);
  expect(fourth.seenBefore).toBe(10); // all 30 sentences asked before: every one counts as seen
});

test('quitting leaves no result and nothing else; choosing a level only changes the setting', async () => {
  const d = await setup.start();
  await setup.quit(d);
  expect(await db.diagnoses.get(d.diagnosisId)).toMatchObject({ status: 'abandoned', result: null, pending: null });
  const fresh = await setup.start();
  expect(fresh.diagnosisId).not.toBe(d.diagnosisId);
  await setup.chooseLevel(A); // the plain choice, not tied to the sample check
  expect((await study.settings()).level).toBe(A);
  expect((await db.diagnoses.get(fresh.diagnosisId))!.appliedLevel).toBeNull();
});

// ---- Entry (docs/12 3) ----
test('setup is offered on a first visit only: never to someone who has studied, never twice', async () => {
  expect(await setup.firstRun()).toBe(true);
  const s = await study.start('daily');
  expect('session' in s).toBe(true);
  expect(await setup.firstRun()).toBe(false); // has a session: an earlier learner is not sent through setup
  expect((await study.settings()).onboardingDone).toBe(false); // and nothing is written to decide that
  await db.delete();
  db = createDb(`onboarding-${n++}`);
  study = createStudy(db, content, () => clock);
  setup = createOnboarding(db, content, study, () => clock);
  await setup.finish();
  expect(await setup.firstRun()).toBe(false);
});

test('a new check and a level change keep all study records; an open session keeps its level', async () => {
  const s = await study.start('daily');
  if (!('session' in s)) throw new Error();
  await study.answer((await study.present(s.session)) as Session, '물');
  const before = await snapshot();
  await runCheck((_, a) => a);
  await setup.chooseLevel(A);
  const after = await snapshot();
  expect(after).toEqual(before);
  expect((await db.sessions.get(s.session.sessionId))!.level).toBe(B);
});

test('the check is offered only while a level-check pool exists (none reviewed yet: development sample only)', async () => {
  const real = createOnboarding(db, { ...content, isSample: false as true }, study, () => clock);
  expect(real.available).toBe(false);
  await expect(real.start()).rejects.toThrow('unavailable');
  expect(setup.available).toBe(true);
});

test('the practice sentence is outside the study list and grades like any question', () => {
  const q = content.trial;
  expect(content.vocabulary.some((v) => v.lemma === q.expectedAnswer)).toBe(false);
  expect(content.questions.some((x) => x.expectedAnswer === q.expectedAnswer)).toBe(false);
  expect(grade(q.expectedAnswer, q, 'typing').verdict).toBe('correct');
  expect(assemble(toJamo(q.expectedAnswer))).toBe(q.expectedAnswer);
  expect(new Set(q.distractors).size).toBe(3);
  expect(q.distractors.map(normalize)).not.toContain(normalize(q.expectedAnswer));
});

// ---- Saved words (paid; G10, D-019) ----
test('saving words is paid only, checked in storage; saved words survive the free plan, locked', async () => {
  await expect(study.toggleFavorite('mul')).rejects.toThrow('paid');
  expect(await db.favorites.count()).toBe(0);
  await study.saveSettings({ plan: 'paid' });
  expect(await study.toggleFavorite('geukbokhada')).toBe(true);
  expect(await study.toggleFavorite('mul')).toBe(true);
  expect(await study.toggleFavorite('mul')).toBe(false);
  await study.saveSettings({ plan: 'free' });
  expect(await study.start('favorites', 3)).toEqual({ reason: 'locked' });
  expect([...(await study.library()).saved]).toEqual(['geukbokhada']); // kept, not deleted
  await expect(study.toggleFavorite('geukbokhada')).rejects.toThrow('paid');
  await study.saveSettings({ plan: 'paid' });
  const s = await study.start('favorites', 3);
  if (!('session' in s)) throw new Error();
  // Only saved words, whatever the level setting (beginner here).
  expect(s.session).toMatchObject({ type: 'favorites', wordIds: ['geukbokhada'] });
});

test('saved-word study keeps the extra-study order among saved words', async () => {
  await study.saveSettings({ plan: 'paid', inputMode: 'typing' });
  for (const id of ['chupda', 'mul', 'hakgyo']) await study.toggleFavorite(id);
  const daily = await study.start('daily');
  if (!('session' in daily)) throw new Error();
  await study.end(daily.session); // nothing held now
  const s = await study.start('favorites', 5);
  if (!('session' in s)) throw new Error();
  expect(s.session.wordIds).toEqual(['mul', 'hakgyo', 'chupda']); // vocabulary order among new words
});
