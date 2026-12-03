import type { Question } from '../../data/content-schema';
import type { HintKind, InputMode, Level } from '../../data/types';
import type { Verdict } from '../grading/grade';
import { jamoDistance, normalize } from '../grading/grade';
import { assemble } from '../input/hangul';
import { cardsAfterRemoval } from './cards';
import { Again, Good, Hard, type Grade3 } from './fsrs';

// Korvoca's initial rating policy (D-016, docs/11 2). Not a copy of any other service; its learning effect is unproven.

/** The best grade a clean first answer can earn when this input method was on screen (docs/11 2.2, 2.5). */
export function modeCap(mode: InputMode, question: Question): Grade3 {
  if (mode === 'wordCard') return Hard;
  if (mode === 'syllableCard' && normalize(question.expectedAnswer).length === 1) return Hard;
  return Good;
}

const MAX_CARDS = 8; // beyond this the check is not attempted and the hint counts as partial

function permutations(items: string[]): string[][] {
  if (items.length <= 1) return [items];
  const out: string[][] = [];
  items.forEach((item, i) => {
    if (items.indexOf(item) !== i) return; // same card text twice: one branch is enough
    for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) out.push([item, ...rest]);
  });
  return out;
}

/**
 * True when the cards left after "Remove wrong cards" can only form accepted answers, so the learner can
 * settle the whole answer, order included, without recall (docs/11 2.7). Unsure means partial.
 */
export function removalReveals(cards: string[], mode: InputMode, question: Question, showSyllableCount: boolean): boolean {
  if (mode === 'typing' || !cards.length || cards.length > MAX_CARDS) return false;
  const right = new Set([question.expectedAnswer, ...question.acceptedAnswers].map(normalize));
  let candidates =
    mode === 'wordCard'
      ? cards.map(normalize)
      : permutations(cards)
          .map((p) => (mode === 'jamoCard' ? assemble(p) : p.join('')))
          .filter((text) => !/[ㄱ-ㅣ]/.test(text)); // a lone jamo is visibly not a word
  if (showSyllableCount && mode !== 'wordCard') {
    candidates = candidates.filter((text) => text.length === normalize(question.expectedAnswer).length);
  }
  return candidates.length > 0 && candidates.every((text) => right.has(text));
}

export type Exposure = 'reveal' | 'partial';

/** A screen with the removed cards: the method and the syllable-count setting it was shown with. */
export interface Shown {
  mode: InputMode;
  syllableCount: boolean;
}

/** The removal stays on in every card method, so each screen it was shown on is judged as recorded. */
export const settledBy = <V extends Shown>(views: readonly V[], question: Question, level: Level, seed: string) =>
  views.find((v) => removalReveals(cardsAfterRemoval(question, v.mode, level, seed), v.mode, question, v.syllableCount));

/**
 * Show answer and Listen give the answer away; Remove wrong cards only when a screen it was shown on settles
 * it: its own (unknown before DB v3: unsure) or a later one in `views`.
 */
export function exposure(
  hint: { kind: HintKind; mode: InputMode | null },
  question: Question,
  level: Level,
  seed: string,
  showSyllableCount: boolean,
  views: readonly Shown[] = [],
): Exposure {
  if (hint.kind === 'reveal' || hint.kind === 'audio') return 'reveal';
  if (hint.kind !== 'removeCards') return 'partial';
  const own = hint.mode ? [{ mode: hint.mode, syllableCount: showSyllableCount }] : [];
  return settledBy([...own, ...views], question, level, seed) ? 'reveal' : 'partial';
}

/** A slip that is also one jamo from another word could be either: no Hard on it (docs/11 2.3). */
export const ambiguousSlip = (answer: string, otherWords: ReadonlySet<string>) =>
  [...otherWords].some((w) => jamoDistance(answer, w) <= 1);

export interface FirstItemEvidence {
  verdicts: Verdict[];
  outcome: 'done' | 'requeue' | null;
  /** The session is being ended with this item still open. */
  ended: boolean;
  /** Exposure of every hint this item took, before the first answer or during corrections. */
  hints: Exposure[];
  /** Input methods on screen up to the first answer. */
  modes: InputMode[];
  /** Some slip in the attempts could belong to another word. */
  ambiguous: boolean;
  /** Carried cues read for this rating. */
  carried: number;
}

export type Reason =
  | 'clean'
  | 'slip'
  | 'slipAmbiguous'
  | 'slipExposed'
  | 'carriedCue'
  | 'requeue'
  | 'answeredThenEnded'
  | 'revealedThenEnded';

export type Decision =
  | { kind: 'rate'; rating: Grade3; reason: Reason }
  | { kind: 'pending' } // partial hints, no answer: carry the cues
  | { kind: 'none' } // shown only
  | { kind: 'open' }; // not decided yet (e.g. a slip awaiting its correction)

const rate = (rating: Grade3, reason: Reason): Decision => ({ kind: 'rate', rating, reason });

/** The rating of the first item of a word in a session (docs/11 2.2–2.4). */
export function decide(e: FirstItemEvidence, question: Question): Decision {
  if (e.outcome === 'done') {
    // `done` already means no hint and nothing but slips before the right answer (session rule).
    if (e.carried) return rate(Again, 'carriedCue');
    const cap = Math.min(...e.modes.map((m) => modeCap(m, question))) as Grade3;
    if (e.verdicts.length === 1) return rate(cap, 'clean');
    if (e.ambiguous) return rate(Again, 'slipAmbiguous');
    if (cap < Good) return rate(Again, 'slipExposed');
    return rate(Hard, 'slip');
  }
  if (e.outcome === 'requeue') return rate(Again, e.carried && !e.hints.length && e.verdicts.length === 1 ? 'carriedCue' : 'requeue');
  if (!e.ended) return { kind: 'open' };
  if (e.verdicts.length) return rate(Again, 'answeredThenEnded');
  if (e.hints.includes('reveal')) return rate(Again, 'revealedThenEnded');
  return e.hints.length ? { kind: 'pending' } : { kind: 'none' };
}
