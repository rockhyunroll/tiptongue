import { expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { autoSubmitLength, hintFor, initials, revealed, tiles, wordChoices } from '../../src/domain/learning/cards';

const q = (id: string) => content.questions.find((x) => x.questionId === id)!;

test('every question yields 4 choices and enough cards to build the answer', () => {
  for (const question of content.questions) {
    const choices = wordChoices(question, 's');
    expect(new Set(choices).size).toBe(4);
    expect(choices).toContain(question.expectedAnswer);
    expect(choices.filter((c) => question.acceptedAnswers.includes(c))).toEqual([]);
    expect(choices.filter((c) => question.synonymAnswers.includes(c))).toEqual([]);
    for (const mode of ['syllableCard', 'jamoCard'] as const) {
      const cards = tiles(question, mode, 'advanced', 's');
      expect(tiles(question, mode, 'advanced', 's')).toEqual(cards);
      expect(cards.filter((c) => !c.extra).length).toBeGreaterThan(0);
    }
  }
});

test('auto submit only when the count is shown and all answers share a length', () => {
  expect(autoSubmitLength(q('hakgyo-1'), 'syllableCard', true)).toBe(2);
  expect(autoSubmitLength(q('hakgyo-1'), 'jamoCard', true)).toBe(5);
  expect(autoSubmitLength(q('hakgyo-1'), 'syllableCard', false)).toBeNull();
  expect(autoSubmitLength(q('meokda-1'), 'syllableCard', true)).toBeNull(); // 먹어요 / 먹습니다
  expect(autoSubmitLength(q('hakgyo-1'), 'typing', true)).toBeNull();
});

test('hints per input mode', () => {
  const hint = (answer: string) => hintFor({ ...q('mul-1'), expectedAnswer: answer }, 'typing');
  expect(hintFor(q('mul-1'), 'wordCard')).toEqual(['removeCards']);
  expect(hint('물')).toEqual(['initials']);
  expect(hint('학교')).toEqual(['syllable']);
  expect(hint('선생님')).toEqual(['syllable']);
  expect(hint('들어오세요')).toEqual(['syllable', 'syllable']);
  expect(initials('학교')).toBe('ㅎㄱ');
  expect(revealed('먹을 거', 2)).toBe('먹을 ○');
});
