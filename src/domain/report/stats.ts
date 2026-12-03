import type { DailyUsage, Level, WordState } from '../../data/types';
import { addDays } from '../growth/growth';
import type { WordRow } from './rows';

// Report statistics from real records (D-023). Study time is not measured, so it is not shown.

export const DAYS_SHOWN = 14;

/** Words completed (answered cleanly at least once), in total and per level. */
export function completedWords(states: WordState[], levelOf: (wordId: string) => Level | undefined) {
  const done = states.filter((w) => w.completedAt);
  const byLevel: Record<Level, number> = { beginner: 0, intermediate: 0, advanced: 0 };
  for (const w of done) {
    const level = levelOf(w.wordId);
    if (level) byLevel[level]++;
  }
  return { total: done.length, byLevel };
}

/** Words completed on each of the last 14 days (by session start date, like the daily goal), oldest first. */
export function dailyCompleted(usages: DailyUsage[], today: string) {
  const byDate = new Map(usages.map((u) => [u.localDate, u.completedWordIds.length]));
  return Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const date = addDays(today, i - DAYS_SHOWN + 1);
    return { date, words: byDate.get(date) ?? 0 };
  });
}

/** Share of session × word rows whose first answer, before any hint, was right. null with no answers yet. */
export function firstTryRate(rows: WordRow[]) {
  return rows.length ? rows.filter((r) => r.firstTryCorrect).length / rows.length : null;
}

/** Every day of the month holding `today`: studied (a word completed) and goal met. */
export function calendar(usages: DailyUsage[], today: string) {
  const [y, m] = today.split('-').map(Number);
  const days = new Date(y!, m!, 0).getDate();
  const byDate = new Map(usages.map((u) => [u.localDate, u]));
  return Array.from({ length: days }, (_, i) => {
    const date = `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
    const u = byDate.get(date);
    return { date, studied: Boolean(u?.completedWordIds.length), goalMet: Boolean(u?.goalMetAt) };
  });
}
