import type { DailyUsage } from '../../data/types';
import { localDate } from '../learning/usage';

// Stairs, regions, streak and badges (docs/13 3, D-020). Everything here is computed from stored records.

/** Stairs needed to reach each region (initial draft, D-020). After the last one the stairs go on. */
export const REGIONS = [
  { from: 0, name: 'Cloud Garden' },
  // Regions 2–5 follow Korean tales (D-045): Mt. Baekdu, the moon rabbit, the magpie bridge, the heavenly palace.
  { from: 30, name: 'Mt. Baekdu' },
  { from: 100, name: 'Moon Realm' },
  { from: 200, name: 'Milky Way' },
  { from: 350, name: 'Heavenly Palace' },
] as const;

/** Index into REGIONS for a stair count. */
export const regionAt = (stairs: number) => REGIONS.findLastIndex((r) => stairs >= r.from);

/** The local date `days` away from a 'YYYY-MM-DD' date. */
export function addDays(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y!, m! - 1, d! + days));
}

/** Days whose daily goal was met (shortage rule included, D-011). */
const goalDays = (usages: DailyUsage[]) => new Set(usages.filter((u) => u.goalMetAt).map((u) => u.localDate));

/** Consecutive goal days up to today, or up to yesterday while today is not met yet. A missed yesterday is 0. */
export function currentStreak(usages: DailyUsage[], today: string) {
  const days = goalDays(usages);
  let day = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/** The longest run of consecutive goal days ever. */
export function longestStreak(usages: DailyUsage[]) {
  const days = goalDays(usages);
  let best = 0;
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue; // not the start of a run
    let n = 0;
    while (days.has(addDays(day, n))) n++;
    best = Math.max(best, n);
  }
  return best;
}

export const BADGES = [
  { id: 'first-steps', name: 'First steps', rule: 'Finish your first session' },
  { id: 'streak-3', name: '3-day streak', rule: 'Reach your daily goal 3 days in a row' },
  { id: 'streak-7', name: '7-day streak', rule: 'Reach your daily goal 7 days in a row' },
  { id: 'streak-30', name: '30-day streak', rule: 'Reach your daily goal 30 days in a row' },
  { id: 'words-10', name: '10 words', rule: 'Complete 10 words' },
  { id: 'words-50', name: '50 words', rule: 'Complete 50 words' },
  { id: 'words-100', name: '100 words', rule: 'Complete 100 words' },
  { id: 'first-review', name: 'First review', rule: 'Finish a due review' },
  { id: 'new-region', name: 'New region', rule: `Reach ${REGIONS[1].name}` },
] as const;

export type BadgeId = (typeof BADGES)[number]['id'];

export interface Progress {
  sessionsCompleted: number;
  longestStreak: number;
  completedWords: number;
  reviewsDone: number;
  stairs: number;
}

/** Badges whose condition the records meet. Earned badges are never taken back (checked by the caller). */
export function earnedBadges(p: Progress): BadgeId[] {
  const met: [BadgeId, boolean][] = [
    ['first-steps', p.sessionsCompleted >= 1],
    ['streak-3', p.longestStreak >= 3],
    ['streak-7', p.longestStreak >= 7],
    ['streak-30', p.longestStreak >= 30],
    ['words-10', p.completedWords >= 10],
    ['words-50', p.completedWords >= 50],
    ['words-100', p.completedWords >= 100],
    ['first-review', p.reviewsDone >= 1],
    ['new-region', regionAt(p.stairs) >= 1],
  ];
  return met.filter(([, ok]) => ok).map(([id]) => id);
}
