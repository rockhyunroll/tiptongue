import { z } from 'zod';
import { questionSchema, vocabularySchema, type Question, type Vocabulary } from '../../data/content-schema';
import { grade, normalize } from '../grading/grade';
import { assemble, toJamo } from '../input/hangul';

export const QUESTIONS_PER_WORD = 3;

/** Returns human-readable problems; an empty list means the bundle passed. */
export function validateContent(rawVocabulary: unknown, rawQuestions: unknown, folder: 'sample' | 'draft' | 'reviewed'): string[] {
  const parsedV = z.array(vocabularySchema).safeParse(rawVocabulary);
  const parsedQ = z.array(questionSchema).safeParse(rawQuestions);
  if (!parsedV.success) return [`vocabulary: ${z.prettifyError(parsedV.error)}`];
  if (!parsedQ.success) return [`questions: ${z.prettifyError(parsedQ.error)}`];
  const vocabulary: Vocabulary[] = parsedV.data;
  const questions: Question[] = parsedQ.data;
  const errors: string[] = [];

  const duplicates = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);
  for (const id of duplicates(vocabulary.map((v) => v.wordId))) errors.push(`duplicate wordId ${id}`);
  for (const id of duplicates(questions.map((q) => q.questionId))) errors.push(`duplicate questionId ${id}`);

  for (const item of [...vocabulary, ...questions]) {
    if (item.reviewStatus !== folder) errors.push(`${item.wordId}: reviewStatus ${item.reviewStatus} in ${folder}/`);
  }
  for (const v of vocabulary) {
    const count = questions.filter((q) => q.wordId === v.wordId).length;
    // A video lesson word has its original sentence and one application sentence (D-062).
    if (count !== (v.course === 'v-drive' ? 2 : QUESTIONS_PER_WORD)) errors.push(`${v.wordId}: ${count} questions`);
  }
  for (const q of questions) {
    const fail = (message: string) => errors.push(`${q.questionId}: ${message}`);
    const word = vocabulary.find((v) => v.wordId === q.wordId);
    if (!word) fail('unknown wordId');
    else if (word.senseId !== q.senseId) fail('senseId mismatch');
    if (!q.hintData?.meaning) fail('missing meaning hint');
    if (q.targetHighlight && !q.englishText.includes(q.targetHighlight)) fail('highlight not in translation');

    const right = [q.expectedAnswer, ...q.acceptedAnswers].map(normalize);
    const wrongLists = [q.tenseErrors, q.inflectionErrors, q.synonymAnswers];
    const wrong = wrongLists.flat().map(normalize);
    const distractors = q.distractors.map(normalize);
    if (new Set(distractors).size < 3) fail('word cards need 3 distinct distractors');
    if (duplicates([...right, ...wrong]).length) fail('answer listed twice');
    if (distractors.some((d) => right.includes(d))) fail('distractor is an accepted answer');
    if ([...q.tenseErrors, ...q.inflectionErrors, ...q.synonymAnswers].some((x) => distractors.includes(normalize(x)))) {
      fail('distractor is also a form error or a synonym');
    }
    for (const answer of [q.expectedAnswer, ...q.acceptedAnswers]) {
      if (assemble(toJamo(answer)) !== answer) fail(`jamo round trip fails for ${answer}`);
    }
    for (const message of Object.values(q.feedbackByError ?? {})) {
      if (right.some((r) => normalize(message).includes(r))) fail('feedback reveals the answer');
    }
    if (grade(q.expectedAnswer, q, 'typing').verdict !== 'correct') fail('expected answer does not grade as correct');
    // Only a noun answer is followed by a particle; after a verb stem "는/은" is an ending (읽는 사람).
    const particle = word?.pos === 'noun' ? particleAfterBlank(q.koreanText) : null;
    if (particle) {
      for (const answer of [q.expectedAnswer, ...q.acceptedAnswers]) {
        if (!fitsParticle(answer, particle)) fail(`${answer} does not fit the particle ${particle}`);
      }
      // A card that cannot take the particle gives the answer away.
      for (const d of q.distractors) if (!fitsParticle(d, particle)) fail(`card ${d} does not fit the particle ${particle}`);
    }
  }
  return errors;
}

/** Answers and lemmas belonging to other words, used to recognise a wrong word choice. */
export function otherWords(wordId: string, vocabulary: Vocabulary[], questions: Question[]): Set<string> {
  const mine = new Set(
    questions.filter((q) => q.wordId === wordId).flatMap((q) => [q.expectedAnswer, ...q.acceptedAnswers].map(normalize)),
  );
  const others = [
    ...vocabulary.filter((v) => v.wordId !== wordId).map((v) => v.lemma),
    ...questions.filter((q) => q.wordId !== wordId).flatMap((q) => [q.expectedAnswer, ...q.acceptedAnswers]),
  ].map(normalize);
  return new Set(others.filter((w) => !mine.has(w)));
}

/** Particles whose form depends on whether the word before ends in a consonant: [after a consonant, after a vowel]. */
const PARTICLES: [string, string][] = [
  ['을', '를'],
  ['은', '는'],
  ['과', '와'],
  ['이', '가'],
];

/** The batchim-dependent particle right after the blank, if any ("{{blank}}을 ..."). */
export function particleAfterBlank(koreanText: string): string | null {
  const after = koreanText.split('{{blank}}')[1] ?? '';
  for (const pair of PARTICLES) {
    for (const p of pair) if (after.startsWith(p) && (after.length === p.length || /[\s.,?!~]/.test(after[p.length]!))) return p;
  }
  return null;
}

/** Whether `word` can take `particle`: 을/은/과/이 after a final consonant, 를/는/와/가 after a vowel. */
export function fitsParticle(word: string, particle: string): boolean {
  const last = word.at(-1)!.charCodeAt(0) - 0xac00;
  if (last < 0 || last > 11171) return true; // not a Hangul syllable: not checked
  const consonant = last % 28 !== 0;
  return PARTICLES.some(([c, v]) => (particle === c && consonant) || (particle === v && !consonant));
}
