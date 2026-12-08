import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { createDb, type KorvocaDb } from '../../src/data/db';
import { createOnboarding, type Onboarding } from '../../src/data/onboarding';
import { createStudy, type Study } from '../../src/data/study';
import type { Level, Session } from '../../src/data/types';
import { grade, normalize } from '../../src/domain/grading/grade';
import { assemble, toJamo } from '../../src/domain/input/hangul';

// Phase 5 setup and saved words (docs/12; the level check was removed, D-032).
let db: KorvocaDb;
let study: Study;
let setup: Onboarding;
let n = 0;
const clock = new Date(2026, 11, 3, 12);
beforeEach(() => {
  db = createDb(`onboarding-${n++}`);
  study = createStudy(db, content, () => clock);
  setup = createOnboarding(db, study);
});
afterEach(() => db.delete());

const B: Level = 'beginner', A: Level = 'advanced';
const STUDY_TABLES = ['dailyUsage', 'wordStates', 'reviewLogs', 'sessions', 'fsrsReviews', 'cueCarries', 'rewards'] as const;
const snapshot = () => Promise.all(STUDY_TABLES.map((t) => db.table(t).toArray()));

// ---- Entry (docs/12 3) ----
test('setup is offered on a first visit only: never to someone who has studied, never twice', async () => {
  expect(await setup.firstRun()).toBe(true);
  const s = await study.start('daily');
  expect('session' in s).toBe(true);
  expect(await setup.firstRun()).toBe(false); // has a session: an earlier learner is not sent through setup
  expect((await study.settings()).onboardingDone).toBe(false); // and nothing is written to decide that
  await db.delete();
  db = createDb(`onboarding-${n++}`);
  study = createStudy(db, content, () => clock);
  setup = createOnboarding(db, study);
  await setup.finish();
  expect(await setup.firstRun()).toBe(false);
});

test('a level change keeps all study records; an open session keeps its level', async () => {
  const s = await study.start('daily');
  if (!('session' in s)) throw new Error();
  await study.answer((await study.present(s.session)) as Session, '물');
  const before = await snapshot();
  await setup.chooseLevel(A);
  expect((await study.settings()).level).toBe(A);
  expect(await snapshot()).toEqual(before);
  expect((await db.sessions.get(s.session.sessionId))!.level).toBe(B);
});

test('the practice sentence is outside the study list and grades like any question', () => {
  const q = content.trial;
  expect(content.vocabulary.some((v) => v.lemma === q.expectedAnswer)).toBe(false);
  expect(content.questions.some((x) => x.expectedAnswer === q.expectedAnswer)).toBe(false);
  expect(grade(q.expectedAnswer, q, 'typing').verdict).toBe('correct');
  expect(assemble(toJamo(q.expectedAnswer))).toBe(q.expectedAnswer);
  expect(new Set(q.distractors).size).toBe(3);
  expect(q.distractors.map(normalize)).not.toContain(normalize(q.expectedAnswer));
});

// ---- Saved words (paid; G10, D-019) ----
test('saving words is paid only, checked in storage; saved words survive the free plan, locked', async () => {
  await expect(study.toggleFavorite('mul')).rejects.toThrow('paid');
  expect(await db.favorites.count()).toBe(0);
  await study.saveSettings({ plan: 'paid' });
  expect(await study.toggleFavorite('geukbokhada')).toBe(true);
  expect(await study.toggleFavorite('mul')).toBe(true);
  expect(await study.toggleFavorite('mul')).toBe(false);
  await study.saveSettings({ plan: 'free' });
  expect(await study.start('favorites', 3)).toEqual({ reason: 'locked' });
  expect([...(await study.library()).saved]).toEqual(['geukbokhada']); // kept, not deleted
  await expect(study.toggleFavorite('geukbokhada')).rejects.toThrow('paid');
  await study.saveSettings({ plan: 'paid' });
  const s = await study.start('favorites', 3);
  if (!('session' in s)) throw new Error();
  // Only saved words, whatever the level setting (beginner here).
  expect(s.session).toMatchObject({ type: 'favorites', wordIds: ['geukbokhada'] });
});

test('saved-word study keeps the extra-study order among saved words', async () => {
  await study.saveSettings({ plan: 'paid', inputMode: 'typing' });
  for (const id of ['chupda', 'mul', 'hakgyo']) await study.toggleFavorite(id);
  const daily = await study.start('daily');
  if (!('session' in daily)) throw new Error();
  await study.end(daily.session); // nothing held now
  const s = await study.start('favorites', 5);
  if (!('session' in s)) throw new Error();
  expect(s.session.wordIds).toEqual(['mul', 'hakgyo', 'chupda']); // vocabulary order among new words
});
