import type { KorvocaDb } from './db';
import type { Study } from './study';
import type { Level } from './types';

/** Setup (docs/12). Writes only settings, through study.saveSettings. The level check was removed (D-032). */
export function createOnboarding(db: KorvocaDb, study: Study) {
  return {
    /** First run: setup not done and nothing studied yet. Earlier learners are never sent back through it. */
    async firstRun() {
      if ((await study.settings()).onboardingDone) return false;
      const counts = await Promise.all([db.wordStates.count(), db.sessions.count(), db.dailyUsage.count()]);
      return counts.every((n) => n === 0);
    },

    /** The learner's own choice of level. Records are never touched. */
    chooseLevel: (level: Level) => study.saveSettings({ level }),

    finish: () => study.saveSettings({ onboardingDone: true }),
  };
}

export type Onboarding = ReturnType<typeof createOnboarding>;
