import { expect, test } from 'vitest';
import rawQuestions from '../../content/sample/questions.json';
import rawVocabulary from '../../content/sample/vocabulary.json';
import { questionSchema, vocabularySchema } from '../../src/data/content-schema';
import type { InputMode } from '../../src/data/types';
import { otherWords } from '../../src/domain/content/validate';
import { newAttempts, submit, useHint } from '../../src/domain/grading/attempts';
import { grade, type Verdict } from '../../src/domain/grading/grade';

const questions = rawQuestions.map((q) => questionSchema.parse(q));
const vocabulary = rawVocabulary.map((v) => vocabularySchema.parse(v));
const check = (id: string, answer: string, mode: InputMode = 'typing') => {
  const q = questions.find((x) => x.questionId === id)!;
  return grade(answer, q, mode, otherWords(q.wordId, vocabulary, questions));
};

// [question, answer, input mode, verdict, another try offered]
const CASES: [string, string, InputMode, Verdict, boolean][] = [
  ['meokda-1', '먹어요', 'typing', 'correct', false],
  ['meokda-1', ' 먹어요. ', 'typing', 'correct', false],
  ['meokda-1', '먹어요'.normalize('NFD'), 'typing', 'correct', false],
  ['meokda-1', '먹습니다', 'typing', 'accepted', false],
  ['chupda-1', '춥네요', 'typing', 'accepted', false],
  ['gangwahada-2', '간과하였습니다', 'typing', 'accepted', false],
  ['meokda-1', '먹었어요', 'typing', 'tense', true],
  ['meokda-1', '먹을거예요', 'typing', 'tense', true], // spacing is not graded
  ['chupda-1', '춥어요', 'typing', 'inflection', true],
  ['pyeollihada-1', '편해요', 'typing', 'synonym', true],
  ['pyeollihada-1', '편해요', 'wordCard', 'synonym', true],
  ['bulgapihada-1', '어쩔 수 없어요', 'typing', 'synonym', true],
  ['meokda-1', '머어요', 'typing', 'batchim', true],
  ['meokda-1', '먹어욜', 'typing', 'batchim', true],
  ['yaksok-1', '약솓', 'jamoCard', 'batchim', true],
  ['pyeollihada-1', '편리헤요', 'typing', 'spelling', true], // ㅐ/ㅔ
  ['hakgyo-1', '학꾜', 'typing', 'spelling', true], // written as pronounced
  ['pyeollihada-1', '펴닐해요', 'typing', 'uncertain', true], // whole syllables: could be real misspelling
  ['hakgyo-1', '학쇼', 'typing', 'uncertain', true], // neighbouring key alone is not evidence
  ['geukbokhada-1', '극복했어요ㅛ', 'typing', 'typo', true], // stray jamo
  ['hakgyo-1', '하ㄱ교', 'typing', 'typo', true], // composition broke: same keys
  ['hakgyo-1', '학ㄱ', 'typing', 'typo', true], // vowel never typed
  ['hakgyo-1', '학료', 'typing', 'uncertain', true], // non-adjacent key
  ['hakgyo-1', '학겨', 'typing', 'uncertain', true],
  ['hakgyo-1', '학가', 'typing', 'uncertain', true],
  ['hakgyo-1', '교학', 'syllableCard', 'uncertain', false],
  ['hakgyo-1', '우유', 'wordCard', 'wordChoice', false],
  ['hakgyo-1', '약속', 'typing', 'wordChoice', false], // another sample word
  ['meokda-1', '자요', 'typing', 'wordChoice', false],
  ['meokda-1', '먹어', 'typing', 'uncertain', true], // casual ending, not listed
  ['meokda-1', '사랑해', 'typing', 'uncertain', false],
  ['meokda-1', 'eat', 'typing', 'uncertain', false],
  ['mul-1', '불', 'typing', 'uncertain', true], // 1-syllable answers are never typos
  ['mul-1', '무', 'typing', 'batchim', true],
];

test.each(CASES)('%s "%s" (%s) -> %s', (id, answer, mode, verdict, retry) => {
  expect(check(id, answer, mode)).toMatchObject({ verdict, retryable: retry });
});

test('word cards offer another try only for synonyms', () => {
  expect(check('meokda-1', '먹었어요', 'wordCard').retryable).toBe(false);
});

test('feedback never reveals the answer', () => {
  for (const [id, answer, mode, verdict] of CASES) {
    if (verdict === 'correct' || verdict === 'accepted') continue;
    const q = questions.find((x) => x.questionId === id)!;
    expect(check(id, answer, mode).feedback).not.toContain(q.expectedAnswer);
  }
});

const run = (id: string, answers: string[], hint = false) =>
  answers.reduce((s, a) => submit(s, a, check(id, a)), hint ? useHint(newAttempts()) : newAttempts());

test.each<[string, string, string[], boolean, 'done' | 'requeue' | null]>([
  ['first try', 'hakgyo-1', ['학교'], false, 'done'],
  ['accepted first try', 'meokda-1', ['먹습니다'], false, 'done'],
  ['hint then right', 'hakgyo-1', ['학교'], true, 'requeue'],
  ['typo fixed', 'hakgyo-1', ['학교ㅛ', '학교'], false, 'done'],
  ['two typos fixed', 'hakgyo-1', ['학교ㅛ', '학교ㅛ', '학교'], false, 'done'],
  ['typo fixed with hint', 'hakgyo-1', ['학교ㅛ', '학교'], true, 'requeue'],
  ['tense fixed', 'meokda-1', ['먹었어요', '먹어요'], false, 'requeue'],
  ['inflection fixed', 'chupda-1', ['춥어요', '추워요'], false, 'requeue'],
  ['synonym fixed', 'pyeollihada-1', ['편해요', '편리해요'], false, 'requeue'],
  ['batchim fixed', 'meokda-1', ['머어요', '먹어요'], false, 'requeue'],
  ['typo after a real error', 'meokda-1', ['먹었어요', '먹어요ㅛ', '먹어요'], false, 'requeue'],
  ['still correcting', 'meokda-1', ['먹었어요', '먹었어요'], false, null],
  ['third miss ends it', 'meokda-1', ['먹었어요', '먹었어요', '먹었어요'], false, 'requeue'],
  ['unrelated word ends at once', 'meokda-1', ['자요'], false, 'requeue'],
])('%s', (_, id, answers, hint, outcome) => {
  const state = run(id, answers, hint);
  expect(state.outcome).toBe(outcome);
  expect(state.attempts[0]!.answer).toBe(answers[0]);
});

test('no submission after the item is finished', () => {
  expect(() => submit(run('hakgyo-1', ['학교']), '학교', check('hakgyo-1', '학교'))).toThrow();
});

// Wrong answers that must never get the typo exception.
test.each<[string, string]>([
  ['hakgyo-1', '학쇼'],
  ['hakgyo-1', '학겨'],
  ['hakgyo-1', '학료'],
  ['hakgyo-1', '핚교'],
  ['hakgyo-1', '학교교'],
  ['hakgyo-1', '학'],
  ['pyeollihada-1', '펴닐해요'],
  ['pyeollihada-1', '편라해요'],
  ['pyeollihada-1', '편리해'],
  ['meokda-1', '멀어요'],
  ['meokda-1', '먹어여'],
  ['chupda-1', '추어요'],
  ['chupda-1', '추워용'],
  ['meokda-1', 'ㅋㅋㅋ'],
  ['mul-1', 'ㅁㅜㄹ'.slice(0, 2)],
])('%s "%s" is not a typo', (id, answer) => {
  for (const mode of ['typing', 'jamoCard'] as const) expect(check(id, answer, mode).verdict).not.toBe('typo');
});

test('each verdict records what it rests on', () => {
  expect(check('meokda-1', '먹어요').basis).toBe('answerKey');
  expect(check('meokda-1', '먹었어요').basis).toBe('curated');
  expect(check('meokda-1', '머어요').basis).toBe('rule');
  expect(check('meokda-1', '사랑해').basis).toBe('none');
});

test('spacing: a plain spacing slip passes, a meaning-changing space does not', () => {
  expect(check('bulgapihada-1', '어쩔수없어요').verdict).toBe('synonym');
  expect(check('meokda-1', '먹 어요').verdict).toBe('correct');
  expect(check('geukbokhada-1', '극복 했어요').verdict).toBe('correct');
  const q = questions.find((x) => x.questionId === 'meokda-1')!;
  const negated = { ...q, expectedAnswer: '안돼요', acceptedAnswers: ['큰집'], spacingSensitive: ['큰 집'] };
  expect(grade('안 돼요', negated, 'typing').verdict).not.toBe('correct');
  expect(grade('큰 집', negated, 'typing').verdict).toBe('uncertain');
  expect(grade('큰집', negated, 'typing').verdict).toBe('accepted');
});
