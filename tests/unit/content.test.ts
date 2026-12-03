import { expect, test } from 'vitest';
import questions from '../../content/sample/questions.json';
import vocabulary from '../../content/sample/vocabulary.json';
import { validateContent } from '../../src/domain/content/validate';

const copy = () => structuredClone(questions);

test('sample bundle passes validation and is marked unreviewed', () => {
  expect(validateContent(vocabulary, questions, 'sample')).toEqual([]);
  expect(vocabulary).toHaveLength(10);
  expect(questions).toHaveLength(30);
  expect([...vocabulary, ...questions].every((x) => x.reviewStatus === 'sample')).toBe(true);
  expect(new Set(vocabulary.map((v) => v.level)).size).toBe(3);
});

test.each<[string, (q: ReturnType<typeof copy>) => void, RegExp]>([
  ['duplicate id', (q) => (q[1]!.questionId = q[0]!.questionId), /duplicate questionId/],
  ['missing sentence', (q) => q.pop(), /2 questions/],
  ['bad reference', (q) => (q[0]!.wordId = 'nope'), /unknown wordId/],
  ['accepted answer as distractor', (q) => (q[0]!.distractors[0] = '물'), /distractor is an accepted answer/],
  ['too few distractors', (q) => q[0]!.distractors.pop(), /3 distinct distractors/],
  ['answer in two lists', (q) => q[6]!.tenseErrors.push('먹습니다'), /listed twice/],
  ['bad highlight', (q) => (q[0]!.targetHighlight = 'juice'), /highlight/],
  ['no meaning hint', (q) => (q[0]!.hintData.meaning = ''), /meaning hint/],
])('rejects %s', (_, breakIt, message) => {
  const q = copy();
  breakIt(q);
  expect(validateContent(vocabulary, q, 'sample').join('\n')).toMatch(message);
});

test('sample content cannot sit in the reviewed folder', () => {
  expect(validateContent(vocabulary, questions, 'reviewed')).not.toEqual([]);
});
