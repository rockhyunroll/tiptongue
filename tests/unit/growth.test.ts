import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createGrowth, type Growth } from '../../src/data/growth';
import { createStudy, type Study } from '../../src/data/study';
import type { DailyUsage, LeagueWeek, Session } from '../../src/data/types';
import { addDays, currentStreak, earnedBadges, longestStreak, regionAt, type Progress } from '../../src/domain/growth/growth';
import { emptyUsage } from '../../src/domain/learning/usage';
import { closeWeeks, elapsed, nextTier, RIVAL_RANGE, rivals, standings, weekOf, weekScore } from '../../src/domain/league/league';

// Phase 6 growth: stairs, regions, streak, badges, virtual league (docs/13, D-020).

const day = (localDate: string, met: boolean, rewarded = 0): DailyUsage => ({
  ...emptyUsage(localDate, 5),
  completedWordIds: met ? ['w'] : [],
  rewardedWordIds: Array.from({ length: rewarded }, (_, i) => `w${i}`),
  goalMetAt: met ? 1 : null,
});

// ---- Pure rules ----
test('regions start at 0, 30, 100, 200, 350 stairs and the stairs go on after the last', () => {
  expect([0, 29, 30, 99, 100, 199, 200, 349, 350, 5000].map(regionAt)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('addDays crosses month and year ends', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
});

test('streak: goal days in a row; today not met yet does not break it; a missed yesterday does', () => {
  const days = [day('2026-12-01', true), day('2026-12-02', true)];
  expect(currentStreak(days, '2026-12-02')).toBe(2);
  expect(currentStreak(days, '2026-12-03')).toBe(2); // today still open
  expect(currentStreak([...days, day('2026-12-03', true)], '2026-12-03')).toBe(3);
  expect(currentStreak(days, '2026-12-04')).toBe(0); // yesterday missed
});

test('streak: studying without meeting the goal does not count; a goal met by the shortage rule does', () => {
  const shortage = { ...day('2026-12-02', true), completedWordIds: ['w'], goalSnapshot: 5 }; // 1 of 5, met (D-011)
  expect(currentStreak([day('2026-12-01', true), shortage], '2026-12-02')).toBe(2);
  expect(currentStreak([day('2026-12-01', true), day('2026-12-02', false)], '2026-12-02')).toBe(1);
  expect(currentStreak([day('2026-12-01', true), day('2026-12-02', false)], '2026-12-03')).toBe(0);
});

test('longest streak finds the best run, across a month end', () => {
  const days = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-03'].map((d) => day(d, true));
  expect(longestStreak(days)).toBe(3);
  expect(longestStreak([])).toBe(0);
});

test('badges at each boundary', () => {
  const none: Progress = { sessionsCompleted: 0, longestStreak: 0, completedWords: 0, reviewsDone: 0, stairs: 0 };
  expect(earnedBadges(none)).toEqual([]);
  expect(earnedBadges({ ...none, sessionsCompleted: 1, longestStreak: 2, completedWords: 9, stairs: 29 })).toEqual(['first-steps']);
  expect(earnedBadges({ sessionsCompleted: 1, longestStreak: 30, completedWords: 100, reviewsDone: 1, stairs: 30 })).toEqual([
    'first-steps', 'streak-3', 'streak-7', 'streak-30', 'words-10', 'words-50', 'words-100', 'first-review', 'new-region',
  ]);
  expect(earnedBadges({ ...none, longestStreak: 7, completedWords: 50 })).toEqual(['streak-3', 'streak-7', 'words-10', 'words-50']);
});

test('weeks run Monday to Sunday: Sunday 23:59 and Monday 00:00 are in different weeks', () => {
  expect(weekOf('2026-12-03')).toBe('2026-11-30'); // Thursday
  expect(weekOf('2026-11-30')).toBe('2026-11-30'); // Monday
  expect(weekOf('2026-12-06')).toBe('2026-11-30'); // Sunday
  expect(weekOf('2026-12-07')).toBe('2026-12-07');
  expect(elapsed('2026-11-30', new Date(2026, 11, 6, 23, 59))).toBeLessThan(1);
  expect(elapsed('2026-11-30', new Date(2026, 11, 7, 0, 0))).toBe(1);
  expect(elapsed('2026-11-30', new Date(2026, 10, 30, 0, 0))).toBe(0);
});

test('weekly score: rewarded words of that week × 10', () => {
  const usages = [day('2026-11-29', true, 5), day('2026-11-30', true, 3), day('2026-12-06', true, 2), day('2026-12-07', true, 4)];
  expect(weekScore(usages, '2026-11-30')).toBe(50);
});

test('virtual players: fixed by week and tier, inside the range, growing through the week', () => {
  const end = rivals('2026-11-30', 'silver', 1);
  expect(end).toHaveLength(9);
  expect(rivals('2026-11-30', 'silver', 1)).toEqual(end);
  expect(new Set(end.map((r) => r.name)).size).toBe(9);
  const [min, max] = RIVAL_RANGE.silver;
  for (const r of end) expect(r.score >= min && r.score <= max).toBe(true);
  const mid = rivals('2026-11-30', 'silver', 0.5);
  mid.forEach((r, i) => expect(r.score).toBeLessThanOrEqual(end[i]!.score));
  expect(rivals('2026-11-30', 'silver', 0).every((r) => r.score === 0)).toBe(true);
  expect(rivals('2026-12-07', 'silver', 1)).not.toEqual(end);
});

test('standings: the learner wins a tie; virtual players by name', () => {
  const t = standings(100, [{ name: 'Zed', score: 100 }, { name: 'Ari', score: 100 }, { name: 'Bo', score: 200 }]);
  expect(t.map((s) => [s.name, s.rank])).toEqual([['Bo', 1], ['You', 2], ['Ari', 3], ['Zed', 4]]);
  expect(t.find((s) => s.name === 'You')!.virtual).toBe(false);
});

test('promotion and demotion: top 3 up, bottom 2 down; Bronze and Diamond ends hold', () => {
  expect([1, 3, 4, 8, 9, 10].map((r) => nextTier('gold', r))).toEqual(['platinum', 'platinum', 'gold', 'gold', 'silver', 'silver']);
  expect(nextTier('bronze', 10)).toBe('bronze');
  expect(nextTier('diamond', 1)).toBe('diamond');
});

test('closing weeks: in order, a week without score keeps the tier, closed weeks are not closed again', () => {
  const usages = [day('2026-11-16', true, 35), day('2026-11-30', true, 1)];
  const weeks = closeWeeks([], usages, '2026-11-16', '2026-12-08');
  expect(weeks.map((w) => w.weekKey)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  expect(weeks[0]).toMatchObject({ tier: 'bronze', score: 350, rank: 1, nextTier: 'silver', finalized: true });
  expect(weeks[1]).toMatchObject({ tier: 'silver', score: 0, rank: null, nextTier: 'silver' }); // not taken part
  expect(weeks[2]).toMatchObject({ tier: 'silver', score: 10, rank: 10, nextTier: 'bronze' });
  expect(closeWeeks(weeks, usages, '2026-11-16', '2026-12-08')).toEqual([]);
  expect(closeWeeks(weeks, usages, '2026-11-16', '2026-12-15').map((w) => [w.weekKey, w.tier])).toEqual([['2026-12-07', 'bronze']]);
  expect(closeWeeks([], usages, '2026-12-07', '2026-12-08')).toEqual([]); // the current week stays open
});

// ---- Storage (fake clock) ----
let db: KorvocaDb;
let study: Study;
let growth: Growth;
let clock: Date;
let n = 0;
beforeEach(() => {
  db = createDb(`growth-${n++}`);
  clock = new Date(2026, 11, 3, 12);
  study = createStudy(db, content, () => clock);
  growth = createGrowth(db, content, () => clock);
});
afterEach(() => db.delete());

const right = (s: Session) => content.questions.find((q) => q.questionId === s.current!.questionId)!.expectedAnswer;
async function start(type: Parameters<Study['start']>[0] = 'daily', count = 0) {
  const result = await study.start(type, count);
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

test('a finished session: stairs climb once, and the climb is not shown again after it is marked', async () => {
  await finish(await start());
  expect(await growth.stairs()).toMatchObject({ total: 4, from: 0, region: 0, next: 30 });
  expect(await growth.stairs()).toMatchObject({ total: 4, from: 0 }); // not shown yet: still pending after a reload
  await growth.markShown();
  expect(await growth.stairs()).toMatchObject({ total: 4, from: 4 });
  expect((await db.rewards.toArray())[0]!.shownAt).toBe(clock.getTime());
});

test('an ended session earns no stairs and no badge', async () => {
  let s = await start();
  const open = await study.present(s);
  if (open === 'limit') throw new Error('limit');
  s = await study.next(await study.answer(open, right(open)));
  await study.end(s);
  expect((await growth.stairs()).total).toBe(0);
  expect(await db.achievements.count()).toBe(0);
});

test('session completion awards badges in the same transaction, once', async () => {
  await finish(await start());
  expect((await db.achievements.toArray()).map((a) => [a.badgeId, a.earnedAt])).toEqual([['first-steps', clock.getTime()]]);
  clock = new Date(2026, 11, 3, 13);
  await growth.report();
  expect((await db.achievements.toArray()).map((a) => a.earnedAt)).toEqual([new Date(2026, 11, 3, 12).getTime()]);
});

test('records from before badges get them once on opening, and nothing else changes', async () => {
  // Earlier phases: three goal days, a finished session, 30 stairs.
  await db.dailyUsage.bulkAdd(['2026-11-29', '2026-11-30', '2026-12-01'].map((d) => day(d, true, 10)));
  await db.rewards.add({ rewardId: 'old', wordIds: [], steps: 30, grantedAt: 0, shownAt: null });
  await db.sessions.add({ sessionId: 'old', status: 'completed' } as Session);
  const before = JSON.stringify([await db.dailyUsage.toArray(), await db.rewards.toArray(), await db.sessions.toArray()]);
  const report = await growth.report();
  expect(report.badges.filter((b) => b.earnedAt).map((b) => b.id)).toEqual(['first-steps', 'streak-3', 'new-region']);
  expect(report).toMatchObject({ streak: 0, longest: 3 }); // last goal day was two days ago
  await growth.report();
  expect(await db.achievements.count()).toBe(3);
  expect(JSON.stringify([await db.dailyUsage.toArray(), await db.rewards.toArray(), await db.sessions.toArray()])).toBe(before);
});

test('league: this week is open; after Sunday the week is closed once with its tier result', async () => {
  await finish(await start()); // 4 words on Thursday 2026-12-03
  let league = await growth.league();
  expect(league).toMatchObject({ weekKey: '2026-11-30', tier: 'bronze', last: null });
  expect(league.table.find((s) => !s.virtual)!.score).toBe(40);
  expect(league.table).toHaveLength(10);
  expect(await db.leagueWeeks.count()).toBe(0);

  clock = new Date(2026, 11, 6, 23, 59); // Sunday: still open
  expect((await growth.league()).weekKey).toBe('2026-11-30');
  expect(await db.leagueWeeks.count()).toBe(0);

  clock = new Date(2026, 11, 7, 0, 0); // Monday
  league = await growth.league();
  const closed = (await db.leagueWeeks.toArray()) as LeagueWeek[];
  expect(closed.map((w) => [w.weekKey, w.score, w.finalized])).toEqual([['2026-11-30', 40, true]]);
  expect(league.weekKey).toBe('2026-12-07');
  expect(league.tier).toBe(closed[0]!.nextTier);
  expect(league.table.every((s) => s.score === 0)).toBe(true); // nobody has scored yet this week
  await growth.league();
  expect(await db.leagueWeeks.count()).toBe(1);
});

test('league: weeks away are closed in order and keep the tier', async () => {
  await finish(await start());
  clock = new Date(2026, 11, 28, 9); // three weeks later
  await growth.league();
  const weeks = (await db.leagueWeeks.toArray()).sort((a, b) => a.weekKey.localeCompare(b.weekKey));
  expect(weeks.map((w) => [w.weekKey, w.rank === null])).toEqual([
    ['2026-11-30', false],
    ['2026-12-07', true],
    ['2026-12-14', true],
    ['2026-12-21', true],
  ]);
  expect(new Set(weeks.slice(1).map((w) => w.tier))).toEqual(new Set([weeks[0]!.nextTier]));
});

// ---- Stair path (D-021) ----
test('stair path: zigzag turns after 1–6 stairs, stays on screen, does not repeat a fixed pattern, same every time', async () => {
  const { stairX } = await import('../../src/features/home/stair-art');
  const xs = Array.from({ length: 600 }, (_, i) => stairX(i));
  const runs: number[] = [];
  let run = 1;
  for (let i = 1; i < xs.length; i++) {
    expect(Math.abs(xs[i]! - xs[i - 1]!)).toBe(16);
    expect(xs[i]! >= 10 && xs[i]! <= 140).toBe(true);
    if (i > 1 && Math.sign(xs[i]! - xs[i - 1]!) !== Math.sign(xs[i - 1]! - xs[i - 2]!)) {
      runs.push(run);
      run = 1;
    } else if (i > 1) run++;
  }
  expect(Math.max(...runs)).toBeLessThanOrEqual(6);
  expect(new Set(runs).size).toBeGreaterThan(3);
  for (let period = 1; period <= 20; period++) expect(runs.slice(0, 40)).not.toEqual(runs.slice(period, period + 40));
  expect(stairX(123)).toBe(xs[123]);
});
