import type { Grade, Verdict } from './grade';

export const MAX_CORRECTIONS = 2;

export interface Attempts {
  /** attempts[0] is the first submission and is never overwritten. */
  attempts: { answer: string; verdict: Verdict }[];
  hintUsed: boolean;
  /** null while the item is still open. */
  outcome: 'done' | 'requeue' | null;
}

export const newAttempts = (): Attempts => ({ attempts: [], hintUsed: false, outcome: null });

export const useHint = (state: Attempts): Attempts => ({ ...state, hintUsed: true });

export function submit(state: Attempts, answer: string, grade: Grade): Attempts {
  if (state.outcome) throw new Error('item already finished');
  const attempts = [...state.attempts, { answer, verdict: grade.verdict }];
  const isRight = (v: Verdict) => v === 'correct' || v === 'accepted';
  let outcome: Attempts['outcome'];
  if (isRight(grade.verdict)) {
    // Only simple typos may be fixed without seeing the question again.
    const clean = !state.hintUsed && attempts.every((a) => isRight(a.verdict) || a.verdict === 'typo');
    outcome = clean ? 'done' : 'requeue';
  } else {
    outcome = grade.retryable && attempts.length <= MAX_CORRECTIONS ? null : 'requeue';
  }
  return { ...state, attempts, outcome };
}
