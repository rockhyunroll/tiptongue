import type { DailyUsage, UserSettings } from '../../data/types';

export const FREE_DAILY_WORDS = 5;

/** Device-local calendar date. */
export const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Free limit, daily goal and streak use the row of the session's learningDate.
// Stair and league rewards use the row of the date the word was actually completed.

/** Call when a word is first shown. Returns null if the free limit blocks it. */
export function chargeWord(usage: DailyUsage, wordId: string, plan: UserSettings['plan']): DailyUsage | null {
  if (usage.countedWordIds.includes(wordId)) return usage;
  if (plan === 'free' && usage.countedWordIds.length >= FREE_DAILY_WORDS) return null;
  return { ...usage, countedWordIds: [...usage.countedWordIds, wordId] };
}

export const emptyUsage = (date: string, goal: number): DailyUsage => ({
  localDate: date,
  countedWordIds: [],
  completedWordIds: [],
  rewardedWordIds: [],
  goalSnapshot: goal,
  goalMetAt: null,
});

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

export const markCompleted = (usage: DailyUsage, wordIds: string[]): DailyUsage => ({
  ...usage,
  completedWordIds: union(usage.completedWordIds, wordIds),
});

/** `rewarded` holds the words not yet rewarded on that date: only they earn stairs. */
export function claimRewards(usage: DailyUsage, wordIds: string[]): { usage: DailyUsage; rewarded: string[] } {
  const rewarded = union([], wordIds).filter((id) => !usage.rewardedWordIds.includes(id));
  return { usage: { ...usage, rewardedWordIds: union(usage.rewardedWordIds, rewarded) }, rewarded };
}
