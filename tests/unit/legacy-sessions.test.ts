import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createStudy, type Study } from '../../src/data/study';
import type { Session } from '../../src/data/types';
import { Again, Good, Hard } from '../../src/domain/learning/fsrs';

// Sessions left open by DB v1/v2 code and continued by v3 code (docs/11 5.4). An answer given before v3 is
// never rated by v3: not as a first answer, not when the session ends. Words of that session with no such
// answer are rated as usual. Nothing written before is changed or removed.
const STORES = {
  settings: 'id',
  wordStates: 'wordId, dueAt',
  reviewLogs: 'eventId, sessionId, [wordId+at]',
  sessions: 'sessionId, status',
  dailyUsage: 'localDate',
  favorites: 'wordId',
  rewards: 'rewardId',
  achievements: 'badgeId',
  leagueWeeks: 'weekKey',
};
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);
const day = 86_400_000;
const T0 = at(3, 11).getTime(); // the old app's answer time

let name: string;
let db: KorvocaDb;
let study: Study;
let clock: Date;
let n = 0;
beforeEach(() => {
  name = `legacy-${n++}`;
  clock = at(3, 12);
});
afterEach(() => db?.delete());

type Version = 1 | 2;
const item = (version: Version, wordId: string, extra: object = {}) => ({
  wordId,
  questionId: `${wordId}-1`,
  inputMode: 'typing',
  modesUsed: ['typing'],
  input: '',
  tiles: [],
  hints: [],
  ...(version === 2 && { switches: [] }),
  attempts: { attempts: [], hintUsed: false, outcome: null },
  feedback: null,
  ...extra,
});
const missed = (answer: string, verdict: string, outcome: 'requeue' | null) => ({
  attempts: { attempts: [{ answer, verdict }], hintUsed: false, outcome },
});
const oldSession = (version: Version, extra: Partial<Session> & object): object => ({
  sessionId: 'old',
  learningDate: '2026-12-03',
  type: 'daily',
  target: 2,
  goal: 2,
  ...(version === 2 && { level: 'beginner' }),
  createdAt: at(3, 10).getTime(),
  wordIds: ['mul', 'hakgyo'],
  queue: [],
  current: null,
  completed: {},
  logSeq: 1,
  status: 'active',
  revision: 4,
  ...extra,
});
const oldLog = (version: Version, wordId: string, answer: string, verdict: string) => ({
  eventId: `old:1`,
  sessionId: 'old',
  wordId,
  questionId: `${wordId}-1`,
  at: T0,
  localDate: '2026-12-03',
  attemptNo: 1,
  answer,
  verdict,
  hints: [],
  inputModes: ['typing'],
  ...(version === 2 && { switches: [] }),
  rating: null,
  appliedToFsrs: false,
});
const settings = { id: 'me', userId: 'u', onboardingDone: true, level: 'beginner', dailyGoal: 2, inputMode: 'typing', highlightTarget: true, showSyllableCount: true, showHints: true, autoPlayAudio: false, speechRate: 1, plan: 'free', useAppKeyboard: false };

/** Writes data with the old schema, then opens it with the current code (which upgrades it). */
async function upgrade(version: Version, data: { session: object; logs?: object[]; states?: object[]; counted?: string[] }) {
  const old = new Dexie(name);
  old.version(version).stores(STORES);
  await old.table('settings').add(settings);
  await old.table('sessions').add(data.session);
  await old.table('reviewLogs').bulkAdd(data.logs ?? []);
  await old.table('wordStates').bulkAdd(data.states ?? []);
  await old.table('dailyUsage').add({ localDate: '2026-12-03', countedWordIds: data.counted ?? ['mul'], completedWordIds: [], rewardedWordIds: [], goalSnapshot: 2, goalMetAt: null });
  old.close();
  db = createDb(name);
  study = createStudy(db, content, () => clock);
  return (await db.sessions.get('old'))!;
}
const review = (wordId: string, sessionId = 'old') => db.fsrsReviews.get(`${sessionId}:${wordId}`);
async function present(s: Session) {
  const shown = await study.present(s);
  if (shown === 'limit') throw new Error('limit');
  return shown;
}

for (const version of [1, 2] as const) {
  test(`R-31 v${version}: a requeued word missed before v3 is not rated when answered in v3, resumed on screen or presented anew`, async () => {
    for (const presentedInV3 of [false, true]) {
      if (db) await db.delete();
      name = `legacy-${n++}`;
      // 물 was missed in the old app and requeued; 학교 was never shown.
      let s = await upgrade(version, {
        session: oldSession(version, {
          queue: [{ wordId: 'hakgyo', questionId: 'hakgyo-1' }, { wordId: 'mul', questionId: 'mul-1' }],
          current: presentedInV3 ? null : item(version, 'hakgyo'),
        } as never),
        logs: [oldLog(version, 'mul', 'zzz', 'wrong')],
        counted: ['mul', 'hakgyo'],
      });
      await db.cueCarries.add({ cueId: 'x:mul:0', wordId: 'mul', sessionId: 'x', questionId: 'mul-1', kind: 'meaning', at: null, source: 'legacy', status: 'carried', releasedBy: null, releasedAt: null });
      // 학교 has no old answer: rated as usual, the old session is not excluded as a whole.
      s = await study.answer(await present(s), '학교');
      expect(await review('hakgyo')).toMatchObject({ rating: Good, reason: 'clean', applied: true });
      s = await study.answer(await present(await study.next(s)), '물');
      expect(s.current!.attempts.outcome).toBe('done');
      expect(s.completed).toHaveProperty('mul'); // completion is unchanged
      expect(await review('mul')).toBeUndefined(); // not a "first answer": no Good, no rating at all
      expect(await db.wordStates.get('mul')).toMatchObject({ fsrs: null, dueAt: null, lastRating: null });
      expect(await db.cueCarries.get('x:mul:0')).toMatchObject({ status: 'carried', releasedBy: null }); // not released
      expect((await db.reviewLogs.where('sessionId').equals('old').toArray()).map((l) => [l.wordId, l.answer])).toEqual([
        ['mul', 'zzz'], // the old answer is kept as written
        ['hakgyo', '학교'],
        ['mul', '물'],
      ]);
      await study.next(s);

      // A later session rates the word normally (here: the carried cue it read is released by that rating).
      clock = at(4, 12);
      const later = await study.start('daily');
      if (!('session' in later)) throw new Error(later.reason);
      const answered = await study.answer(await present(later.session), '물');
      expect(answered.current!.wordId).toBe('mul');
      expect(await review('mul', answered.sessionId)).toMatchObject({ rating: Again, reason: 'carriedCue', applied: true, basis: { historyWithoutCard: true } });
      expect(await db.cueCarries.get('x:mul:0')).toMatchObject({ status: 'released' });
      clock = at(3, 12);
    }
  });

  test(`R-31 v${version}: an item answered before v3 and ended in v3 is not rated after the fact`, async () => {
    const s = await upgrade(version, {
      session: oldSession(version, {
        queue: [{ wordId: 'mul', questionId: 'mul-1' }, { wordId: 'hakgyo', questionId: 'hakgyo-1' }],
        current: item(version, 'mul', missed('zzz', 'wrong', 'requeue')), // on the result screen
      } as never),
      logs: [oldLog(version, 'mul', 'zzz', 'wrong')],
    });
    const before = await db.sessions.get('old');
    await study.end(s);
    expect(await db.fsrsReviews.count()).toBe(0);
    expect(await db.wordStates.get('mul')).toBeUndefined();
    expect(await db.cueCarries.count()).toBe(0);
    const after = (await db.sessions.get('old'))!;
    expect(after.status).toBe('abandoned');
    expect(after.current).toEqual(before!.current); // the old answer and outcome stay as they were
    expect(await db.reviewLogs.count()).toBe(1);
  });

  test(`R-31 v${version}: a slip made before v3 and fixed in v3 is not rated; the word completes as before`, async () => {
    let s = await upgrade(version, {
      session: oldSession(version, {
        queue: [{ wordId: 'mul', questionId: 'mul-1' }, { wordId: 'hakgyo', questionId: 'hakgyo-1' }],
        current: item(version, 'mul', missed('물ㅇ', 'typo', null)),
      } as never),
      logs: [oldLog(version, 'mul', '물ㅇ', 'typo')],
    });
    s = await study.answer(s, '물');
    expect(s.current!.attempts.outcome).toBe('done');
    expect(s.completed).toHaveProperty('mul');
    expect(await review('mul')).toBeUndefined();
    expect(await db.wordStates.get('mul')).toMatchObject({ fsrs: null, completedAt: clock.getTime() });
    expect(await db.dailyUsage.get('2026-12-03')).toMatchObject({ completedWordIds: ['mul'] });
    // Ending the session afterwards does not rate it either.
    s = await present(await study.next(s));
    await study.end(s);
    expect(await review('mul')).toBeUndefined();
  });

  test(`R-31 v${version}: an old item with hints but no answer is still handled: ended it carries, answered it is Again`, async () => {
    for (const answer of [false, true]) {
      if (db) await db.delete();
      name = `legacy-${n++}`;
      const s = await upgrade(version, {
        session: oldSession(version, {
          queue: [{ wordId: 'mul', questionId: 'mul-1' }, { wordId: 'hakgyo', questionId: 'hakgyo-1' }],
          current: item(version, 'mul', { hints: ['meaning'] }),
        } as never),
      });
      if (answer) {
        const done = await study.answer(s, '물');
        expect(done.current!.attempts.outcome).toBe('requeue');
        expect(await review('mul')).toMatchObject({ rating: Again, reason: 'requeue', applied: true, basis: { hints: [{ kind: 'meaning', at: null, mode: null }] } });
        expect((await db.wordStates.get('mul'))!.dueAt).toBe(clock.getTime() + day);
      } else {
        await study.end(s);
        expect(await review('mul')).toBeUndefined();
        expect(await db.cueCarries.toArray()).toMatchObject([{ wordId: 'mul', kind: 'meaning', at: null, status: 'carried' }]);
      }
    }
  });
}

test('R-31: a v3 answer to an item opened by v2 code does not count as an old answer', async () => {
  // Opened in v2, shown, not answered; in v3 a slip and then the fix: Hard, as for any v3 slip.
  let s = await upgrade(2, {
    session: oldSession(2, {
      queue: [{ wordId: 'hakgyo', questionId: 'hakgyo-1' }, { wordId: 'mul', questionId: 'mul-1' }],
      current: item(2, 'hakgyo'),
    } as never),
  });
  s = await study.answer(s, '학교ㅇ');
  expect(await review('hakgyo')).toBeUndefined();
  s = await study.answer(s, '학교');
  expect(await review('hakgyo')).toMatchObject({ rating: Hard, reason: 'slip', applied: true });
});
