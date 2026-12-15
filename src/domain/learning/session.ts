import type { InputMode, ItemState, Session } from '../../data/types';
import { newAttempts, submit } from '../grading/attempts';
import type { Grade } from '../grading/grade';

// Pure transitions. A session never changes its words; only order, progress and the current item.

export function openItem(session: Session, inputMode: InputMode): Session {
  const head = session.queue[0];
  if (session.status !== 'active' || session.current || !head) return session;
  const current: ItemState = {
    ...head,
    inputMode,
    modesUsed: [inputMode],
    input: '',
    tiles: [],
    hints: [],
    hintLog: [],
    switches: [],
    switchesReliability: 'complete',
    recordVersion: 3,
    attempts: newAttempts(),
    feedback: null,
  };
  return { ...session, current };
}

export function answerItem(session: Session, answer: string, grade: Grade, today: string): Session {
  const item = session.current;
  if (!item) throw new Error('no open item');
  const attempts = submit({ ...item.attempts, hintUsed: item.hints.length > 0 }, answer, grade);
  // A practice item never completes its word: the word's own item does (D-062).
  const completed = attempts.outcome === 'done' && !item.practice ? { ...session.completed, [item.wordId]: today } : session.completed;
  return {
    ...session,
    completed,
    logSeq: session.logSeq + 1,
    current: { ...item, attempts, feedback: grade.feedback, tiles: [] },
  };
}

/** The Continue button: a missed or hinted word goes to the end of the queue with the same sentence. */
export function advance(session: Session): Session {
  const outcome = session.current?.attempts.outcome;
  if (!outcome) return session;
  const [head, ...rest] = session.queue;
  const queue = outcome === 'requeue' && !head!.practice ? [...rest, head!] : rest;
  return { ...session, queue, current: null, status: queue.length ? 'active' : 'completed' };
}
