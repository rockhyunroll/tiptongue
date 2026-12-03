import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import { expect, test } from 'vitest';
import { Again, createScheduler, eligibility, Good, Hard, reviveCard } from '../../src/domain/learning/fsrs';

const day = 86_400_000;
const t0 = new Date(2026, 11, 3, 12);
const days = (from: Date, to: Date) => (to.getTime() - from.getTime()) / day;

// R-23: the model and settings Korvoca relies on.
test('the scheduler is FSRS-6 with default weights, no short-term steps and no fuzz', async () => {
  const s = await createScheduler();
  expect(s.config.weights).toEqual([...FSRS6_DEFAULT_WEIGHTS]);
  expect(s.config.desiredRetention).toEqual({ 1: 0.9, 2: 0.9, 3: 0.9, 4: 0.9 });
  expect(s.config).toMatchObject({ enableShortTerm: false, enableFuzz: false, maximumInterval: 36500 });
  const first = (grade: number) => s.review({ card: s.newCard({ now: t0 }), grade: grade as 1, now: t0 }).card;
  expect(days(t0, first(Again).dueAt)).toBe(1);
  expect(days(t0, first(Hard).dueAt)).toBe(2);
  expect(days(t0, first(Good).dueAt)).toBe(3);
  expect(days(t0, first(4).dueAt)).toBe(8);
  // Same input, same interval: no fuzz.
  const a = first(Good);
  const later = (card: typeof a) => s.review({ card, grade: Good, now: card.dueAt }).card;
  expect(days(a.dueAt, later(a).dueAt)).toBe(days(a.dueAt, later(structuredClone(a)).dueAt));
});

// R-21 (unit part): IndexedDB keeps Date fields, so a stored card can be reviewed again.
test('a card read back from IndexedDB keeps its dates and can be reviewed', async () => {
  const s = await createScheduler();
  const card = s.review({ card: s.newCard({ now: t0 }), grade: Good, now: t0 }).card;
  const db = new Dexie('fsrs-roundtrip');
  db.version(1).stores({ cards: 'id' });
  await db.table('cards').put({ id: 'a', card });
  const back = (await db.table('cards').get('a')).card;
  expect(back.dueAt).toBeInstanceOf(Date);
  expect(back.lastReviewAt).toBeInstanceOf(Date);
  expect(back).toEqual(card);
  const next = s.review({ card: back, grade: Good, now: back.dueAt }).card;
  expect(next.reps).toBe(2);
  await db.delete();
});

// R-22: JSON turns dates into strings; review() refuses them until revived.
test('a card from JSON needs reviving, and a bad date is refused', async () => {
  const s = await createScheduler();
  const card = s.review({ card: s.newCard({ now: t0 }), grade: Good, now: t0 }).card;
  const json = JSON.parse(JSON.stringify(card));
  expect(() => s.review({ card: json, grade: Good, now: card.dueAt })).toThrow('Expected valid Date fields');
  const revived = reviveCard(json);
  expect(revived).toEqual(card);
  expect(s.review({ card: revived, grade: Good, now: card.dueAt }).card.reps).toBe(2);
  expect(() => reviveCard({ ...json, dueAt: 'not a date' })).toThrow('invalid card date');
  expect(reviveCard({ ...JSON.parse(JSON.stringify(s.newCard({ now: t0 }))) }).lastReviewAt).toBeNull();
});

// R-24: due by local date; the same day before the due time is due; the day before is not.
test('due is judged by the local date of the evidence; older evidence never applies', async () => {
  const s = await createScheduler();
  const card = s.review({ card: s.newCard({ now: t0 }), grade: Good, now: t0 }).card; // due 12-06 12:00
  expect(eligibility(null, t0)).toBe('apply');
  expect(eligibility(card, new Date(2026, 11, 6, 0, 1))).toBe('apply');
  expect(eligibility(card, new Date(2026, 11, 5, 23, 59))).toBe('notDue');
  expect(eligibility(card, t0)).toBe('superseded');
  expect(eligibility(card, new Date(t0.getTime() - 1000))).toBe('superseded');
});
