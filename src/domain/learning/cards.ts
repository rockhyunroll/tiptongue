import type { Question } from '../../data/content-schema';
import type { HintKind, InputMode, Level } from '../../data/types';
import { normalize } from '../grading/grade';
import { splitSyllable, toJamo } from '../input/hangul';

/** Same seed, same order: card layouts survive a reload. */
export function shuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + i;
    const j = (h >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const EXTRA_CARDS: Record<Level, number> = { beginner: 2, intermediate: 4, advanced: 6 };

export function wordChoices(q: Question, level: Level, seed: string): string[] {
  // Above beginner one natural synonym is offered, which earns a second try instead of a miss.
  const synonym = level === 'beginner' ? [] : q.synonymAnswers.slice(0, 1);
  const wrong = [...new Set([...synonym, ...q.distractors])].slice(0, 3);
  return shuffle([q.expectedAnswer, ...wrong], seed);
}

export interface Tile {
  text: string;
  extra: boolean;
}

export function tiles(q: Question, mode: 'syllableCard' | 'jamoCard', level: Level, seed: string): Tile[] {
  const split = (s: string) => (mode === 'jamoCard' ? toJamo(normalize(s)) : [...normalize(s)]);
  const answer = split(q.expectedAnswer);
  const pool = [...new Set(q.distractors.flatMap(split))].filter((x) => !answer.includes(x));
  const extra = shuffle(pool, `${seed}x`).slice(0, EXTRA_CARDS[level]);
  return shuffle(
    [...answer.map((text) => ({ text, extra: false })), ...extra.map((text) => ({ text, extra: true }))],
    seed,
  );
}

/** What stays on screen after "Remove wrong cards" in this input method. */
export function cardsAfterRemoval(q: Question, mode: InputMode, level: Level, seed: string): string[] {
  if (mode === 'typing') return [];
  if (mode === 'wordCard') {
    let toRemove = 2;
    return wordChoices(q, level, seed).filter((choice) => choice === q.expectedAnswer || toRemove-- <= 0);
  }
  return tiles(q, mode, level, seed)
    .filter((card) => !card.extra)
    .map((card) => card.text);
}

/** Number of cards that completes the answer, or null when the learner must press Check. */
export function autoSubmitLength(q: Question, mode: InputMode, showSyllableCount: boolean): number | null {
  if ((mode !== 'syllableCard' && mode !== 'jamoCard') || !showSyllableCount) return null;
  const length = (s: string) => (mode === 'jamoCard' ? toJamo(normalize(s)).length : normalize(s).length);
  const expected = length(q.expectedAnswer);
  return q.acceptedAnswers.every((a) => length(a) === expected) ? expected : null;
}

export const initials = (answer: string) => [...answer].map((c) => splitSyllable(c)?.[0] ?? c).join('');

/** First `count` syllables; the rest stay hidden. */
export function revealed(answer: string, count: number): string {
  let shown = 0;
  return [...answer].map((c) => (c === ' ' ? ' ' : shown++ < count ? c : '○')).join('');
}

export function availableHints(q: Question, mode: InputMode, used: HintKind[]): HintKind[] {
  const spelled = mode !== 'wordCard';
  const syllables = normalize(q.expectedAnswer).length;
  const all: [HintKind, boolean][] = [
    ['meaning', !used.includes('meaning')],
    ['initials', spelled && !used.includes('initials')],
    ['syllable', spelled && used.filter((u) => u === 'syllable').length < syllables - 1], // never the last one
    ['audio', true],
    ['removeCards', mode !== 'typing' && !used.includes('removeCards')],
    ['reveal', !used.includes('reveal')],
  ];
  return all.filter(([, ok]) => ok).map(([kind]) => kind);
}
