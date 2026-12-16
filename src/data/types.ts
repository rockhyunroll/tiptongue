import type { Attempts } from '../domain/grading/attempts';
import type { FsrsCard, Grade3 } from '../domain/learning/fsrs';

// Personal learning data (docs/05, docs/09 section 4).
// localDate / learningDate are 'YYYY-MM-DD' in device local time; `at` fields are epoch ms.
export type InputMode = 'wordCard' | 'syllableCard' | 'jamoCard' | 'typing';
export type Level = 'beginner' | 'intermediate' | 'advanced';

export interface UserSettings {
  id: 'me';
  userId: string;
  onboardingDone: boolean;
  level: Level;
  dailyGoal: number;
  inputMode: InputMode;
  highlightTarget: boolean;
  showSyllableCount: boolean;
  showHints: boolean;
  autoPlayAudio: boolean;
  speechRate: number;
  plan: 'free' | 'paid';
  useAppKeyboard: boolean;
  /** Simulated sign-in (D-039): which button was pressed. Absent = guest. */
  account?: 'google' | 'apple';
}

export type HintKind = 'meaning' | 'initials' | 'syllable' | 'audio' | 'reveal' | 'removeCards';

/** An input-method change and what the method being left had put on screen (cards; nothing when typing). */
export interface ModeSwitch {
  from: InputMode;
  to: InputMode;
  exposed: string[];
}

/** A hint as taken: when, and in which input method (DB v3; older items have only `hints`). */
export interface HintRecord {
  kind: HintKind;
  at: number;
  mode: InputMode;
  /** The syllable-count setting on screen then. Absent in records written before it was kept: unknown. */
  syllableCount?: boolean;
}

/** A card method shown with "Remove wrong cards" already on, after the hint itself (docs/11 2.7). */
export interface RemovalView {
  at: number;
  mode: InputMode;
  syllableCount: boolean;
}

/**
 * How far a switch record can be trusted (docs/11 5.3). Only records written by DB v3 code are complete;
 * older ones are 'missing' when a gap is detected, otherwise 'unverified' (a gap may still be there).
 */
export type Reliability = 'complete' | 'missing' | 'unverified';

/** The question on screen, saved on every change so it can be resumed. */
export interface ItemState {
  wordId: string;
  questionId: string;
  /** A practice item right after the word's first item in a video lesson (D-062): never rated, never requeued. */
  practice?: true;
  inputMode: InputMode;
  modesUsed: InputMode[];
  input: string; // typing mode
  tiles: number[]; // picked card indexes
  hints: HintKind[];
  /** Same hints with time and input method. Absent before DB v3. */
  hintLog?: HintRecord[];
  /** Each further way the removed cards were shown (another method, another count setting). */
  removalViews?: RemovalView[];
  /** null: switches made before they were recorded (DB v1), so what they exposed is unknown. */
  switches: ModeSwitch[] | null;
  switchesReliability?: Reliability;
  recordVersion?: 3;
  attempts: Attempts;
  feedback: string | null;
}

export interface WordState {
  wordId: string;
  /** ts-fsrs card, Date fields kept as Date (IndexedDB stores them as such). null until first rated. */
  fsrs: { model: 'FSRS-6'; card: FsrsCard } | null;
  /** Bumped on every applied rating (docs/11 6.2). Absent means 0. */
  cardVersion?: number;
  dueAt: number | null;
  firstLearnedAt: number;
  /** First time the word was answered cleanly; until then the daily session may offer it again. */
  completedAt: number | null;
  lastSeenAt: number;
  lastRating: number | null;
  lastQuestionId: string;
  contentVersion: number;
}

/** One long-term rating per word per session (docs/11 5.1). Written even when it did not change the card. */
export interface FsrsReview {
  id: string; // `${sessionId}:${wordId}`
  sessionId: string;
  wordId: string;
  questionId: string;
  rating: Grade3;
  reason: string;
  evidenceAt: number;
  /** 'sessionEnd': the true time is unknown (no hint time before DB v3), the end time stands in. */
  evidenceSource: 'answer' | 'hint' | 'sessionEnd';
  decidedAt: number;
  savedAt: number;
  applied: boolean;
  notAppliedReason: 'notDue' | 'superseded' | null;
  /** Set only when applied, so the unique index allows one applied rating per card version. */
  appliedCardVersion?: number;
  cardVersionBefore: number;
  cardBefore: FsrsCard | null;
  cardAfter: FsrsCard | null;
  model: 'FSRS-6';
  config: Record<string, unknown>;
  basis: {
    verdicts: string[];
    modes: InputMode[];
    hints: { kind: HintKind; at: number | null; mode: InputMode | null; exposure: 'reveal' | 'partial' }[];
    removalViews?: RemovalView[];
    carriedCueIds: string[];
    releasedCueIds: string[];
    switchesReliability: Reliability;
    /** The word had study history but no card (e.g. learned before DB v3); the card starts fresh, not rebuilt. */
    historyWithoutCard: boolean;
  };
}

/**
 * A partial hint left unanswered when a session ended (docs/11 3). It stays 'carried' until a rating that
 * read it is applied to the card. Never deleted. 'uncertain': a pre-v3 record whose fate cannot be told.
 */
export interface CueCarry {
  cueId: string;
  wordId: string;
  sessionId: string;
  questionId: string;
  kind: HintKind;
  at: number | null;
  source: 'hint' | 'legacy';
  status: 'carried' | 'released' | 'uncertain';
  releasedBy: string | null; // FsrsReview id, or 'laterActivity' for pre-v3 records already followed up
  releasedAt: number | null;
}

export interface ReviewLog {
  eventId: string;
  sessionId: string;
  wordId: string;
  questionId: string;
  at: number;
  localDate: string;
  attemptNo: number;
  answer: string;
  verdict: string;
  hints: string[];
  inputModes: InputMode[];
  /** Absent in DB v1 logs and null for items migrated mid-switch: unknown, not "no switch". */
  switches?: ModeSwitch[] | null;
  switchesReliability?: Reliability;
  recordVersion?: 3;
  /** Written by DB v3 code. Without it (and without recordVersion) the answer predates FSRS ratings. */
  dbVersion?: 3;
  /** Unused since DB v3: ratings live in FsrsReview. Kept as written. */
  rating: number | null;
  appliedToFsrs: boolean;
  /** An answer to a practice item (D-062): kept as history, left out of ratings and report rows. */
  practice?: true;
}

export interface Session {
  sessionId: string;
  learningDate: string;
  type: 'daily' | 'extraAuto' | 'extraReview' | 'favorites' | 'fanLesson' | 'mzLesson' | 'videoLesson';
  target: number;
  /** Daily goal when the session was created; later goal changes do not affect it. */
  goal: number;
  /** Level when the session was created; its shortage check uses it. Absent before Phase 3.2. */
  level?: Level;
  createdAt: number;
  wordIds: string[];
  queue: { wordId: string; questionId: string; practice?: true }[];
  current: ItemState | null;
  /** wordId -> local date on which it was actually completed. */
  completed: Record<string, string>;
  logSeq: number;
  status: 'active' | 'completed' | 'abandoned';
  revision: number;
}

export interface DailyUsage {
  localDate: string;
  countedWordIds: string[]; // free limit
  completedWordIds: string[]; // daily goal and streak: filed under the session's start date
  rewardedWordIds: string[]; // stairs and league: filed under the actual completion date
  /** Goal of the latest session started that day; frozen once the goal is met, so it is the goal met. */
  goalSnapshot: number;
  goalMetAt: number | null;
}

/**
 * A level check (docs/12 4). Kept apart from study: it never writes usage, word states, logs, sessions,
 * ratings, cues or rewards, so its questions do not count as shown, charged or studied.
 */
export interface Diagnosis {
  diagnosisId: string;
  /** 'sample': development check on unreviewed sample content, never recommends a level. */
  mode: 'sample' | 'real';
  startedAt: number;
  finishedAt: number | null;
  status: 'active' | 'finished' | 'abandoned';
  /** The question on screen, kept so a reload shows the same one. */
  pending: string | null;
  items: { questionId: string; wordId: string; level: Level; choice: string | null; correct: boolean; at: number }[];
  /** Questions this check asked that an earlier check had asked too (docs/02: exposure limit recorded). */
  seenBefore: number;
  result: Level | null;
  /** The level the learner chose to apply after this check, if any. */
  appliedLevel: Level | null;
}

export interface Favorite {
  wordId: string;
  savedAt: number;
}

export interface Reward {
  rewardId: string; // = sessionId, so a session can be rewarded only once
  wordIds: string[]; // words that earned a reward in this session
  steps: number; // one per word until the ratio is decided (O08)
  grantedAt: number;
  shownAt: number | null;
}

/** A problem the learner reported (D-023). Kept on this device only; never sent. */
export interface ProblemReport {
  reportId: string;
  at: number;
  kind: 'sentence' | 'translation' | 'answer' | 'audio' | 'other';
  wordId: string | null;
  questionId: string | null;
  note: string;
}

export interface Achievement {
  badgeId: string;
  earnedAt: number;
}

export interface LeagueWeek {
  weekKey: string;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
  scoredKeys: string[]; // `${localDate}:${wordId}`
  rivals: { name: string; score: number }[]; // virtual, must be labelled in UI
  finalized: boolean;
  /** Phase 6: kept for closed weeks. Scores and virtual players are recomputed, so scoredKeys/rivals stay empty. */
  score?: number;
  /** null: no score that week, so not taken part and the tier stayed. */
  rank?: number | null;
  nextTier?: LeagueWeek['tier'];
}
