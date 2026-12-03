import type { KorvocaDb } from './db';
import type { Session, UserSettings } from './types';

// UI and domain code depend on this interface, so storage can be replaced later.
// Phase 3 adds the grading and session-completion transactions.
export interface Repository {
  getSettings(): Promise<UserSettings | undefined>;
  saveSettings(settings: UserSettings): Promise<void>;
  getActiveSessions(): Promise<Session[]>;
  createSession(session: Session): Promise<void>;
  /**
   * Saves only if nobody else saved since `session` was read; returns the new copy.
   * A session's date, type, target, goal, level and word list are fixed once it is created.
   */
  saveSession(session: Session): Promise<Session>;
}

export class StaleSessionError extends Error {
  override name = 'StaleSessionError';
}

const fixedPart = (s: Session) => JSON.stringify([s.learningDate, s.type, s.target, s.goal, s.level, s.wordIds]);

export function createRepository(db: KorvocaDb): Repository {
  return {
    getSettings: () => db.settings.get('me'),
    async saveSettings(settings) {
      await db.settings.put(settings);
    },
    getActiveSessions: () => db.sessions.where('status').equals('active').toArray(),
    async createSession(session) {
      await db.sessions.add(session);
    },
    saveSession: (session) =>
      db.transaction('rw', db.sessions, async () => {
        const stored = await db.sessions.get(session.sessionId);
        if (stored?.revision !== session.revision) throw new StaleSessionError(session.sessionId);
        if (fixedPart(stored) !== fixedPart(session)) throw new Error('session scope cannot change');
        const next = { ...session, revision: session.revision + 1 };
        await db.sessions.put(next);
        return next;
      }),
  };
}
