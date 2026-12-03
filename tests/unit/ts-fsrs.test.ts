import { DefaultScheduler, Rating } from 'ts-fsrs';
import { expect, test } from 'vitest';

// Compatibility check of the installed library only; Korvoca scheduling rules come in Phase 4.
const now = new Date('2026-01-01T00:00:00Z');
const day = 86_400_000;

test.each([
  ['FSRS-6', 'fsrs-6'],
  ['FSRS-7', 'fsrs-7'],
])('%s reviews a new card and survives JSON storage', async (version, name) => {
  const scheduler = await DefaultScheduler({ version: version as 'FSRS-7', desiredRetention: 0.9, enableShortTerm: false, enableFuzz: false });
  expect(scheduler.definition.model.name).toBe(name);
  const { card } = scheduler.review({ card: scheduler.newCard({ now }), grade: Rating.Good, now });
  expect(card.dueAt.getTime() - now.getTime()).toBeGreaterThan(day);
  const stored = JSON.parse(JSON.stringify(card));
  expect(stored.stability).toBe(card.stability);
});

test('default model is FSRS-7, where Again is due within a minute even without short-term steps', async () => {
  const scheduler = await DefaultScheduler({ enableShortTerm: false });
  expect(scheduler.definition.model.name).toBe('fsrs-7');
  const { card } = scheduler.review({ card: scheduler.newCard({ now }), grade: Rating.Again, now });
  expect(card.dueAt.getTime() - now.getTime()).toBeLessThan(60_000);
});
