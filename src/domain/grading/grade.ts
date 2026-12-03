import type { Question } from '../../data/content-schema';
import type { InputMode } from '../../data/types';
import { splitSyllable, toJamo } from '../input/hangul';

export type Verdict =
  | 'correct'
  | 'accepted'
  | 'tense'
  | 'inflection'
  | 'synonym'
  | 'batchim'
  | 'spelling'
  | 'typo'
  | 'wordChoice'
  | 'uncertain';

export interface Grade {
  verdict: Verdict;
  /** What the verdict rests on: the answer key, a curated wrong list, a jamo rule, or nothing. */
  basis: 'answerKey' | 'curated' | 'rule' | 'none';
  /** Close or ambiguous enough to offer another try. */
  retryable: boolean;
  feedback: string;
}

// Feedback must never contain the answer: it is shown while corrections are still open.
export const FEEDBACK: Record<Verdict, string> = {
  correct: 'Correct!',
  accepted: 'Correct! This answer also works here.',
  tense: 'Check the tense. When does this happen?',
  inflection: 'The word is right, but check how its ending changes.',
  synonym: 'That can be a natural way to say it. Now try the word we are practising.',
  batchim: 'Check the final consonant (batchim).',
  spelling: 'Check the spelling: some sounds here look or sound alike.',
  typo: 'Looks like a typing slip. Try again.',
  wordChoice: 'That is a different word.',
  uncertain: 'Not quite.',
};

const tidy = (s: string) => s.normalize('NFC').replace(/[.,!?~]/g, '').trim().replace(/\s+/g, ' ');
/** Key for list lookups: spacing and end punctuation removed. */
export const normalize = (s: string) => tidy(s).replace(/ /g, '');

// Spacing is not graded, except where it changes meaning: a negator (안/못) split off or glued on,
// or a spelling the question lists in spacingSensitive.
function spacingChangesMeaning(raw: string, target: string, question: Question): boolean {
  const a = tidy(raw);
  const b = tidy(target);
  if (a === b) return false;
  const negators = (s: string) => s.split(' ').filter((w) => w === '안' || w === '못').length;
  return negators(a) !== negators(b) || (question.spacingSensitive ?? []).some((x) => tidy(x) === a);
}

// Optimal string alignment distance (adjacent swap counts as 1).
function distance(a: string[], b: string[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, d[i - 2]![j - 2]! + 1);
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
}

const CONFUSABLE = [
  ['ㅐㅔ', 'ㅒㅖ', 'ㅙㅚㅞ'], // vowels
  ['ㄱㄲㅋ', 'ㄷㄸㅌ', 'ㅂㅃㅍ', 'ㅅㅆ', 'ㅈㅉㅊ'], // initials
] as const;

// Only when exactly one letter position differs; otherwise the cause is not clear.
function syllableError(answer: string, target: string): 'batchim' | 'spelling' | null {
  if (answer.length !== target.length) return null;
  const diffs: { part: number; a: string; b: string }[] = [];
  for (let i = 0; i < target.length; i++) {
    if (answer[i] === target[i]) continue;
    const a = splitSyllable(answer[i]!);
    const b = splitSyllable(target[i]!);
    if (!a || !b) return null;
    for (let part = 0; part < 3; part++) if (a[part] !== b[part]) diffs.push({ part, a: a[part]!, b: b[part]! });
  }
  const [diff] = diffs;
  if (!diff || diffs.length !== 1) return null;
  if (diff.part === 2) return 'batchim';
  const groups = CONFUSABLE[diff.part === 1 ? 0 : 1];
  return groups.some((g) => g.includes(diff.a) && g.includes(diff.b)) ? 'spelling' : null;
}

export const jamoDistance = (a: string, b: string) => distance(toJamo(normalize(a)), toJamo(normalize(b)));

// A slip is claimed only on evidence no real word could produce: a jamo left standing alone,
// with the keys at most one jamo away from the answer. Whole-syllable differences (including
// neighbouring keys) may be knowledge errors, so they never earn the typo exception.
function isSlip(answer: string, target: string, mode: InputMode): boolean {
  if (mode !== 'typing' && mode !== 'jamoCard') return false;
  if (target.length < 2 || !/[ㄱ-ㅣ]/.test(answer) || /[ㄱ-ㅣ]/.test(target)) return false;
  return distance(toJamo(answer), toJamo(target)) <= 1;
}

/**
 * @param otherWords normalized answers and lemmas of *other* vocabulary items.
 * Curated lists are checked before any rule; without evidence the result is 'uncertain'.
 */
export function grade(raw: string, question: Question, mode: InputMode, otherWords: ReadonlySet<string> = new Set()): Grade {
  const answer = normalize(raw);
  const has = (list: string[]) => list.some((x) => normalize(x) === answer);
  const result = (verdict: Verdict, retryable: boolean, basis: Grade['basis']): Grade => ({
    verdict,
    basis,
    retryable: retryable && (mode !== 'wordCard' || verdict === 'synonym'),
    feedback: question.feedbackByError?.[verdict] ?? FEEDBACK[verdict],
  });

  const right = [question.expectedAnswer, ...question.acceptedAnswers].find((x) => normalize(x) === answer);
  if (right !== undefined) {
    if (spacingChangesMeaning(raw, right, question)) return result('uncertain', true, 'rule');
    return result(right === question.expectedAnswer ? 'correct' : 'accepted', false, 'answerKey');
  }
  if (has(question.tenseErrors)) return result('tense', true, 'curated');
  if (has(question.inflectionErrors)) return result('inflection', true, 'curated');
  if (has(question.synonymAnswers)) return result('synonym', true, 'curated');
  if (has(question.distractors) || otherWords.has(answer)) return result('wordChoice', false, 'curated');

  const targets = [question.expectedAnswer, ...question.acceptedAnswers].map(normalize);
  for (const target of targets) {
    const error = syllableError(answer, target);
    if (error) return result(error, true, 'rule');
  }
  if (targets.some((target) => isSlip(answer, target, mode))) return result('typo', true, 'rule');
  const close = targets.some((target) => distance(toJamo(answer), toJamo(target)) <= (target.length < 2 ? 1 : 2));
  return result('uncertain', close, 'none');
}
