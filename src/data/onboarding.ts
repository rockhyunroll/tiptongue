import { wordChoices } from '../domain/learning/cards';
import { isRight, levelNow, pickQuestion, recommend, TOTAL } from '../domain/onboarding/diagnosis';
import type { Content } from './content';
import type { KorvocaDb } from './db';
import { StaleSessionError } from './repository';
import type { Study } from './study';
import type { Diagnosis, Level } from './types';

/**
 * Setup and level checks (docs/12). Writes only `diagnoses` and, through study.saveSettings, the settings:
 * never usage, word states, logs, sessions, ratings, cues or rewards (Q6). Study tables are only read here.
 */
export function createOnboarding(db: KorvocaDb, content: Content, study: Study, now: () => Date = () => new Date()) {
  // shortcut: no reviewed level-check pool exists yet (docs/12 5), so only the development sample check is offered;
  // add that pool and a 'real' mode before offering the check to real learners.
  const mode: Diagnosis['mode'] | null = content.isSample ? 'sample' : null;

  const asked = (d: Diagnosis) => d.items.map((i) => i.questionId);
  const earlier = async (id: string) =>
    new Set((await db.diagnoses.toArray()).filter((x) => x.diagnosisId !== id).flatMap(asked));
  const next = (d: Diagnosis, seenBefore: ReadonlySet<string>) =>
    pickQuestion(
      {
        questions: content.questions,
        vocabulary: content.vocabulary,
        level: levelNow(d.items),
        asked: asked(d),
        seenBefore,
        seed: `${d.diagnosisId}:${d.items.length}`,
      },
      d.mode === 'sample',
    )?.questionId ?? null;

  return {
    available: mode !== null,

    /** Questions in this check: 15, or for the sample one per word (at most 10 now), never a word twice. */
    total: (d: Diagnosis) => (d.mode === 'real' ? TOTAL : Math.min(TOTAL, content.vocabulary.length)),

    /** First run: setup not done and nothing studied yet. Earlier learners are never sent back through it. */
    async firstRun() {
      if ((await study.settings()).onboardingDone) return false;
      const counts = await Promise.all([db.wordStates.count(), db.sessions.count(), db.dailyUsage.count()]);
      return counts.every((n) => n === 0);
    },

    /** The check in progress, or a new one. */
    start(): Promise<Diagnosis> {
      if (!mode) return Promise.reject(new Error('level check unavailable'));
      return db.transaction('rw', db.diagnoses, async () => {
        const open = await db.diagnoses.where('status').equals('active').first();
        if (open) return open;
        const d: Diagnosis = {
          diagnosisId: crypto.randomUUID(),
          mode,
          startedAt: now().getTime(),
          finishedAt: null,
          status: 'active',
          pending: null,
          items: [],
          seenBefore: 0,
          result: null,
          appliedLevel: null,
        };
        d.pending = next(d, await earlier(d.diagnosisId));
        await db.diagnoses.add(d);
        return d;
      });
    },

    /** The question on screen and its four cards. No feedback is ever shown per question. */
    question(d: Diagnosis) {
      const q = content.questions.find((x) => x.questionId === d.pending);
      return q && { question: q, choices: wordChoices(q, levelNow(d.items), `${d.diagnosisId}:${q.questionId}`) };
    },

    /** `choice` null: "I don't know", scored as wrong. Rejects a stale copy (another tab answered first). */
    answer(d: Diagnosis, choice: string | null): Promise<Diagnosis> {
      return db.transaction('rw', db.diagnoses, async () => {
        const stored = await db.diagnoses.get(d.diagnosisId);
        if (stored?.status !== 'active' || stored.pending !== d.pending || stored.items.length !== d.items.length) {
          throw new StaleSessionError(d.diagnosisId);
        }
        const q = content.questions.find((x) => x.questionId === stored.pending)!;
        const seen = await earlier(d.diagnosisId);
        const item = { questionId: q.questionId, wordId: q.wordId, level: levelNow(stored.items), choice, correct: isRight(choice, q), at: now().getTime() };
        const updated: Diagnosis = { ...stored, items: [...stored.items, item], seenBefore: stored.seenBefore + Number(seen.has(q.questionId)) };
        updated.pending = updated.items.length < TOTAL ? next(updated, seen) : null;
        if (!updated.pending) {
          updated.status = 'finished';
          updated.finishedAt = now().getTime();
          // The sample never recommends (D-019); a check cut short by too few questions does not either.
          updated.result = updated.mode === 'real' ? recommend(updated.items) : null;
        }
        await db.diagnoses.put(updated);
        return updated;
      });
    },

    /** Leaves the check without a result. Nothing else changes. */
    async quit(d: Diagnosis) {
      await db.diagnoses.update(d.diagnosisId, { status: 'abandoned', pending: null });
    },

    /**
     * The learner's own choice of level, after a real check or without one. Records are never touched.
     * A development sample check is never applied (D-019): its level choice goes through the plain choice.
     */
    async chooseLevel(level: Level, d?: Diagnosis) {
      if (d && d.mode !== 'real') throw new Error('a sample check is not applied');
      await study.saveSettings({ level });
      if (d) await db.diagnoses.update(d.diagnosisId, { appliedLevel: level });
    },

    finish: () => study.saveSettings({ onboardingDone: true }),
  };
}

export type Onboarding = ReturnType<typeof createOnboarding>;
