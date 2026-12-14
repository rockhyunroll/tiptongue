import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { expect, test } from 'vitest';
import { createClips } from '../../src/data/clips';
import { createDb } from '../../src/data/db';

// The schema as released in DB v5, before Shorts were added.
const V5 = {
  settings: 'id',
  wordStates: 'wordId, dueAt',
  reviewLogs: 'eventId, sessionId, [wordId+at]',
  sessions: 'sessionId, status',
  dailyUsage: 'localDate',
  favorites: 'wordId',
  rewards: 'rewardId',
  achievements: 'badgeId',
  leagueWeeks: 'weekKey',
  fsrsReviews: 'id, wordId, evidenceAt, &[wordId+appliedCardVersion]',
  cueCarries: 'cueId, wordId',
  diagnoses: 'diagnosisId, status',
  reports: 'reportId, at',
};

test('DB v6 only adds the clips table; v5 study data is kept as it was', async () => {
  const old = new Dexie('to-v6');
  old.version(5).stores(V5);
  const settings = { id: 'me', level: 'beginner', plan: 'free' };
  const state = { wordId: 'a', dueAt: 9, completedAt: 5 };
  const review = { id: 'r1', wordId: 'a', evidenceAt: 1, appliedCardVersion: 1 };
  await old.table('settings').add(settings);
  await old.table('wordStates').add(state);
  await old.table('fsrsReviews').add(review);
  old.close();

  const db = createDb('to-v6');
  expect(await db.settings.get('me')).toEqual(settings);
  expect(await db.wordStates.get('a')).toEqual(state);
  expect(await db.fsrsReviews.get('r1')).toEqual(review);
  expect(await db.clips.count()).toBe(0);
  expect(db.verno).toBe(6);
  await db.delete();
});

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

test('a Short goes queued → processing → ready, and blanks are graded against the picked words', async () => {
  const db = createDb('clips-flow');
  let poll: unknown = { status: 'processing', stage: 'transcribing' };
  const fetcher = ((url: string, init?: RequestInit) =>
    init?.method === 'POST' ? reply(202, { jobId: 'j1', status: 'queued' }) : reply(200, poll)) as typeof fetch;
  const clips = createClips(db, 'http://srv', fetcher);

  await expect(clips.create('https://www.youtube.com/watch?v=x')).rejects.toThrow('invalid_url');
  const clip = await clips.create('https://www.youtube.com/shorts/mg_qLZcGPFk');
  expect(clip).toMatchObject({ status: 'processing', jobId: 'j1', videoId: 'mg_qLZcGPFk' });
  expect(await clips.refresh(clip.clipId)).toMatchObject({ status: 'processing', stage: 'transcribing' });

  poll = { status: 'done', elapsedSec: 12, result: { title: 'T', engine: 'e', segments: [{ start: 0, end: 2, text: '저는 승소율이 매우 높죠' }] } };
  const ready = (await clips.refresh(clip.clipId))!;
  expect(ready.status).toBe('ready');
  expect(ready.lines[0]).toEqual({ start: 0, end: 2, text: '저는 승소율이 매우 높죠', auto: '저는 승소율이 매우 높죠' });

  const withBlank = (await clips.addBlank(clip.clipId, 0, 3, 3))!;
  const id = withBlank.blanks[0]!.blankId;
  expect(withBlank.blanks[0]!.answer).toBe('높죠');
  expect((await clips.answer(clip.clipId, id, '높아요'))!.blanks[0]!.correct).toBe(false);
  expect((await clips.answer(clip.clipId, id, '높죠'))!.blanks[0]!.correct).toBe(true);

  // A correction keeps the machine text and drops blanks on that line.
  const edited = (await clips.editLine(clip.clipId, 0, '저는 승소율이 매우 높죠.'))!;
  expect(edited.lines[0]).toMatchObject({ text: '저는 승소율이 매우 높죠.', auto: '저는 승소율이 매우 높죠' });
  expect(edited.blanks).toEqual([]);

  // Saved: a new instance (the app reopened) reads it back.
  expect((await createClips(db, 'http://srv', fetcher).list())[0]!.lines).toHaveLength(1);
  await db.delete();
});

test('failures are told apart', async () => {
  const db = createDb('clips-fail');
  const down = createClips(db, 'http://srv', (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch);
  expect((await down.create('https://youtube.com/shorts/mg_qLZcGPFk')).error?.kind).toBe('server_unreachable');

  let poll: [number, unknown] = [200, { status: 'failed', error: { kind: 'no_speech', message: 'none' } }];
  const fetcher = ((_: string, init?: RequestInit) => (init?.method === 'POST' ? reply(202, { jobId: 'j' }) : reply(...poll))) as typeof fetch;
  const clips = createClips(db, 'http://srv', fetcher);
  const a = await clips.create('https://youtube.com/shorts/mg_qLZcGPFk');
  expect((await clips.refresh(a.clipId))!.error?.kind).toBe('no_speech');

  poll = [404, {}];
  const b = await clips.create('https://youtube.com/shorts/mg_qLZcGPFk');
  expect((await clips.refresh(b.clipId))!.error?.kind).toBe('job_lost');

  poll = [200, { status: 'failed', error: { kind: 'video_unavailable', message: 'private' } }];
  const c = await clips.create('https://youtube.com/shorts/mg_qLZcGPFk');
  expect((await clips.refresh(c.clipId))!.error?.kind).toBe('video_unavailable');
  await db.delete();
});
