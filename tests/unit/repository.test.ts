import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createRepository, StaleSessionError } from '../../src/data/repository';
import type { Session } from '../../src/data/types';

let db: KorvocaDb;
let n = 0;
beforeEach(() => {
  db = createDb(`test-${n++}`);
});
afterEach(() => db.delete());

const session: Session = {
  sessionId: 's1',
  learningDate: '2026-12-03',
  type: 'daily',
  target: 1,
  goal: 1,
  createdAt: 0,
  wordIds: ['w1'],
  queue: [{ wordId: 'w1', questionId: 'q1' }],
  current: null,
  completed: {},
  logSeq: 0,
  status: 'active',
  revision: 0,
};

test('session survives closing and reopening the database', async () => {
  await createRepository(db).createSession(session);
  db.close();
  await db.open();
  expect(await createRepository(db).getActiveSessions()).toEqual([session]);
});

test('a stale tab cannot overwrite newer progress', async () => {
  const repo = createRepository(db);
  await repo.createSession(session);
  await repo.saveSession({ ...session, completed: { w1: '2026-12-03' } });
  await expect(repo.saveSession(session)).rejects.toThrow(StaleSessionError);
  expect((await db.sessions.get('s1'))?.completed).toEqual({ w1: '2026-12-03' });
});

test('saving a missing session or a duplicate id fails loudly', async () => {
  const repo = createRepository(db);
  await expect(repo.saveSession(session)).rejects.toThrow(StaleSessionError);
  await repo.createSession(session);
  await expect(repo.createSession(session)).rejects.toThrow();
});

test('a failed transaction leaves no partial write', async () => {
  await expect(
    db.transaction('rw', db.sessions, db.rewards, async () => {
      await db.sessions.add(session);
      await db.rewards.add({ rewardId: 's1', wordIds: ['w1'], steps: 1, grantedAt: 0, shownAt: null });
      throw new Error('disk full');
    }),
  ).rejects.toThrow('disk full');
  expect(await db.sessions.count()).toBe(0);
  expect(await db.rewards.count()).toBe(0);
});

test.each<Partial<Session>>([
  { wordIds: ['w1', 'w2'] },
  { target: 5 },
  { learningDate: '2026-12-04' },
  { type: 'extraAuto' },
])('an existing session cannot change its scope: %o', async (change) => {
  const repo = createRepository(db);
  await repo.createSession(session);
  await expect(repo.saveSession({ ...session, ...change })).rejects.toThrow('scope');
  expect(await db.sessions.get('s1')).toEqual(session);
});
