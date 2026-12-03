import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { StaleSessionError } from '../../src/data/repository';
import { createStudy, type Study } from '../../src/data/study';
import type { CueCarry, HintKind, InputMode, Session } from '../../src/data/types';
import { Again, createScheduler, Good, Hard } from '../../src/domain/learning/fsrs';

// Phase 4 rating and storage (docs/11 7, R-xx). Daily sessions take the beginner words in order: 물, 학교, 먹다, 춥다.
let db: KorvocaDb;
let study: Study;
let clock: Date;
let n = 0;
const day = 86_400_000;
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);
beforeEach(() => {
  db = createDb(`fsrs-study-${n++}`);
  clock = at(3, 12);
  study = createStudy(db, content, () => clock);
});
afterEach(() => db.delete());

const question = (s: Session) => content.questions.find((x) => x.questionId === s.current!.questionId)!;
const right = (s: Session) => question(s).expectedAnswer;
const slip = (s: Session) => `${right(s)}ㅇ`; // a lone jamo: a typing slip, one jamo away
const change = (patch: object) => study.saveSettings(patch);
async function start(type: Parameters<Study['start']>[0] = 'daily', count = 0) {
  const result = await study.start(type, count);
  if (!('session' in result)) throw new Error(result.reason);
  return result.session;
}
async function shown(s: Session) {
  const result = await study.present(s);
  if (result === 'limit') throw new Error('limit');
  return result;
}
const say = (s: Session, text?: string) => study.answer(s, text ?? right(s));
/** Answers the word on screen correctly and moves on. */
const pass = async (s: Session) => study.next(await say(await shown(s)));
const review = (s: Session, wordId: string) => db.fsrsReviews.get(`${s.sessionId}:${wordId}`);
const word = (wordId: string) => db.wordStates.get(wordId);
const cues = (wordId: string) => db.cueCarries.where('wordId').equals(wordId).toArray();
const cue = (wordId: string, extra: Partial<CueCarry> = {}): CueCarry => ({
  cueId: `fixture:${wordId}`,
  wordId,
  sessionId: 'fixture',
  questionId: `${wordId}-1`,
  kind: 'meaning',
  at: at(1, 12).getTime(),
  source: 'hint',
  status: 'carried',
  releasedBy: null,
  releasedAt: null,
  ...extra,
});
/** A hint left unanswered when the session is ended: the cue carried to the next study. */
async function carryCue(kind: HintKind = 'meaning') {
  const s = await study.hint(await shown(await start()), kind);
  await study.end(s);
  return s;
}

// ---- E1–E6 ----
test.each([
  ['typing', Good, Good],
  ['jamoCard', Good, Good],
  ['syllableCard', Hard, Good],
  ['wordCard', Hard, Hard],
] as const)('R-01 E1–E5: a clean first answer by %s: 물 %i, 학교 %i; the word completes', async (mode, mulRating, hakgyoRating) => {
  await change({ inputMode: mode });
  let s = await pass(await start());
  s = await say(await shown(s));
  for (const [id, rating] of [['mul', mulRating], ['hakgyo', hakgyoRating]] as const) {
    expect(await review(s, id)).toMatchObject({ rating, reason: 'clean', applied: true, evidenceAt: clock.getTime(), evidenceSource: 'answer' });
    expect(await word(id)).toMatchObject({ lastRating: rating, cardVersion: 1, dueAt: clock.getTime() + (rating === Good ? 3 : 2) * day });
  }
  expect(Object.keys(s.completed)).toEqual(['mul', 'hakgyo']);
  expect((await db.fsrsReviews.toArray()).some((r) => r.rating > Good)).toBe(false); // never Easy
});

test('R-02 E6: word cards seen before typing cap the answer at Hard', async () => {
  await change({ inputMode: 'wordCard' });
  let s = await shown(await start());
  s = await study.update(s, { inputMode: 'typing', modesUsed: ['wordCard', 'typing'] });
  await say(s);
  expect(await review(s, 'mul')).toMatchObject({ rating: Hard, reason: 'clean' });
});

// ---- E7–E10: slips ----
async function atHakgyo(mode: InputMode = 'typing') {
  await change({ inputMode: mode });
  return shown(await pass(await start()));
}

test('R-03 R-04 E7: a slip is not rated until it is fixed; fixed cleanly it is Hard and the word completes', async () => {
  let s = await atHakgyo();
  const slipAt = clock.getTime();
  s = await say(s, slip(s));
  expect(s.current!.attempts.outcome).toBeNull();
  expect(await review(s, 'hakgyo')).toBeUndefined();
  clock = at(3, 12, 1);
  s = await say(s);
  expect(s.current!.attempts.outcome).toBe('done'); // existing session rule kept
  expect(s.completed).toHaveProperty('hakgyo');
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Hard, reason: 'slip', evidenceAt: slipAt, decidedAt: clock.getTime() });
  expect((await word('hakgyo'))!.dueAt).toBe(slipAt + 2 * day);
});

test('R-04 E8: a slip left unfixed when the session ends is Again', async () => {
  let s = await atHakgyo();
  s = await say(s, slip(s));
  await study.end(s);
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Again, reason: 'answeredThenEnded', applied: true });
  expect((await study.getSession(s.sessionId))!.completed).not.toHaveProperty('hakgyo');
});

test('R-05 E9: a hint while fixing a slip makes it Again', async () => {
  let s = await atHakgyo();
  s = await study.hint(await say(s, slip(s)), 'initials');
  s = await say(s);
  expect(s.current!.attempts.outcome).toBe('requeue');
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Again, reason: 'requeue' });
});

test('R-06 E10: a slip that could belong to another word is Again; grading and completion stay as before', async () => {
  const hakgyo = content.vocabulary.find((v) => v.wordId === 'hakgyo')!;
  const extended = { ...content, vocabulary: [...content.vocabulary, { ...hakgyo, wordId: 'fake', lemma: '학굥', level: 'advanced' as const }] };
  study = createStudy(db, extended, () => clock);
  let s = await atHakgyo();
  s = await say(s, '학교ㅇ'); // 학굥 in jamo
  expect(s.current!.attempts.attempts[0]!.verdict).toBe('typo');
  s = await say(s);
  expect(s.current!.attempts.outcome).toBe('done');
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Again, reason: 'slipAmbiguous' });
});

// ---- E11, E12, E19: other corrections, hints, requeue ----
test('R-08 R-15 E11 E19: a fixed tense error is Again, rated once; the requeued success is history only', async () => {
  await change({ inputMode: 'typing', dailyGoal: 3 });
  let s = await pass(await pass(await start()));
  s = await shown(s);
  const first = clock.getTime();
  s = await say(s, question(s).tenseErrors[0]);
  s = await study.next(await say(s));
  expect(s.queue.at(-1)!.wordId).toBe('meokda');
  const rated = await review(s, 'meokda');
  expect(rated).toMatchObject({ rating: Again, reason: 'requeue', evidenceAt: first });
  clock = at(3, 12, 10);
  s = await pass(s);
  expect(s.status).toBe('completed');
  expect(await review(s, 'meokda')).toEqual(rated);
  expect(await db.fsrsReviews.count()).toBe(3);
  expect((await word('meokda'))!).toMatchObject({ dueAt: first + day, cardVersion: 1 });
  expect((await db.reviewLogs.toArray()).filter((l) => l.wordId === 'meokda')).toHaveLength(3);
});

test.each([
  ['meaning', 'typing'],
  ['initials', 'typing'],
  ['syllable', 'typing'],
  ['audio', 'typing'],
  ['reveal', 'typing'],
  ['removeCards', 'wordCard'],
] as const)('R-09 E12: %s hint, then right: Again and requeued', async (kind, mode) => {
  let s = await study.hint(await atHakgyo(mode), kind);
  s = await say(s);
  expect(s.current!.attempts.outcome).toBe('requeue');
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Again, reason: 'requeue', applied: true });
  expect((await review(s, 'hakgyo'))!.basis.hints).toEqual([{ kind, at: clock.getTime(), mode, exposure: expect.any(String) }]);
});

// ---- E13–E15: ended without an answer ----
test('R-10 E13: a partial hint left unanswered is pending: no rating, the cue is carried', async () => {
  await change({ inputMode: 'typing' });
  const s = await carryCue('initials');
  expect(await review(s, 'mul')).toBeUndefined();
  expect(await word('mul')).toBeUndefined();
  expect(await cues('mul')).toEqual([
    { cueId: `${s.sessionId}:mul:0`, wordId: 'mul', sessionId: s.sessionId, questionId: s.current!.questionId, kind: 'initials', at: clock.getTime(), source: 'hint', status: 'carried', releasedBy: null, releasedAt: null },
  ]);
});

test.each([
  ['reveal', 'typing'],
  ['audio', 'typing'],
  ['removeCards', 'syllableCard'], // 물: one syllable card left
] as const)('R-11 E14: %s then ended is Again at the hint time; nothing carried', async (kind, mode) => {
  await change({ inputMode: mode });
  const s = await study.hint(await shown(await start()), kind);
  const hintAt = clock.getTime();
  clock = at(3, 12, 5);
  await study.end(s);
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, reason: 'revealedThenEnded', evidenceAt: hintAt, evidenceSource: 'hint', decidedAt: clock.getTime() });
  expect(await word('mul')).toMatchObject({ dueAt: hintAt + day, completedAt: null });
  expect(await cues('mul')).toEqual([]);
});

// ---- R-29: Remove wrong cards stays on in every card method; what each one shows is judged (docs/11 2.7) ----
test('R-29: removed in word cards, then switched to syllable cards: 물 is settled, so ending unanswered is Again', async () => {
  await change({ inputMode: 'wordCard' });
  let s = await study.hint(await shown(await start()), 'removeCards'); // word cards keep one wrong word: partial
  clock = at(3, 12, 2);
  const switchAt = clock.getTime();
  s = await study.update(s, { inputMode: 'syllableCard', modesUsed: ['wordCard', 'syllableCard'], tiles: [] });
  expect(s.current!.removalViews).toEqual([{ at: switchAt, mode: 'syllableCard', syllableCount: true }]);
  clock = at(3, 12, 5);
  await study.end(s);
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, reason: 'revealedThenEnded', evidenceAt: switchAt, evidenceSource: 'hint' });
  expect(await cues('mul')).toEqual([]);
});

test('R-29: switching to typing shows no cards; the removal stays partial and is carried', async () => {
  await change({ inputMode: 'wordCard' });
  let s = await study.hint(await shown(await start()), 'removeCards');
  s = await study.update(s, { inputMode: 'typing', modesUsed: ['wordCard', 'typing'] });
  expect(s.current!.removalViews ?? []).toEqual([]);
  await study.end(s);
  expect(await review(s, 'mul')).toBeUndefined();
  expect(await cues('mul')).toMatchObject([{ kind: 'removeCards', status: 'carried' }]);
});

test('R-29: the syllable-count setting is recorded as shown; a later change is a new view, not a rewrite', async () => {
  await change({ inputMode: 'syllableCard', showSyllableCount: false });
  let s = await study.hint(await shown(await start()), 'removeCards');
  expect(s.current!.hintLog).toEqual([{ kind: 'removeCards', at: clock.getTime(), mode: 'syllableCard', syllableCount: false }]);
  await change({ showSyllableCount: true }); // the screen shown again (e.g. resumed) now has the count
  clock = at(3, 12, 1);
  s = await study.view(s);
  expect(s.current!.hintLog![0]!.syllableCount).toBe(false); // what was shown first stays as recorded
  expect(s.current!.removalViews).toEqual([{ at: clock.getTime(), mode: 'syllableCard', syllableCount: true }]);
  await change({ showSyllableCount: false });
  expect(await study.view(s)).toBe(s); // a context already recorded is not saved again
});

test('R-29: a switch that would show more is not saved, and not shown, if the save fails', async () => {
  await change({ inputMode: 'wordCard' });
  const s = await study.hint(await shown(await start()), 'removeCards');
  const fail = () => {
    throw new Error('injected');
  };
  db.sessions.hook('updating', fail);
  await expect(study.update(s, { inputMode: 'syllableCard', modesUsed: ['wordCard', 'syllableCard'] })).rejects.toThrow('injected');
  db.sessions.hook('updating').unsubscribe(fail);
  expect(await db.sessions.get(s.sessionId)).toEqual(s);
  await study.end(s);
  expect(await cues('mul')).toMatchObject([{ kind: 'removeCards', status: 'carried' }]); // still partial: nothing more was shown
});

test('R-29: the mode cap for ordinary switches is unchanged', async () => {
  await change({ inputMode: 'syllableCard' });
  let s = await pass(await start());
  s = await shown(s);
  s = await study.update(s, { inputMode: 'typing', modesUsed: ['syllableCard', 'typing'] });
  s = await say(s);
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Good, reason: 'clean', basis: { modes: ['syllableCard', 'typing'] } });
});

test('R-11: a hint without a recorded time (before DB v3) uses the end time and says so', async () => {
  const s = await study.update(await shown(await start()), { hints: ['reveal'] });
  clock = at(3, 12, 5);
  await study.end(s);
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, evidenceAt: clock.getTime(), evidenceSource: 'sessionEnd' });
});

test('R-12 E15: shown only, then ended: nothing is rated or carried', async () => {
  const s = await shown(await start());
  await study.end(s);
  expect(await db.fsrsReviews.count()).toBe(0);
  expect(await db.cueCarries.count()).toBe(0);
  expect(await word('mul')).toBeUndefined();
});

// ---- E16–E18, E21: carried cues ----
test('R-13 E16 E17: the next answer with a carried cue is Again and releases it; the review after is normal', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  const first = await carryCue();
  clock = at(4, 12);
  let s = await say(await shown(await start()));
  expect(s.current!.attempts.outcome).toBe('done'); // completion ignores the carried cue
  const id = `${s.sessionId}:mul`;
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, reason: 'carriedCue', applied: true, basis: { carriedCueIds: [`${first.sessionId}:mul:0`], releasedCueIds: [`${first.sessionId}:mul:0`] } });
  expect(await cues('mul')).toMatchObject([{ status: 'released', releasedBy: id, releasedAt: clock.getTime(), at: at(3, 12).getTime() }]);
  expect((await study.getSession(first.sessionId))!.current!.hints).toEqual(['meaning']); // the hint record stays
  await study.next(s);
  clock = at(5, 12);
  s = await say(await shown(await start()));
  expect(s.current!.wordId).toBe('mul'); // due again
  expect(await review(s, 'mul')).toMatchObject({ rating: Good, reason: 'clean', basis: { carriedCueIds: [] } });
});

test('R-16 E21: a carried cue does not expire with midnight or time', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  clock = at(3, 23, 59);
  await carryCue();
  clock = at(4, 0, 1);
  let s = await shown(await start());
  await study.end(s); // shown, not answered: the cue stays
  expect(await cues('mul')).toMatchObject([{ status: 'carried' }]);
  clock = new Date(2027, 0, 20, 9);
  s = await say(await shown(await start()));
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, reason: 'carriedCue' });
});

test('R-16 E20: a hint before midnight and an answer after it in the same item: Again, dated by the answer', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  clock = at(3, 23, 50);
  let s = await study.hint(await shown(await start()), 'meaning');
  clock = at(4, 0, 10);
  s = await say(s);
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, evidenceAt: clock.getTime() });
  expect((await word('mul'))!.dueAt).toBe(at(5, 0, 10).getTime());
});

test('R-14 E18: before its due date the schedule wins: a carried cue neither applies nor is released', async () => {
  await change({ inputMode: 'typing', plan: 'paid' }); // extra study is paid (D-028)
  await study.end(await pass(await start())); // 물 Good, due 12-06
  const card = await word('mul');
  await db.cueCarries.add(cue('mul'));
  clock = at(4, 12);
  const s = await say(await shown(await start('extraReview', 1)));
  expect(await review(s, 'mul')).toMatchObject({ rating: Again, reason: 'carriedCue', applied: false, notAppliedReason: 'notDue', cardAfter: null });
  expect(await word('mul')).toMatchObject({ fsrs: card!.fsrs, dueAt: card!.dueAt, cardVersion: 1 });
  expect(await cues('mul')).toMatchObject([{ status: 'carried' }]);
});

test('R-14: a partial hint left unanswered before the due date keeps the schedule but carries the cue', async () => {
  await change({ inputMode: 'typing', plan: 'paid' }); // extra study is paid (D-028)
  await study.end(await pass(await start()));
  const card = await word('mul');
  clock = at(4, 12);
  const s = await study.hint(await shown(await start('extraReview', 1)), 'meaning');
  await study.end(s);
  expect(await review(s, 'mul')).toBeUndefined();
  expect(await word('mul')).toMatchObject({ fsrs: card!.fsrs, dueAt: card!.dueAt });
  expect(await cues('mul')).toMatchObject([{ sessionId: s.sessionId, status: 'carried' }]);
  // On its due date the carried cue applies.
  clock = at(6, 12);
  const due = await say(await shown(await start()));
  expect(await review(due, 'mul')).toMatchObject({ rating: Again, applied: true, reason: 'carriedCue' });
});

// ---- R-17: what a rating releases ----
test('R-17: hints taken while correcting count; only the cues read are released; other words keep theirs', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  await carryCue();
  await db.cueCarries.add(cue('hakgyo'));
  clock = at(4, 12);
  let s = await say(await shown(await start()), '무'); // close: another try
  s = await say(await study.hint(s, 'initials'));
  const rated = (await review(s, 'mul'))!;
  expect(rated).toMatchObject({ rating: Again, applied: true });
  expect(rated.basis.hints.map((h) => h.kind)).toEqual(['initials']);
  expect(rated.basis.releasedCueIds).toHaveLength(1);
  expect(await cues('mul')).toMatchObject([{ status: 'released' }]);
  expect(await cues('hakgyo')).toMatchObject([{ status: 'carried' }]);
});

test('R-17: if the rating cannot be saved, nothing is saved and the cue stays carried', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  await carryCue();
  clock = at(4, 12);
  const s = await shown(await start());
  const fail = () => {
    throw new Error('injected');
  };
  db.wordStates.hook('creating', fail);
  await expect(say(s)).rejects.toThrow('injected');
  db.wordStates.hook('creating').unsubscribe(fail);
  expect(await db.sessions.get(s.sessionId)).toEqual(s);
  expect(await db.fsrsReviews.count()).toBe(0);
  expect(await db.reviewLogs.count()).toBe(0);
  expect(await cues('mul')).toMatchObject([{ status: 'carried', releasedBy: null }]);
  // Once it can be saved, it is.
  await say(s);
  expect(await cues('mul')).toMatchObject([{ status: 'released' }]);
});

// ---- E22–E24: conflicts, late saves, duplicates ----
test('R-18 E23: a late rating older than the card’s last review is kept as superseded; the card is not rewound', async () => {
  await change({ inputMode: 'typing', dailyGoal: 2 });
  let s = await atHakgyo();
  const slipAt = clock.getTime();
  s = await say(s, slip(s));
  // Meanwhile the card was rated elsewhere at 12:30 (fixture).
  const fsrs = await createScheduler();
  const card = fsrs.review({ card: fsrs.newCard({ now: at(3, 12, 30) }), grade: Good, now: at(3, 12, 30) }).card;
  await db.wordStates.update('hakgyo', { fsrs: { model: 'FSRS-6', card }, cardVersion: 1, dueAt: card.dueAt.getTime() });
  clock = at(3, 13);
  s = await say(s);
  expect(await review(s, 'hakgyo')).toMatchObject({ rating: Hard, applied: false, notAppliedReason: 'superseded', evidenceAt: slipAt, cardVersionBefore: 1 });
  expect((await word('hakgyo'))!).toMatchObject({ fsrs: { card }, cardVersion: 1 });
});

test('R-19 E22: a second session rating the same word reads the newer card and does not apply before its due date', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  const a = await shown(await start());
  // Another session holding the same word on screen (fixture: selection never gives one word to two open sessions).
  const b = { ...a, sessionId: 'other', learningDate: '2026-12-02' };
  await db.sessions.add(b);
  await say(a); // card version 0 -> 1, due 12-06
  clock = at(3, 12, 5);
  await say(b);
  expect(await review(b, 'mul')).toMatchObject({ applied: false, notAppliedReason: 'notDue', cardVersionBefore: 1 });
  expect(await word('mul')).toMatchObject({ cardVersion: 1, dueAt: at(6, 12).getTime() });
});

test('R-19: one applied rating per card version; unapplied ratings never collide', async () => {
  await change({ inputMode: 'typing', dailyGoal: 1 });
  const s = await shown(await start());
  const base = { wordId: 'mul', applied: true, cardVersionBefore: 0 } as const;
  await db.fsrsReviews.add({ ...(base as object), id: 'x:mul', appliedCardVersion: 0 } as never);
  await db.fsrsReviews.add({ ...(base as object), id: 'y:mul', applied: false } as never);
  await db.fsrsReviews.add({ ...(base as object), id: 'z:mul', applied: false } as never);
  // Would apply a second rating to card version 0.
  await expect(say(s)).rejects.toMatchObject({ name: 'ConstraintError' });
  expect(await db.sessions.get(s.sessionId)).toEqual(s);
  expect(await word('mul')).toBeUndefined();
  expect(await db.reviewLogs.count()).toBe(0);
});

test('R-20 E24: Continue, reload and a stale tab never add a second rating', async () => {
  await change({ inputMode: 'typing', dailyGoal: 2 });
  const open = await shown(await start());
  const answered = await say(open);
  await expect(say(open)).rejects.toThrow(StaleSessionError);
  const other = createStudy(db, content, () => clock);
  await expect(other.answer(open, right(open))).rejects.toThrow(StaleSessionError);
  await study.next(answered);
  const reloaded = (await study.getSession(open.sessionId))!;
  await study.present(reloaded);
  expect(await db.fsrsReviews.count()).toBe(1);
  expect(await word('mul')).toMatchObject({ cardVersion: 1 });
});

// ---- R-25, R-12: selection ----
test('R-25: learned words without a card come after due reviews and before new words, within the goal; their card starts fresh', async () => {
  await change({ inputMode: 'typing', dailyGoal: 2 });
  const learned = (wordId: string, d: number) =>
    ({ wordId, fsrs: null, dueAt: null, firstLearnedAt: at(d, 9).getTime(), completedAt: at(d, 9).getTime(), lastSeenAt: at(d, 9).getTime(), lastRating: null, lastQuestionId: `${wordId}-1`, contentVersion: 1 });
  await db.wordStates.bulkAdd([learned('hakgyo', 2), learned('chupda', 1), learned('meokda', 2)]);
  const s = await start();
  expect(s.wordIds).toEqual(['chupda', 'hakgyo']); // longest unseen first; the goal is not raised
  const done = await say(await shown(s));
  expect(await review(done, 'chupda')).toMatchObject({ rating: Good, cardBefore: null, basis: { historyWithoutCard: true } });
  expect((await word('chupda'))!).toMatchObject({ cardVersion: 1, completedAt: at(1, 9).getTime() });
  expect((await word('chupda'))!.fsrs!.card.reps).toBe(1); // not rebuilt from the old answers
});

// ---- R-30: a word shown but left unanswered is In progress, not New (docs/11 6.3) ----
test('R-30: shown, ended unanswered, level raised the next day: the shown word comes before new words', async () => {
  await change({ inputMode: 'typing' });
  await study.end(await shown(await start())); // 물 shown and charged, never answered: no word state
  expect(await word('mul')).toBeUndefined();
  clock = at(4, 12);
  await change({ level: 'intermediate' });
  const s = await start();
  expect(s.wordIds).toEqual(['mul', 'yaksok', 'billida', 'pyeollihada', 'hakgyo']);
});

test('R-30: a word shown at a higher level is not offered once the level is lowered', async () => {
  await change({ inputMode: 'typing', level: 'intermediate' });
  const first = await shown(await start());
  expect(first.current!.wordId).toBe('yaksok');
  await study.end(first);
  clock = at(4, 12);
  await change({ level: 'beginner' });
  expect((await start()).wordIds).toEqual(['mul', 'hakgyo', 'meokda', 'chupda']);
});

test('R-30: shown again the same day, the word is first and is not charged twice', async () => {
  await change({ inputMode: 'typing', plan: 'paid' }); // extra study is paid (D-028)
  await study.end(await shown(await start()));
  const s = await start('extraAuto', 2);
  expect(s.wordIds).toEqual(['mul', 'hakgyo']);
  await shown(s);
  expect((await db.dailyUsage.get('2026-12-03'))!.countedWordIds).toEqual(['mul']);
});

test('R-12 (T-12): due reviews come first, least likely recalled first; Home counts them', async () => {
  await change({ inputMode: 'typing' });
  const fsrs = await createScheduler();
  const rated = (wordId: string, grade: 1 | 3) => {
    const card = fsrs.review({ card: fsrs.newCard({ now: at(1, 9) }), grade, now: at(1, 9) }).card;
    return { wordId, fsrs: { model: 'FSRS-6' as const, card }, cardVersion: 1, dueAt: card.dueAt.getTime(), firstLearnedAt: 0, completedAt: 1, lastSeenAt: at(1, 9).getTime(), lastRating: grade, lastQuestionId: `${wordId}-1`, contentVersion: 1 };
  };
  await db.wordStates.bulkAdd([rated('chupda', Good), rated('meokda', Again)]);
  clock = at(5, 12);
  expect((await study.overview()).due).toBe(2);
  const s = await start();
  // Goal 5: the 2 due reviews, then the 2 beginner words never studied.
  expect(s.wordIds).toEqual(['meokda', 'chupda', 'mul', 'hakgyo']);
});
