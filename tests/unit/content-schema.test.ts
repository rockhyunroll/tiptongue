import { expect, test } from 'vitest';
import { questionSchema } from '../../src/data/content-schema';

// Fixture for the schema only, not learning content.
const question = {
  questionId: 'q',
  wordId: 'w',
  senseId: 's',
  type: 'sentence',
  koreanText: '저는 {{blank}} 마셔요.',
  englishText: 'I drink water.',
  expectedAnswer: '물을',
  acceptedAnswers: [],
  distractors: [],
  tenseErrors: [],
  inflectionErrors: [],
  synonymAnswers: [],
  sourceRefs: ['test'],
  reviewStatus: 'sample',
  contentVersion: 1,
};

test('question needs exactly one blank', () => {
  expect(questionSchema.safeParse(question).success).toBe(true);
  for (const koreanText of ['빈칸 없음', '{{blank}} {{blank}}']) {
    expect(questionSchema.safeParse({ ...question, koreanText }).success).toBe(false);
  }
});

test('unknown fields and empty answers are rejected', () => {
  expect(questionSchema.safeParse({ ...question, typo: 1 }).success).toBe(false);
  expect(questionSchema.safeParse({ ...question, expectedAnswer: ' ' }).success).toBe(false);
});
