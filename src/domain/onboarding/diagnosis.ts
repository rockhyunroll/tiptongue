import type { Question, Vocabulary } from '../../data/content-schema';
import type { Level } from '../../data/types';
import { normalize } from '../grading/grade';
import { shuffle } from '../learning/cards';

// Level check rules (D-019, docs/12 4). An initial draft: not a TOPIK grade, to be tuned on real results.
export const STAGES = 3;
export const PER_STAGE = 5;
export const TOTAL = STAGES * PER_STAGE;
const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];
const step = (level: Level, by: number) => LEVELS[Math.min(2, Math.max(0, LEVELS.indexOf(level) + by))]!;

export interface Answered {
  level: Level; // the stage's level
  correct: boolean;
}

/** 4–5 right: one level up; 3: stay; 0–2: one level down. At either end the level stays. */
export const nextLevel = (level: Level, correct: number): Level => step(level, correct >= 4 ? 1 : correct === 3 ? 0 : -1);

/** Each stage's level and score, in order; the last may be unfinished. */
export function stages(items: Answered[]): { level: Level; correct: number; count: number }[] {
  const out: { level: Level; correct: number; count: number }[] = [];
  items.forEach((item, i) => {
    if (i % PER_STAGE === 0) out.push({ level: item.level, correct: 0, count: 0 });
    const stage = out.at(-1)!;
    stage.count++;
    if (item.correct) stage.correct++;
  });
  return out;
}

/** The level the next question is asked at. Starts at intermediate. */
export function levelNow(items: Answered[]): Level {
  const done = stages(items);
  const last = done.at(-1);
  if (!last) return 'intermediate';
  return last.count < PER_STAGE ? last.level : nextLevel(last.level, last.correct);
}

/**
 * Only a finished check recommends: the third stage's level with 3 or more right, otherwise one level below
 * (never below beginner). A level never asked is never recommended.
 */
export function recommend(items: Answered[]): Level | null {
  if (items.length < TOTAL) return null;
  const last = stages(items).at(-1)!;
  return last.correct >= 3 ? last.level : step(last.level, -1);
}

/** Right when the chosen card is an accepted answer; a synonym or any other card is wrong. */
export const isRight = (choice: string | null, q: Question) =>
  choice !== null && [q.expectedAnswer, ...q.acceptedAnswers].map(normalize).includes(normalize(choice));

/**
 * The next question at `level`: a word only once per check, sentences not seen in earlier checks first.
 * null ends the check. `sample` (development only, never recommends) takes an unasked word of another level
 * when `level` has none left, and ends when every word has been asked: no word is repeated to fill 15.
 */
export function pickQuestion(
  input: { questions: Question[]; vocabulary: Vocabulary[]; level: Level; asked: string[]; seenBefore: ReadonlySet<string>; seed: string },
  sample: boolean,
): Question | null {
  const { questions, vocabulary, level, asked, seenBefore, seed } = input;
  const levelOf = new Map(vocabulary.map((v) => [v.wordId, v.level]));
  const askedWords = new Set(questions.filter((q) => asked.includes(q.questionId)).map((q) => q.wordId));
  const open = shuffle(
    questions.filter((q) => !asked.includes(q.questionId)),
    seed,
  ).sort((a, b) => Number(seenBefore.has(a.questionId)) - Number(seenBefore.has(b.questionId)));
  const fresh = (q: Question) => !askedWords.has(q.wordId);
  const atLevel = (q: Question) => levelOf.get(q.wordId) === level;
  return open.find((q) => atLevel(q) && fresh(q)) ?? (sample ? open.find(fresh) : undefined) ?? null;
}
