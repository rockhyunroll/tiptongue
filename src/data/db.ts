import { Dexie, type EntityTable } from 'dexie';
import type { Clip } from './clips';
import type {
  Achievement,
  CueCarry,
  DailyUsage,
  Diagnosis,
  Favorite,
  FsrsReview,
  InputMode,
  LeagueWeek,
  ProblemReport,
  ModeSwitch,
  Reliability,
  ReviewLog,
  Reward,
  Session,
  UserSettings,
  WordState,
} from './types';

export type KorvocaDb = Dexie & {
  fsrsReviews: EntityTable<FsrsReview, 'id'>;
  cueCarries: EntityTable<CueCarry, 'cueId'>;
  diagnoses: EntityTable<Diagnosis, 'diagnosisId'>;
  settings: EntityTable<UserSettings, 'id'>;
  wordStates: EntityTable<WordState, 'wordId'>;
  reviewLogs: EntityTable<ReviewLog, 'eventId'>;
  sessions: EntityTable<Session, 'sessionId'>;
  dailyUsage: EntityTable<DailyUsage, 'localDate'>;
  favorites: EntityTable<Favorite, 'wordId'>;
  rewards: EntityTable<Reward, 'rewardId'>;
  achievements: EntityTable<Achievement, 'badgeId'>;
  leagueWeeks: EntityTable<LeagueWeek, 'weekKey'>;
  reports: EntityTable<ProblemReport, 'reportId'>;
  clips: EntityTable<Clip, 'clipId'>;
};

export function createDb(name = 'korvoca'): KorvocaDb {
  const db = new Dexie(name) as KorvocaDb;
  // Never edit a released version; add version(n + 1) with an upgrade step instead.
  db.version(1).stores({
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
  // 2: ItemState.switches and WordState.completedAt. Not yet released, so corrected in place (Phase 3.2).
  db.version(2).upgrade(async (tx) => {
    const done = new Set((await tx.table('dailyUsage').toArray()).flatMap((u) => u.completedWordIds ?? []));
    await tx.table('wordStates').toCollection().modify((w) => {
      w.completedAt = done.has(w.wordId) ? w.lastSeenAt : null;
    });
    await tx.table('sessions').toCollection().modify((s) => {
      // One input method means no switch happened; with more, what was exposed is unknown.
      if (s.current) s.current.switches = (s.current.modesUsed?.length ?? 1) > 1 ? null : [];
    });
  });
  // 3: FSRS (Phase 4, docs/11 5). Nothing is deleted or rewritten; switch records only gain a reliability mark.
  db.version(3)
    .stores({
      fsrsReviews: 'id, wordId, evidenceAt, &[wordId+appliedCardVersion]',
      cueCarries: 'cueId, wordId',
    })
    .upgrade(async (tx) => {
      await tx.table('reviewLogs').toCollection().modify((l) => {
        l.switchesReliability = reliability(l.switches, l.inputModes);
      });
      await tx.table('sessions').toCollection().modify((s) => {
        if (s.current) s.current.switchesReliability = reliability(s.current.switches, s.current.modesUsed);
      });
      await tx.table('cueCarries').bulkAdd(
        legacyCues(
          await tx.table('sessions').toArray(),
          await tx.table('reviewLogs').toArray(),
          await tx.table('wordStates').toArray(),
        ),
      );
    });
  // 4: level checks (Phase 5, docs/12 2). A new table only; nothing existing is touched.
  db.version(4).stores({ diagnoses: 'diagnosisId, status' });
  // 5: problem reports (Phase 7, D-023). A new table only.
  db.version(5).stores({ reports: 'reportId, at' });
  // 6: study material from YouTube Shorts (D-049). A new table only; word study data is not touched.
  db.version(6).stores({ clips: 'clipId, createdAt' });
  return db;
}

/** A gap shows when a record is unknown or has fewer switches than its methods need; otherwise it is unverified. */
export function reliability(switches: ModeSwitch[] | null | undefined, modes: InputMode[] | undefined): Reliability {
  if (switches == null) return 'missing';
  const used = modes?.length ?? 1;
  return used > 1 && switches.length < used - 1 ? 'missing' : 'unverified';
}

/**
 * Hints left unanswered in sessions ended before DB v3 (D-013, D-016 ⑤). Only the first showing of a word
 * in that session counts (a requeued showing was already rated as a miss). Followed up later (an answer or a
 * completion after the session started) means handled: recorded as released, not reactivated. Without a start
 * time the order cannot be told: recorded as uncertain and not applied.
 */
export function legacyCues(sessions: Session[], logs: ReviewLog[], states: WordState[]): CueCarry[] {
  const cues: CueCarry[] = [];
  for (const s of sessions) {
    const c = s.current;
    if (s.status !== 'abandoned' || !c?.hints?.length || c.attempts?.attempts?.length) continue;
    if (logs.some((l) => l.sessionId === s.sessionId && l.wordId === c.wordId)) continue;
    const since = s.createdAt;
    const known = typeof since === 'number';
    const later =
      known &&
      (logs.some((l) => l.wordId === c.wordId && l.sessionId !== s.sessionId && l.at > since) ||
        (states.find((w) => w.wordId === c.wordId)?.completedAt ?? 0) > since);
    c.hints.forEach((kind, i) =>
      cues.push({
        cueId: `${s.sessionId}:${c.wordId}:${i}`,
        wordId: c.wordId,
        sessionId: s.sessionId,
        questionId: c.questionId,
        kind,
        at: null,
        source: 'legacy',
        status: !known ? 'uncertain' : later ? 'released' : 'carried',
        releasedBy: later ? 'laterActivity' : null,
        releasedAt: null,
      }),
    );
  }
  return cues;
}
