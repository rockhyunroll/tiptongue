import { DefaultScheduler, Rating } from 'ts-fsrs';
import { localDate } from './usage';

// Fixed in code, never read from settings or a tab (docs/11 1.3, D-016).
export const FSRS_CONFIG = {
  version: 'FSRS-6',
  desiredRetention: 0.9,
  enableShortTerm: false,
  enableFuzz: false,
} as const;
export const FSRS_MODEL = 'FSRS-6';

export const createScheduler = () => DefaultScheduler(FSRS_CONFIG);
export type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
export type FsrsCard = ReturnType<Scheduler['newCard']>;

/** ts-fsrs Rating values. Korvoca never grants Easy (D-016). */
export const Again = 1;
export const Hard = 2;
export const Good = 3;
export type Grade3 = typeof Again | typeof Hard | typeof Good;
// Guard against a library renumbering.
if (Rating.Again !== Again || Rating.Hard !== Hard || Rating.Good !== Good) throw new Error('ts-fsrs Rating changed');

const DAY = 86_400_000;

/** Due by date: from the start of the due date's local day (docs/11 2.6). */
export const dueDate = (card: FsrsCard) => localDate(card.dueAt);

export type Eligibility = 'apply' | 'notDue' | 'superseded';

/** Whether a rating whose evidence happened at `evidenceAt` may change the stored card. */
export function eligibility(card: FsrsCard | null, evidenceAt: Date): Eligibility {
  if (!card) return 'apply'; // a word without a card always gets its first one
  if (card.lastReviewAt && evidenceAt.getTime() <= card.lastReviewAt.getTime()) return 'superseded';
  return dueDate(card) > localDate(evidenceAt) ? 'notDue' : 'apply';
}

/** Probability of recall now; lower comes first among due reviews. */
export function recall(scheduler: Scheduler, card: FsrsCard, now: Date): number {
  if (!card.lastReviewAt) return 0;
  return scheduler.model.forgettingCurve(card, Math.max(0, (now.getTime() - card.lastReviewAt.getTime()) / DAY));
}

const DATE_FIELDS = ['dueAt', 'lastReviewAt'] as const;

/**
 * Cards from JSON (export files, fixtures) carry dates as strings, which review() rejects.
 * IndexedDB keeps Date objects and needs no revival.
 */
export function reviveCard(raw: Record<string, unknown>): FsrsCard {
  const card: Record<string, unknown> = { ...raw };
  for (const key of DATE_FIELDS) {
    const value = raw[key];
    if (value === null || (key === 'lastReviewAt' && value === undefined)) continue;
    const date = typeof value === 'string' || typeof value === 'number' ? new Date(value) : value;
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) throw new Error(`invalid card date ${key}`);
    card[key] = date;
  }
  return card as unknown as FsrsCard;
}
