import type { FsrsReview, Level, ReviewLog, Session } from '../../data/types';
import { localDate } from '../learning/usage';

/**
 * One row per session × word: the minimum docs/05 asks for (D-023). Answer text is never included.
 * A showing is a fresh first attempt (attemptNo 1); every showing after the first is a requeue.
 */
export interface WordRow {
  learningDate: string;
  sessionType: Session['type'];
  sessionStatus: Session['status'];
  wordId: string;
  level: Level | '';
  /** The first answer, before any hint, was right (an accepted alternative counts). */
  firstTryCorrect: boolean;
  showings: number;
  requeues: number;
  hints: string;
  inputModes: string;
  completedOn: string;
  fsrsRating: number | null;
  fsrsApplied: boolean | null;
  nextReview: string;
}

const RIGHT = new Set(['correct', 'accepted']);
const join = (values: Iterable<string>) => [...new Set(values)].join('|');

export function wordRows(
  logs: ReviewLog[],
  sessions: Session[],
  reviews: FsrsReview[],
  levelOf: (wordId: string) => Level | undefined,
): WordRow[] {
  const bySession = new Map(sessions.map((s) => [s.sessionId, s]));
  const byReview = new Map(reviews.map((r) => [r.id, r]));
  const groups = new Map<string, ReviewLog[]>();
  // Practice answers (D-062) are not showings of the word.
  for (const log of logs.filter((l) => !l.practice).sort((a, b) => a.at - b.at)) {
    const key = `${log.sessionId}:${log.wordId}`;
    groups.set(key, [...(groups.get(key) ?? []), log]);
  }
  const rows: WordRow[] = [];
  for (const [key, group] of groups) {
    const first = group[0]!;
    const session = bySession.get(first.sessionId);
    const review = byReview.get(key);
    const showings = group.filter((l) => l.attemptNo === 1).length || 1;
    rows.push({
      learningDate: session?.learningDate ?? first.localDate,
      sessionType: session?.type ?? 'daily',
      sessionStatus: session?.status ?? 'completed',
      wordId: first.wordId,
      level: levelOf(first.wordId) ?? '',
      firstTryCorrect: RIGHT.has(first.verdict) && first.hints.length === 0,
      showings,
      requeues: showings - 1,
      hints: join(group.flatMap((l) => l.hints)),
      inputModes: join(group.flatMap((l) => l.inputModes)),
      completedOn: session?.completed[first.wordId] ?? '',
      fsrsRating: review?.rating ?? null,
      fsrsApplied: review ? review.applied : null,
      nextReview: review?.cardAfter ? localDate(new Date(review.cardAfter.dueAt)) : '',
    });
  }
  return rows.sort((a, b) => a.learningDate.localeCompare(b.learningDate));
}
