import { expect, test } from 'vitest';
import { chargeWord, claimRewards, emptyUsage, localDate } from '../../src/domain/learning/usage';

const day = (date: string) => emptyUsage(date, 5);

test('local date changes at device midnight', () => {
  expect(localDate(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
  expect(localDate(new Date(2027, 0, 1, 0, 0, 0))).toBe('2027-01-01');
});

test('free limit: 5 distinct words, a word is charged once', () => {
  let usage = day('2026-12-03');
  for (const id of ['a', 'b', 'c', 'd', 'e', 'a']) usage = chargeWord(usage, id, 'free')!;
  expect(usage.countedWordIds).toHaveLength(5);
  expect(chargeWord(usage, 'f', 'free')).toBeNull();
  expect(chargeWord(usage, 'a', 'free')).toBe(usage);
  expect(chargeWord(usage, 'f', 'paid')!.countedWordIds).toHaveLength(6);
});

test('resumed session charges its start date, leaving the new day untouched', () => {
  const start = chargeWord(day('2026-12-03'), 'a', 'free')!;
  const today = day('2026-12-04');
  const resumed = chargeWord(chargeWord(start, 'a', 'free')!, 'b', 'free')!;
  expect(resumed.countedWordIds).toEqual(['a', 'b']);
  expect(today.countedWordIds).toEqual([]);
});

test('a word is rewarded once per date, again on another date', () => {
  const first = claimRewards(day('2026-12-03'), ['a', 'a', 'b']);
  expect(first.rewarded).toEqual(['a', 'b']);
  expect(claimRewards(first.usage, ['a', 'b']).rewarded).toEqual([]);
  expect(claimRewards(day('2026-12-04'), ['a']).rewarded).toEqual(['a']);
  expect(claimRewards(first.usage, []).rewarded).toEqual([]);
});
