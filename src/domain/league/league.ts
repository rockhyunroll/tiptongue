import type { DailyUsage, LeagueWeek } from '../../data/types';
import { addDays } from '../growth/growth';

// Virtual league (docs/13 3.6, D-020). The other players are simulated and must be labelled so in the UI.

export type Tier = LeagueWeek['tier'];
export const TIERS: Tier[] = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];
export const POINTS_PER_WORD = 10;
export const PROMOTE = 3;
export const DEMOTE = 2;
export const PLAYERS = 10;

/** Final weekly score range of the virtual players, per tier (initial draft). */
export const RIVAL_RANGE: Record<Tier, [number, number]> = {
  bronze: [30, 250],
  silver: [60, 320],
  gold: [100, 400],
  platinum: [150, 480],
  diamond: [200, 560],
};

const NAMES = ['Ari', 'Bo', 'Cami', 'Dae', 'Eun', 'Finn', 'Gyu', 'Hana', 'Ivo', 'Jin', 'Kai', 'Lea', 'Min', 'Noa', 'Oli', 'Paz', 'Rin', 'Sol', 'Tae', 'Uma', 'Vic', 'Woo', 'Yuna', 'Zed'];

/** The Monday (local date) of the week holding `date`. Weeks run Monday 00:00 to Sunday 24:00, device time. */
export function weekOf(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y!, m! - 1, d!).getDay(); // 0 = Sunday
  return addDays(date, -((day + 6) % 7));
}

/** Learner's score: words rewarded that week (by actual completion date, once per word per day) × 10. */
export const weekScore = (usages: DailyUsage[], weekKey: string) =>
  usages
    .filter((u) => u.localDate >= weekKey && u.localDate <= addDays(weekKey, 6))
    .reduce((sum, u) => sum + u.rewardedWordIds.length * POINTS_PER_WORD, 0);

/** Share of the week gone by at `at`, 0–1. */
export function elapsed(weekKey: string, at: Date) {
  const [y, m, d] = weekKey.split('-').map(Number);
  const start = new Date(y!, m! - 1, d!).getTime();
  const end = new Date(y!, m! - 1, d! + 7).getTime(); // real length, so a DST week still ends at Monday 00:00
  return Math.min(1, Math.max(0, (at.getTime() - start) / (end - start)));
}

function seeded(text: string) {
  let seed = 0;
  for (const c of text) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 9 virtual players of a week and tier, fixed by seed; their scores grow as the week goes by. */
export function rivals(weekKey: string, tier: Tier, share: number) {
  const rand = seeded(`${weekKey}:${tier}`);
  const names = NAMES.map((n) => [rand(), n] as const).sort((a, b) => a[0] - b[0]);
  const [min, max] = RIVAL_RANGE[tier];
  return names.slice(0, PLAYERS - 1).map(([, name]) => {
    const final = min + Math.round((rand() * (max - min)) / 10) * 10;
    return { name, score: Math.round(final * share), virtual: true as const };
  });
}

export interface Standing {
  name: string;
  score: number;
  virtual: boolean;
  rank: number;
}

/** Ranked table. Ties: the learner above virtual players; virtual players by name. */
export function standings(score: number, others: { name: string; score: number }[]): Standing[] {
  return [{ name: 'You', score, virtual: false }, ...others.map((o) => ({ ...o, virtual: true }))]
    .sort((a, b) => b.score - a.score || Number(a.virtual) - Number(b.virtual) || a.name.localeCompare(b.name))
    .map((s, i) => ({ ...s, rank: i + 1 }));
}

/** Top 3 up, bottom 2 down; Bronze has no way down and Diamond no way up. */
export function nextTier(tier: Tier, rank: number): Tier {
  const i = TIERS.indexOf(tier);
  if (rank <= PROMOTE) return TIERS[Math.min(i + 1, TIERS.length - 1)]!;
  if (rank > PLAYERS - DEMOTE) return TIERS[Math.max(i - 1, 0)]!;
  return tier;
}

/**
 * Closes every week from `firstWeek` up to the one before `today` not closed yet, in order.
 * A week with no score is "not taken part": the tier stays. Returns only the new rows.
 */
export function closeWeeks(closed: LeagueWeek[], usages: DailyUsage[], firstWeek: string, today: string): LeagueWeek[] {
  const done = [...closed].sort((a, b) => a.weekKey.localeCompare(b.weekKey));
  const last = done.at(-1);
  let tier: Tier = last?.nextTier ?? 'bronze';
  let week = last ? addDays(last.weekKey, 7) : firstWeek;
  const current = weekOf(today);
  const out: LeagueWeek[] = [];
  for (; week < current; week = addDays(week, 7)) {
    const score = weekScore(usages, week);
    const rank = score ? standings(score, rivals(week, tier, 1)).find((s) => !s.virtual)!.rank : null;
    const after = rank ? nextTier(tier, rank) : tier;
    out.push({ weekKey: week, tier, scoredKeys: [], rivals: [], finalized: true, score, rank, nextTier: after });
    tier = after;
  }
  return out;
}
