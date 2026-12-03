import { z } from 'zod';
import { questionSchema, vocabularySchema, type Question, type Vocabulary } from '../../data/content-schema';
import { grade, normalize } from '../grading/grade';
import { assemble, toJamo } from '../input/hangul';

export const QUESTIONS_PER_WORD = 3;

/** Returns human-readable problems; an empty list means the bundle passed. */
export function validateContent(rawVocabulary: unknown, rawQuestions: unknown, folder: 'sample' | 'reviewed'): string[] {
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
    if (count !== QUESTIONS_PER_WORD) errors.push(`${v.wordId}: ${count} questions`);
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
    if ([...q.tenseErrors, ...q.inflectionErrors].some((x) => distractors.includes(normalize(x)))) {
      fail('distractor is also a form error');
    }
    for (const answer of [q.expectedAnswer, ...q.acceptedAnswers]) {
      if (assemble(toJamo(answer)) !== answer) fail(`jamo round trip fails for ${answer}`);
    }
    for (const message of Object.values(q.feedbackByError ?? {})) {
      if (right.some((r) => normalize(message).includes(r))) fail('feedback reveals the answer');
    }
    if (grade(q.expectedAnswer, q, 'typing').verdict !== 'correct') fail('expected answer does not grade as correct');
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
