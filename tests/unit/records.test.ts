import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createOnboarding } from '../../src/data/onboarding';
import { createRecords, type Records } from '../../src/data/records';
import { createStudy, type Study } from '../../src/data/study';
import type { DailyUsage, Session, WordState } from '../../src/data/types';
import { emptyUsage } from '../../src/domain/learning/usage';
import { exportSchema, toCsv } from '../../src/domain/report/export-format';
import { calendar, completedWords, dailyCompleted, firstTryRate } from '../../src/domain/report/stats';

// Phase 7: reset, export and report statistics (docs/14, D-023).
let db: KorvocaDb;
let study: Study;
let records: Records;
let clock: Date;
let n = 0;
beforeEach(() => {
  db = createDb(`records-${n++}`);
  clock = new Date(2026, 11, 3, 12);
  study = createStudy(db, content, () => clock);
  records = createRecords(db, content, study, () => clock);
});
afterEach(() => db.delete());

const right = (s: Session) => content.questions.find((q) => q.questionId === s.current!.questionId)!.expectedAnswer;
async function shown(s: Session) {
  const open = await study.present(s);
  if (open === 'limit') throw new Error('limit');
  return open;
}
/** Today's session; the first word is missed once with `wrong`, the rest answered right. */
async function studyWithOneMiss(wrong = 'zzz') {
  const result = await study.start('daily');
  if (!('session' in result)) throw new Error(result.reason);
  let s = result.session;
  const missed = s.queue[0]!.wordId;
  s = await study.next(await study.answer(await shown(s), wrong));
  while (s.status === 'active') {
    const open = await shown(s);
    s = await study.next(await study.answer(open, right(open)));
  }
  return missed;
}
const counts = async () => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.count()] as const)));

// ---- Reset ----
test('reset deletes every record and setting; the app starts with setup again; content is untouched', async () => {
  await studyWithOneMiss();
  await study.saveSettings({ plan: 'paid', onboardingDone: true });
  await study.toggleFavorite(content.vocabulary[0]!.wordId);
  await records.report({ kind: 'translation', wordId: 'x', questionId: null, note: 'odd' });
  const before = await counts();
  expect(Object.values(before).filter((c) => c > 0).length).toBeGreaterThan(5);
  const words = content.vocabulary.length;

  await records.reset();
  expect(Object.values(await counts()).every((c) => c === 0)).toBe(true);
  expect(await createOnboarding(db, content, study, () => clock).firstRun()).toBe(true);
  expect((await study.settings()).plan).toBe('free');
  expect(content.vocabulary.length).toBe(words);
});

test('a reset that fails part way deletes nothing', async () => {
  await studyWithOneMiss();
  const before = await counts();
  // Tables inside a transaction are other instances of the same class: fail only the last table's clear().
  const proto = Object.getPrototypeOf(db.reports);
  const clear = proto.clear;
  const spy = vi.spyOn(proto, 'clear').mockImplementation(function (this: { name: string }) {
    return this.name === 'reports' ? Promise.reject(new Error('disk')) : clear.call(this);
  });
  await expect(records.reset()).rejects.toThrow('disk');
  spy.mockRestore();
  expect(await counts()).toEqual(before);
});

// ---- Export ----
test('export: one row per session × word with the minimum fields, never the typed answer', async () => {
  const missed = await studyWithOneMiss('=HYPERLINK("x")');
  const file = await records.exportFile(false);
  expect(exportSchema.parse(file)).toEqual(file);
  expect(file.learnerId).toBe((await study.settings()).userId);
  expect(file.rows).toHaveLength(4);
  const row = file.rows.find((r) => r.wordId === missed)!;
  expect(row).toMatchObject({ learningDate: '2026-12-03', sessionType: 'daily', sessionStatus: 'completed', firstTryCorrect: false, showings: 2, requeues: 1, completedOn: '2026-12-03', level: 'beginner' });
  expect(row.fsrsRating).not.toBeNull();
  expect(file.rows.filter((r) => r.wordId !== missed).every((r) => r.firstTryCorrect && r.requeues === 0)).toBe(true);
  expect(file.reports).toBeUndefined();
  const all = records.files(file).map((f) => f.text).join('\n');
  expect(all).not.toContain('HYPERLINK');
  expect(records.files(file).map((f) => f.name)).toEqual(['korvoca-log-2026-12-03.json', 'korvoca-log-2026-12-03.csv']);
});

test('export: reports only when chosen, as a third file', async () => {
  await records.report({ kind: 'answer', wordId: 'w1', questionId: 'q1', note: '  =cmd|calc  ' });
  const file = await records.exportFile(true);
  expect(file.reports).toEqual([{ at: clock.toISOString(), kind: 'answer', wordId: 'w1', questionId: 'q1', note: '=cmd|calc' }]);
  const csv = records.files(file)[2]!;
  expect(csv.name).toBe('korvoca-reports-2026-12-03.csv');
  expect(csv.text).toContain(",'=cmd|calc");
  expect((await records.exportFile(false)).reports).toBeUndefined();
});

test('export with no study yet is valid and empty', async () => {
  const file = await records.exportFile(false);
  expect(file.rows).toEqual([]);
  expect(records.files(file)[1]!.text).toBe('﻿learnerId,learningDate,sessionType,sessionStatus,wordId,level,firstTryCorrect,showings,requeues,hints,inputModes,completedOn,fsrsRating,fsrsApplied,nextReview\r\n');
});

test('CSV: formula cells are neutralised; commas, quotes, line breaks and Korean survive', () => {
  const rows = ['=SUM(A1)', '+1', '-2', '@x', '\tx', 'a,b', 'say "hi"', 'two\nlines', '한국어', null].map((v) => ({ v }));
  expect(toCsv(rows, ['v']).split('\r\n')).toEqual([
    '﻿v', "'=SUM(A1)", "'+1", "'-2", "'@x", "'\tx", '"a,b"', '"say ""hi"""', '"two\nlines"', '한국어', '', '',
  ]);
});

// ---- Statistics ----
const usage = (localDate: string, completed: number, met: boolean): DailyUsage => ({
  ...emptyUsage(localDate, 5),
  completedWordIds: Array.from({ length: completed }, (_, i) => `w${i}`),
  goalMetAt: met ? 1 : null,
});

test('daily chart: the last 14 days ending today, missing days are 0', () => {
  const days = dailyCompleted([usage('2026-11-20', 9, true), usage('2026-11-21', 3, false), usage('2026-12-03', 5, true)], '2026-12-03');
  expect(days).toHaveLength(14);
  expect(days[0]).toEqual({ date: '2026-11-20', words: 9 });
  expect(days[1]).toEqual({ date: '2026-11-21', words: 3 });
  expect(days.at(-1)).toEqual({ date: '2026-12-03', words: 5 });
  expect(days.slice(2, -1).every((d) => d.words === 0)).toBe(true);
});

test('calendar: every day of the month, studied and goal met apart', () => {
  const feb = calendar([usage('2027-02-01', 2, false), usage('2027-02-02', 5, true), usage('2027-01-31', 5, true)], '2027-02-10');
  expect(feb).toHaveLength(28);
  expect(feb.slice(0, 3)).toEqual([
    { date: '2027-02-01', studied: true, goalMet: false },
    { date: '2027-02-02', studied: true, goalMet: true },
    { date: '2027-02-03', studied: false, goalMet: false },
  ]);
});

test('completed words per level; first-try rate is null with no answers', async () => {
  const states = [
    { wordId: content.vocabulary.find((v) => v.level === 'beginner')!.wordId, completedAt: 1 },
    { wordId: content.vocabulary.find((v) => v.level === 'advanced')!.wordId, completedAt: 1 },
    { wordId: content.vocabulary.find((v) => v.level === 'advanced')!.wordId, completedAt: null },
  ] as WordState[];
  const levelOf = (id: string) => content.vocabulary.find((v) => v.wordId === id)?.level;
  expect(completedWords(states, levelOf)).toEqual({ total: 2, byLevel: { beginner: 1, intermediate: 0, advanced: 1 } });
  expect(firstTryRate([])).toBeNull();
  await studyWithOneMiss();
  expect(firstTryRate((await records.exportFile(false)).rows)).toBe(3 / 4);
});
