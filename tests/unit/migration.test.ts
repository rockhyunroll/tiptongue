import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { expect, test } from 'vitest';
import { createDb } from '../../src/data/db';

const attempts = { attempts: [{ answer: '학겨', verdict: 'uncertain' }], hintUsed: true, outcome: null };
const one = { wordId: 'b', questionId: 'b-1', inputMode: 'wordCard', modesUsed: ['wordCard'], input: '', tiles: [], hints: ['meaning'], attempts, feedback: 'x' };
const two = { ...one, wordId: 'c', questionId: 'c-1', modesUsed: ['wordCard', 'typing'], inputMode: 'typing' };
const log = { eventId: 's:1', sessionId: 's', wordId: 'b', questionId: 'b-1', at: 1, localDate: '2026-12-03', attemptNo: 1, answer: '학겨', verdict: 'uncertain', hints: ['meaning'], inputModes: ['wordCard'], rating: null, appliedToFsrs: false };
const usage = { localDate: '2026-12-03', countedWordIds: ['a', 'b'], completedWordIds: ['a'], rewardedWordIds: ['a'], goalSnapshot: 5, goalMetAt: null };
const session = (id: string, current: object | null) => ({ sessionId: id, status: 'active', learningDate: '2026-12-03', completed: { a: '2026-12-03' }, logSeq: 1, revision: 3, current });

test('version 1 data is upgraded without loss, and nothing unknown is made up', async () => {
  const old = new Dexie('migrate');
  old.version(1).stores({
    settings: 'id',
    wordStates: 'wordId, dueAt',
    reviewLogs: 'eventId, sessionId, [wordId+at]',
    sessions: 'sessionId, status',
    dailyUsage: 'localDate',
    favorites: 'wordId',
    rewards: 'rewardId',
    achievements: 'badgeId',
    leagueWeeks: 'weekKey',
  });
  await old.table('sessions').bulkAdd([session('s', one), session('t', two), session('u', null)]);
  await old.table('wordStates').bulkAdd([
    { wordId: 'a', lastSeenAt: 5 },
    { wordId: 'b', lastSeenAt: 6 },
  ]);
  await old.table('reviewLogs').add(log);
  await old.table('dailyUsage').add(usage);
  await old.table('rewards').add({ rewardId: 'r', wordIds: ['a'], steps: 1, grantedAt: 1, shownAt: null });
  old.close();

  const db = createDb('migrate');
  // A single input method means no switch happened; with several, which cards were seen is unknown.
  // DB v3 only adds a reliability mark: [] is not trusted as complete, unknown stays unknown (docs/11 5.3).
  expect((await db.sessions.get('s'))).toEqual(session('s', { ...one, switches: [], switchesReliability: 'unverified' }));
  expect((await db.sessions.get('t'))).toEqual(session('t', { ...two, switches: null, switchesReliability: 'missing' }));
  expect((await db.sessions.get('u'))).toEqual(session('u', null));
  // No switches field: unknown, not "none". The original fields are unchanged.
  expect(await db.reviewLogs.get('s:1')).toEqual({ ...log, switchesReliability: 'missing' });
  expect(await db.dailyUsage.get('2026-12-03')).toEqual(usage);
  expect(await db.rewards.count()).toBe(1);
  expect((await db.wordStates.get('a'))!.completedAt).toBe(5);
  expect((await db.wordStates.get('b'))!.completedAt).toBeNull();
  await db.delete();
});

// ---- DB v3 (Phase 4, R-26) ----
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
const open = (wordId: string, hints: string[], answered = false) => ({
  ...one,
  wordId,
  questionId: `${wordId}-1`,
  hints,
  switches: [],
  attempts: { attempts: answered ? [{ answer: 'x', verdict: 'uncertain' }] : [], hintUsed: false, outcome: null },
});
const ended = (id: string, current: object, createdAt?: number) => ({
  ...session(id, current),
  status: 'abandoned',
  ...(createdAt !== undefined && { createdAt }),
});
const logOf = (sessionId: string, wordId: string, at: number, extra: object = {}) => ({
  ...log,
  eventId: `${sessionId}:${wordId}:${at}`,
  sessionId,
  wordId,
  questionId: `${wordId}-1`,
  at,
  ...extra,
});

test('version 2 data gains FSRS tables; unanswered pre-v3 hints carry only when nothing handled them', async () => {
  const old = new Dexie('migrate-v3');
  old.version(2).stores(STORES);
  const sessions = [
    ended('A', open('mul', ['meaning', 'reveal']), 100), // never followed up: carried, reveal included (D-016 ⑤)
    ended('B', open('hakgyo', ['initials']), 100), // answered later in C: handled, not reactivated
    ended('D', open('meokda', ['meaning'])), // no start time: order unknown
    ended('E', open('chupda', ['meaning']), 100), // a requeued showing: its miss was already the record
    ended('F', open('yaksok', ['meaning'], true), 100), // answered: nothing pending
    session('G', open('billida', ['meaning'])), // still open: handled live by v3 code
  ];
  const logs = [
    logOf('C', 'hakgyo', 200),
    logOf('E', 'chupda', 50),
    logOf('L1', 'mul', 10, { switches: [], inputModes: ['wordCard', 'typing'] }), // gap detected
    logOf('L2', 'mul', 20, { switches: [{ from: 'wordCard', to: 'typing', exposed: [] }], inputModes: ['wordCard', 'typing'] }),
    logOf('L3', 'mul', 30, { switches: [{ from: 'wordCard', to: 'typing', exposed: [] }], inputModes: ['wordCard', 'typing', 'jamoCard'] }),
  ];
  await old.table('sessions').bulkAdd(sessions);
  await old.table('reviewLogs').bulkAdd(logs);
  await old.table('wordStates').add({ wordId: 'hakgyo', lastSeenAt: 200, completedAt: null });
  await old.table('dailyUsage').add(usage);
  old.close();

  const db = createDb('migrate-v3');
  const counts = async () => Promise.all(Object.keys(STORES).map((t) => db.table(t).count()));
  expect(await counts()).toEqual([0, 1, 5, 6, 1, 0, 0, 0, 0]); // nothing deleted
  const cues = await db.cueCarries.toArray();
  expect(cues.map((c) => [c.sessionId, c.wordId, c.kind, c.status, c.releasedBy, c.at, c.source])).toEqual([
    ['A', 'mul', 'meaning', 'carried', null, null, 'legacy'],
    ['A', 'mul', 'reveal', 'carried', null, null, 'legacy'],
    ['B', 'hakgyo', 'initials', 'released', 'laterActivity', null, 'legacy'],
    ['D', 'meokda', 'meaning', 'uncertain', null, null, 'legacy'],
  ]);
  // Original records unchanged apart from the reliability mark; no rating is computed for the past.
  for (const s of sessions) {
    const { switchesReliability, ...rest } = (await db.sessions.get(s.sessionId))!.current!;
    expect(rest).toEqual(s.current);
    expect(switchesReliability).toBe('unverified');
  }
  const marks = Object.fromEntries((await db.reviewLogs.toArray()).map((l) => [l.sessionId, l.switchesReliability]));
  expect(marks).toEqual({ C: 'missing', E: 'missing', L1: 'missing', L2: 'unverified', L3: 'missing' });
  expect((await db.reviewLogs.get('L1:mul:10'))!.switches).toEqual([]);
  expect(await db.fsrsReviews.count()).toBe(0);
  expect((await db.wordStates.get('hakgyo'))!.fsrs).toBeUndefined();
  await db.delete();
});
