import { expect, test } from 'vitest';
import questions from '../../content/sample/questions.json';
import vocabulary from '../../content/sample/vocabulary.json';
import advancedQ from '../../content/draft/advanced/questions.json';
import advancedV from '../../content/draft/advanced/vocabulary.json';
import beginnerQ from '../../content/draft/beginner/questions.json';
import beginnerV from '../../content/draft/beginner/vocabulary.json';
import intermediateQ from '../../content/draft/intermediate/questions.json';
import intermediateV from '../../content/draft/intermediate/vocabulary.json';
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
  ['distractor that is also a synonym', (q) => q[0]!.synonymAnswers.push(q[0]!.distractors[0]!), /or a synonym/],
  ['too few distractors', (q) => q[0]!.distractors.pop(), /3 distinct distractors/],
  ['answer in two lists', (q) => q[6]!.tenseErrors.push('먹습니다'), /listed twice/],
  ['bad highlight', (q) => (q[0]!.targetHighlight = 'juice'), /highlight/],
  ['no meaning hint', (q) => (q[0]!.hintData.meaning = ''), /meaning hint/],
])('rejects %s', (_, breakIt, message) => {
  const q = copy();
  breakIt(q);
  expect(validateContent(vocabulary, q, 'sample').join('\n')).toMatch(message);
});

test('beginner draft passes validation: 100 words, 300 sentences, all drafts with a source', () => {
  expect(validateContent(beginnerV, beginnerQ, 'draft')).toEqual([]);
  expect(beginnerV).toHaveLength(100);
  expect(beginnerQ).toHaveLength(300);
  expect(beginnerV.every((v) => v.level === 'beginner' && v.sourceRefs.some((r) => r.startsWith('nikl-2017')))).toBe(true);
  expect(new Set(beginnerV.map((v) => v.lemma)).size).toBe(100);
});

test('intermediate draft passes validation: 100 words, 300 sentences, all drafts with a source', () => {
  expect(validateContent(intermediateV, intermediateQ, 'draft')).toEqual([]);
  expect(intermediateV).toHaveLength(100);
  expect(intermediateQ).toHaveLength(300);
  expect(intermediateV.every((v) => v.level === 'intermediate' && v.sourceRefs.some((r) => r.startsWith('nikl-2017')))).toBe(true);
  expect(new Set(intermediateV.map((v) => v.lemma)).size).toBe(100);
});

test('advanced draft passes validation: 100 words, 300 sentences, all drafts with a source', () => {
  expect(validateContent(advancedV, advancedQ, 'draft')).toEqual([]);
  expect(advancedV).toHaveLength(100);
  expect(advancedQ).toHaveLength(300);
  expect(advancedV.every((v) => v.level === 'advanced' && v.sourceRefs.some((r) => r.startsWith('nikl-2017')))).toBe(true);
  expect(new Set(advancedV.map((v) => v.lemma)).size).toBe(100);
});

test('particle check: a noun card that cannot take the particle fails; a verb stem before 는 is not checked', () => {
  const q = copy();
  const noun = q.findIndex((x) => vocabulary.find((v) => v.wordId === x.wordId)?.pos === 'noun' && x.koreanText.includes('{{blank}}을'));
  q[noun]!.distractors[0] = '우유';
  expect(validateContent(vocabulary, q, 'sample').join('\n')).toMatch(/card 우유 does not fit the particle 을/);

  const stem = structuredClone(questions);
  const verb = stem.findIndex((x) => vocabulary.find((v) => v.wordId === x.wordId)?.pos === 'verb');
  Object.assign(stem[verb]!, { koreanText: '{{blank}}는 사람이 많아요.', expectedAnswer: '읽', acceptedAnswers: [], tenseErrors: [], inflectionErrors: [], synonymAnswers: [], distractors: ['먹', '가', '보'] });
  expect(validateContent(vocabulary, stem, 'sample').join('\n')).not.toMatch(/particle/);
});

test('sample content cannot sit in the reviewed folder', () => {
  expect(validateContent(vocabulary, questions, 'reviewed')).not.toEqual([]);
});
