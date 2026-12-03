import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { StaleSessionError } from '../../src/data/repository';
import { createStudy, type Study } from '../../src/data/study';
import type { Session } from '../../src/data/types';

let db: KorvocaDb;
let study: Study;
let clock: Date;
let n = 0;
beforeEach(() => {
  db = createDb(`study-${n++}`);
  clock = new Date(2026, 11, 3, 12);
  study = createStudy(db, content, () => clock);
});
afterEach(() => db.delete());

const right = (s: Session) => content.questions.find((q) => q.questionId === s.current!.questionId)!.expectedAnswer;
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
const answerAndContinue = async (s: Session, text?: string) => {
  const open = await shown(s);
  return study.next(await study.answer(open, text ?? right(open)));
};
async function finish(s: Session) {
  while (s.status === 'active') s = await answerAndContinue(s);
  return s;
}
const usage = (date: string) => db.dailyUsage.get(date);
const change = async (patch: object) => study.saveSettings({ ...(await study.settings()), ...patch });

test('a full session records completion, goal and one reward', async () => {
  const session = await start();
  expect(session.target).toBe(4); // only 4 beginner words exist
  expect((await finish(session)).status).toBe('completed');
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
  expect((await db.rewards.toArray()).map((r) => r.steps)).toEqual([4]);
  expect(await db.reviewLogs.count()).toBe(4);
  expect(await study.start('daily')).toEqual({ reason: 'nothing' });
});

test('a missed word returns at the end with the same sentence until answered cleanly', async () => {
  let s = await start();
  const first = s.queue[0]!;
  s = await answerAndContinue(s, 'zzz');
  expect(s.queue.at(-1)).toEqual(first);
  expect(s.completed).toEqual({});
  await finish(s);
  expect(await db.reviewLogs.count()).toBe(5);
  const logs = (await db.reviewLogs.toArray()).filter((l) => l.wordId === first.wordId);
  expect(logs.map((l) => l.verdict).sort()).toEqual(['correct', 'uncertain']);
});

test('resume: a reopened database returns the same question, input and hints', async () => {
  let s = await shown(await start());
  s = await study.update(s, { input: '학', hints: ['meaning'] });
  db.close();
  await db.open();
  const again = await start();
  expect(again).toEqual(s);
  expect(await study.present(again)).toBe(again);
});

test('free limit: 5 distinct words a day across sessions; a repeat is not charged', async () => {
  await finish(await start());
  const extra = await finish(await start('extraAuto', 10));
  expect(extra.target).toBe(4); // no new beginner word is left
  await change({ level: 'advanced' });
  const more = await finish(await start('extraAuto', 10));
  expect(more.target).toBe(5);
  expect((await usage('2026-12-03'))!.countedWordIds).toHaveLength(5);
});

test('past midnight: charge, goal and streak stay on the start date; reward on the actual date, once', async () => {
  await change({ dailyGoal: 2 });
  clock = new Date(2026, 11, 3, 23, 50);
  const old = await answerAndContinue(await start());
  clock = new Date(2026, 11, 4, 0, 10);
  await finish(old);
  const first = (await usage('2026-12-03'))!;
  expect(first.completedWordIds).toHaveLength(2);
  expect(first.countedWordIds).toHaveLength(2);
  expect(first.rewardedWordIds).toEqual([old.wordIds[0]]);
  expect((await usage('2026-12-04'))!.rewardedWordIds).toEqual([old.wordIds[1]]);
  expect((await usage('2026-12-04'))!.countedWordIds).toEqual([]);
  // The word finished after midnight is studied again today: no second reward.
  const again = await finish(await start('extraReview', 2));
  expect(again.wordIds).toContain(old.wordIds[1]);
  expect((await db.rewards.get(again.sessionId))!.wordIds).toEqual([old.wordIds[0]]);
});

test('a goal change does not alter the open session', async () => {
  const session = await start();
  await change({ dailyGoal: 1 });
  expect((await start()).goal).toBe(5);
  expect(session.target).toBe(4);
});

test('free goal is capped at 5', async () => {
  await change({ plan: 'paid', dailyGoal: 20 });
  await change({ plan: 'free' });
  expect((await study.settings()).dailyGoal).toBe(5);
});

test('a stale tab cannot answer or continue, and nothing is written twice', async () => {
  const open = await shown(await start());
  const answered = await study.answer(open, right(open));
  await expect(study.answer(open, right(open))).rejects.toThrow(StaleSessionError);
  expect(await db.reviewLogs.count()).toBe(1);
  await study.next(answered);
  await expect(study.next(answered)).rejects.toThrow(StaleSessionError);
});

test('if completion cannot be saved, none of it is saved', async () => {
  // Phase 3.2: the goal must be decided inside the completion step (here by the lowered setting),
  // since a shortage is now judged at the last answer, before it.
  await change({ plan: 'paid', level: 'advanced', dailyGoal: 10 });
  let s = await start('extraAuto', 4);
  await change({ dailyGoal: 4 });
  for (let i = 0; i < 3; i++) s = await answerAndContinue(s);
  const open = await shown(s);
  const last = await study.answer(open, right(open));
  await db.rewards.add({ rewardId: s.sessionId, wordIds: [], steps: 0, grantedAt: 0, shownAt: null });
  await expect(study.next(last)).rejects.toThrow(); // second reward for one session
  expect(await db.sessions.get(s.sessionId)).toEqual(last);
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
  expect((await usage('2026-12-03'))!.rewardedWordIds).toEqual([]);
  // Proof that this completion is what meets the goal: once it can be saved, it does.
  await db.rewards.delete(s.sessionId);
  await study.next(last);
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
});

test('a draft saved after grading cannot erase the attempt', async () => {
  const open = await shown(await start());
  const answered = await study.answer(open, 'zzz');
  const later = await study.update(answered, { input: 'typed late' });
  expect(later.current!.attempts).toEqual(answered.current!.attempts);
});

test('a completed word counts toward the day at once; reward waits for the session', async () => {
  await change({ dailyGoal: 2 });
  let s = await answerAndContinue(await start());
  expect((await usage('2026-12-03'))!.completedWordIds).toEqual([s.wordIds[0]]);
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
  expect(await db.rewards.count()).toBe(0);
  s = await finish(s);
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
  expect(await db.rewards.count()).toBe(1);
});

test('extra study that uses up every available word meets the goal', async () => {
  await finish(await start('extraAuto', 10));
  expect((await usage('2026-12-03'))!.completedWordIds).toHaveLength(4);
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
});

test('nothing completed never meets the goal', async () => {
  await db.wordStates.clear();
  await change({ dailyGoal: 5 });
  await start();
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
});

test('ending a session keeps answers and finished words, charges stay, no reward', async () => {
  let s = await answerAndContinue(await start()); // one word done
  s = await shown(await answerAndContinue(s, 'zzz')); // one missed, third on screen
  const ended = await study.end(s);
  expect(ended.status).toBe('abandoned');
  expect(ended.current).toEqual(s.current);
  const day = (await usage('2026-12-03'))!;
  expect(day.completedWordIds).toEqual([s.wordIds[0]]);
  expect(day.countedWordIds).toHaveLength(3);
  expect(day.rewardedWordIds).toEqual([]);
  expect(day.goalMetAt).toBeNull(); // unfinished words are still available
  expect(await db.rewards.count()).toBe(0);
  expect(await db.reviewLogs.count()).toBe(2);
  // The unfinished words, including the missed one, come back in a new daily session.
  const again = await start();
  expect(again.sessionId).not.toBe(s.sessionId);
  expect([...again.wordIds].sort()).toEqual(s.wordIds.slice(1).sort());
});

test('ending with nothing finished never meets the goal', async () => {
  await study.end(await shown(await start()));
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
});

test('an ended session cannot be answered, and a stale tab cannot end it again', async () => {
  const open = await shown(await start());
  await study.end(open);
  await expect(study.answer(open, right(open))).rejects.toThrow(StaleSessionError);
  await expect(study.end(open)).rejects.toThrow(StaleSessionError);
});

test('saving one setting keeps changes made since it was read', async () => {
  await change({ plan: 'paid' });
  await study.saveSettings({ inputMode: 'typing' });
  expect(await study.settings()).toMatchObject({ plan: 'paid', inputMode: 'typing' });
});

test('input switches and what they exposed are logged with the answer', async () => {
  let s = await shown(await start());
  const switches = [{ from: 'wordCard' as const, to: 'typing' as const, exposed: ['물', '밥', '책', '옷'] }];
  s = await study.update(s, { inputMode: 'typing', switches });
  await study.answer(s, right(s));
  expect((await db.reviewLogs.toArray())[0]!.switches).toEqual(switches);
});

// ---- Phase 3.2 ----
const levelOf = (id: string) => content.vocabulary.find((v) => v.wordId === id)!.level;
async function miss(s: Session) {
  const open = await shown(s);
  return study.next(await study.answer(open, 'zzz'));
}

test('a full free limit is not a shortage: unfinished words keep the goal open', async () => {
  await change({ level: 'advanced' });
  await finish(await start()); // 5 words done on day 1
  clock = new Date(2026, 11, 4, 12);
  let s = await answerAndContinue(await start('extraReview', 5));
  for (let i = 0; i < 4; i++) s = await miss(s);
  await study.end(s);
  const day = (await usage('2026-12-04'))!;
  expect(day.countedWordIds).toHaveLength(5);
  expect(day.completedWordIds).toHaveLength(1);
  expect(day.goalMetAt).toBeNull(); // new words exist; only the free limit holds them back
});

test('with the free limit full, finishing every real candidate still meets the goal', async () => {
  await change({ plan: 'paid', level: 'advanced', dailyGoal: 10 });
  await finish(await start()); // every word completed on day 1
  clock = new Date(2026, 11, 4, 12);
  await change({ plan: 'free', dailyGoal: 5 });
  let s = await start('extraReview', 5);
  for (let i = 0; i < 4; i++) s = await answerAndContinue(s);
  s = await miss(s);
  await study.end(s);
  const day = (await usage('2026-12-04'))!;
  expect(day.countedWordIds).toHaveLength(5);
  expect(day.completedWordIds).toHaveLength(4);
  expect(day.goalMetAt).not.toBeNull(); // no word was ever left to start
});

test('a session is judged by the level it started with', async () => {
  await change({ level: 'intermediate', plan: 'paid', dailyGoal: 10 });
  let s = await start();
  expect(s.level).toBe('intermediate');
  for (let i = 0; i < s.target; i++) {
    const open = await shown(s);
    s = await study.next(await study.answer(open, levelOf(open.current!.wordId) === 'beginner' ? right(open) : 'zzz'));
  }
  await change({ level: 'beginner' });
  expect(s.wordIds).toHaveLength(s.target); // scope unchanged
  await study.end(s);
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull(); // its intermediate words are unfinished
});

test('the last clean answer meets the goal before Continue, and Continue adds nothing twice', async () => {
  let s = await start();
  for (let i = 0; i < 3; i++) s = await answerAndContinue(s);
  const open = await shown(s);
  const last = await study.answer(open, right(open));
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
  const met = (await usage('2026-12-03'))!.goalMetAt;
  await study.next(last);
  expect((await usage('2026-12-03'))!.goalMetAt).toBe(met);
  expect(await db.reviewLogs.count()).toBe(4);
  expect(await db.rewards.count()).toBe(1);
});

test('Home goal: the open session’s goal, then the setting, then the goal it was met with', async () => {
  let s = await answerAndContinue(await start()); // goal 5, one word done
  await change({ dailyGoal: 1 });
  expect((await study.overview()).goal).toBe(5);
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
  s = (await study.getSession(s.sessionId))!;
  await study.end(s);
  let o = await study.overview();
  expect(o.goal).toBe(1);
  expect(o.usage.goalMetAt).not.toBeNull();
  await change({ dailyGoal: 5 });
  o = await study.overview();
  expect(o.goal).toBe(1);
  expect(o.usage.goalMetAt).not.toBeNull();
});

test('lowering the goal with no open session meets the day at once; raising it does not undo it', async () => {
  await change({ dailyGoal: 2 });
  await study.end(await answerAndContinue(await start()));
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
  await change({ dailyGoal: 1 });
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
  expect((await study.overview()).goal).toBe(1);
});

test('extra study uses the goal it started with', async () => {
  await change({ dailyGoal: 2 });
  const s = await answerAndContinue(await start('extraAuto', 3));
  await change({ dailyGoal: 1 });
  expect((await study.overview()).goal).toBe(2);
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull();
  await finish(s);
  expect((await usage('2026-12-03'))!.goalMetAt).not.toBeNull();
});

test('past midnight: yesterday’s session keeps its goal and does not touch today', async () => {
  const s = await answerAndContinue(await start()); // goal 5, one done on 12-03
  await change({ dailyGoal: 1 });
  clock = new Date(2026, 11, 4, 9);
  const o = await study.overview();
  expect(o.goal).toBe(1); // today has no session of its own
  expect(o.usage.completedWordIds).toEqual([]);
  await study.end((await study.getSession(s.sessionId))!);
  expect((await usage('2026-12-03'))!.goalMetAt).toBeNull(); // 1 of 5 on its own date
  expect((await usage('2026-12-04'))?.goalMetAt ?? null).toBeNull();
});

test('never shown, shown but unfinished, and completed words stay distinguishable', async () => {
  let s = await answerAndContinue(await start()); // first word done
  s = await shown(await miss(s)); // second missed, third on screen
  await study.end(s);
  const [done, missed, onScreen, never] = s.wordIds;
  const state = (id: string) => db.wordStates.get(id!);
  expect((await state(done!))!.completedAt).not.toBeNull();
  expect((await state(missed!))!.completedAt).toBeNull();
  expect(await state(onScreen!)).toBeUndefined(); // shown, never answered: only the session and charge record it
  expect(await state(never!)).toBeUndefined();
  expect((await usage('2026-12-03'))!.countedWordIds).toEqual([done, missed, onScreen]);
  // Phase 4: learning state and FSRS card are separate (D-012). Word cards cap a clean answer at Hard (2 days);
  // the miss is Again (1 day). The word only shown gets neither a state nor a card.
  const day = 86_400_000;
  expect((await state(done!))!).toMatchObject({ lastRating: 2, dueAt: clock.getTime() + 2 * day, cardVersion: 1 });
  expect((await state(missed!))!).toMatchObject({ lastRating: 1, dueAt: clock.getTime() + day, cardVersion: 1 });
  expect(await db.fsrsReviews.count()).toBe(2);
  // A new session offers the unfinished words again; the old answers stay.
  const again = await start();
  expect(again.wordIds).toEqual(expect.arrayContaining([missed, onScreen, never]));
  expect((await db.reviewLogs.toArray()).map((l) => [l.wordId, l.verdict])).toEqual([
    [done, 'correct'],
    [missed, 'uncertain'],
  ]);
});

test('two tabs starting and presenting at once make one session and one charge', async () => {
  const other = createStudy(db, content, () => clock);
  await study.settings();
  const [a, b] = await Promise.all([study.start('daily'), other.start('daily')]);
  expect('session' in a && 'session' in b && a.session.sessionId === b.session.sessionId).toBe(true);
  const s = (a as { session: Session }).session;
  const results = await Promise.allSettled([study.present(s), other.present(s)]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect((await usage('2026-12-03'))!.countedWordIds).toHaveLength(1);
  expect(await db.sessions.count()).toBe(1);
});
