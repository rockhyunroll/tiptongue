import { BADGES, currentStreak, earnedBadges, longestStreak, REGIONS, regionAt } from '../domain/growth/growth';
import { localDate } from '../domain/learning/usage';
import { wordRows } from '../domain/report/rows';
import { calendar, completedWords, dailyCompleted, firstTryRate } from '../domain/report/stats';
import type { Content } from './content';
import { closeWeeks, elapsed, rivals, standings, weekOf, weekScore } from '../domain/league/league';
import type { KorvocaDb } from './db';

/** Tables awardBadges reads and writes; a caller's transaction must include them all. */
export const badgeTables = (db: KorvocaDb) => [db.sessions, db.dailyUsage, db.wordStates, db.fsrsReviews, db.rewards, db.achievements];

/**
 * Adds every badge the records meet and that is not stored yet (docs/13 3.5). Never removes one.
 * Run in the session-completion transaction, and on opening the app for records made before badges existed.
 */
export function awardBadges(db: KorvocaDb, at: number) {
  return db.transaction('rw', badgeTables(db), async () => {
    const usages = await db.dailyUsage.toArray();
    const ids = earnedBadges({
      sessionsCompleted: await db.sessions.where('status').equals('completed').count(),
      longestStreak: longestStreak(usages),
      completedWords: (await db.wordStates.toArray()).filter((w) => w.completedAt).length,
      // A rating applied to a card that already existed: a due review was done.
      reviewsDone: (await db.fsrsReviews.toArray()).filter((r) => r.applied && r.cardBefore).length,
      stairs: (await db.rewards.toArray()).reduce((sum, r) => sum + r.steps, 0),
    });
    const have = new Set((await db.achievements.toArray()).map((a) => a.badgeId));
    await db.achievements.bulkAdd(ids.filter((id) => !have.has(id)).map((badgeId) => ({ badgeId, earnedAt: at })));
  });
}

/** Growth for Home, League and Report (Phase 6). Totals are computed from records, not stored. */
export function createGrowth(db: KorvocaDb, content: Content, now: () => Date = () => new Date()) {
  const levelOf = (id: string) => content.vocabulary.find((v) => v.wordId === id)?.level;
  return {
    /** Stairs one finished session earned. */
    steps: async (sessionId: string) => (await db.rewards.get(sessionId))?.steps ?? 0,

    /** Stairs now, and where the climb not yet shown starts. */
    async stairs() {
      await awardBadges(db, now().getTime());
      const rewards = await db.rewards.toArray();
      const total = rewards.reduce((sum, r) => sum + r.steps, 0);
      const unseen = rewards.filter((r) => r.shownAt === null).reduce((sum, r) => sum + r.steps, 0);
      const streak = currentStreak(await db.dailyUsage.toArray(), localDate(now()));
      return { streak, total, from: total - unseen, region: regionAt(total), next: REGIONS[regionAt(total) + 1]?.from ?? null };
    },

    /** The climb was shown (or skipped): it is not played again. */
    markShown: () =>
      db.rewards
        .filter((r) => r.shownAt === null)
        .modify({ shownAt: now().getTime() }),

    async report() {
      await awardBadges(db, now().getTime());
      const usages = await db.dailyUsage.toArray();
      const earned = new Map((await db.achievements.toArray()).map((a) => [a.badgeId, a.earnedAt]));
      const today = localDate(now());
      const rows = wordRows(await db.reviewLogs.toArray(), await db.sessions.toArray(), [], levelOf);
      return {
        words: completedWords(await db.wordStates.toArray(), levelOf),
        daily: dailyCompleted(usages, today),
        firstTry: firstTryRate(rows),
        answered: rows.length,
        calendar: calendar(usages, today),
        streak: currentStreak(usages, today),
        longest: longestStreak(usages),
        badges: BADGES.map((b) => ({ ...b, earnedAt: earned.get(b.id) ?? null })),
      };
    },

    /** Closes finished weeks, then this week's table. */
    league() {
      return db.transaction('rw', db.leagueWeeks, db.dailyUsage, async () => {
        const at = now();
        const today = localDate(at);
        const usages = await db.dailyUsage.toArray();
        const first = usages.map((u) => u.localDate).sort()[0];
        const closed = await db.leagueWeeks.toArray();
        const added = closeWeeks(closed, usages, weekOf(first ?? today), today);
        await db.leagueWeeks.bulkPut(added);
        const all = [...closed, ...added].sort((a, b) => a.weekKey.localeCompare(b.weekKey));
        const last = all.at(-1);
        const weekKey = weekOf(today);
        const tier = last?.nextTier ?? 'bronze';
        return {
          weekKey,
          tier,
          table: standings(weekScore(usages, weekKey), rivals(weekKey, tier, elapsed(weekKey, at))),
          last: last ?? null,
        };
      });
    },
  };
}

export type Growth = ReturnType<typeof createGrowth>;
