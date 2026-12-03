import { expect, test } from 'vitest';
import { content } from '../../src/data/content';
import { validateContent } from '../../src/domain/content/validate';
import { cardsAfterRemoval } from '../../src/domain/learning/cards';
import { Again, Good, Hard } from '../../src/domain/learning/fsrs';
import { ambiguousSlip, decide, exposure, type FirstItemEvidence, modeCap, removalReveals } from '../../src/domain/learning/rating';

const q = (id: string) => content.questions.find((x) => x.questionId === id)!;
const mul = q('mul-1'); // 물: one syllable
const hakgyo = q('hakgyo-1'); // 학교
const base: FirstItemEvidence = { verdicts: ['correct'], outcome: 'done', ended: false, hints: [], modes: ['typing'], ambiguous: false, carried: 0 };
const rating = (e: Partial<FirstItemEvidence>, question = hakgyo) => decide({ ...base, ...e }, question);

test('R-01: a clean first answer is rated by input method; Easy never', () => {
  expect(modeCap('typing', hakgyo)).toBe(Good);
  expect(modeCap('jamoCard', hakgyo)).toBe(Good);
  expect(modeCap('syllableCard', hakgyo)).toBe(Good);
  expect(modeCap('syllableCard', mul)).toBe(Hard);
  expect(modeCap('wordCard', hakgyo)).toBe(Hard);
  expect(modeCap('jamoCard', mul)).toBe(Good);
});

test('R-02: the easiest method on screen before the first answer caps it', () => {
  expect(rating({ modes: ['wordCard', 'typing'] })).toEqual({ kind: 'rate', rating: Hard, reason: 'clean' });
  expect(rating({ modes: ['typing', 'jamoCard'] })).toEqual({ kind: 'rate', rating: Good, reason: 'clean' });
});

test('R-03…R-06: only a clean, unambiguous slip fix earns Hard; the decision waits for the fix', () => {
  expect(rating({ verdicts: ['typo'], outcome: null })).toEqual({ kind: 'open' });
  expect(rating({ verdicts: ['typo', 'correct'] })).toEqual({ kind: 'rate', rating: Hard, reason: 'slip' });
  expect(rating({ verdicts: ['typo', 'typo', 'correct'] })).toEqual({ kind: 'rate', rating: Hard, reason: 'slip' });
  expect(rating({ verdicts: ['typo'], outcome: null, ended: true })).toEqual({ kind: 'rate', rating: Again, reason: 'answeredThenEnded' });
  expect(rating({ verdicts: ['typo', 'correct'], outcome: 'requeue', hints: ['partial'] })).toMatchObject({ rating: Again });
  expect(rating({ verdicts: ['typo', 'correct'], ambiguous: true })).toEqual({ kind: 'rate', rating: Again, reason: 'slipAmbiguous' });
  expect(rating({ verdicts: ['typo', 'correct'], modes: ['wordCard', 'typing'] })).toEqual({ kind: 'rate', rating: Again, reason: 'slipExposed' });
  expect(rating({ verdicts: ['typo', 'correct'], carried: 1 })).toEqual({ kind: 'rate', rating: Again, reason: 'carriedCue' });
});

test('R-06: a slip that is also one jamo from another real word is ambiguous', () => {
  expect(ambiguousSlip('학교ㅇ', new Set(['학굥']))).toBe(true);
  expect(ambiguousSlip('학ㄱ교', new Set(['약국', '우유']))).toBe(false);
});

test('R-08, R-09: other corrections and hinted answers are Again (Hard never for tense or inflection)', () => {
  expect(rating({ verdicts: ['tense', 'correct'], outcome: 'requeue' })).toEqual({ kind: 'rate', rating: Again, reason: 'requeue' });
  expect(rating({ verdicts: ['inflection', 'correct'], outcome: 'requeue' })).toMatchObject({ rating: Again });
  expect(rating({ verdicts: ['correct'], outcome: 'requeue', hints: ['partial'] })).toMatchObject({ rating: Again });
  expect(rating({ verdicts: ['correct'], outcome: 'requeue', hints: ['reveal'] })).toMatchObject({ rating: Again });
});

test('R-10…R-12: unanswered: reveal is Again, partial is pending, nothing is no rating; open until ended', () => {
  const unanswered = { verdicts: [], outcome: null, ended: true };
  expect(rating({ ...unanswered, hints: ['partial', 'reveal'] })).toEqual({ kind: 'rate', rating: Again, reason: 'revealedThenEnded' });
  expect(rating({ ...unanswered, hints: ['partial'] })).toEqual({ kind: 'pending' });
  expect(rating({ ...unanswered, hints: [] })).toEqual({ kind: 'none' });
  expect(rating({ ...unanswered, ended: false, hints: ['reveal'] })).toEqual({ kind: 'open' });
});

test('R-13: a carried cue makes any answer Again', () => {
  expect(rating({ carried: 2 })).toEqual({ kind: 'rate', rating: Again, reason: 'carriedCue' });
  expect(rating({ outcome: 'requeue', verdicts: ['uncertain'], carried: 1 })).toMatchObject({ rating: Again });
});

test('Remove wrong cards reveals the answer only when the remaining cards settle it', () => {
  const seed = 's:x';
  // 물 by syllable cards: one card left, one string.
  expect(removalReveals(cardsAfterRemoval(mul, 'syllableCard', 'beginner', seed), 'syllableCard', mul, true)).toBe(true);
  // 물 by jamo cards: ㅁ ㅜ ㄹ also make 룸.
  expect(removalReveals(['ㅁ', 'ㅜ', 'ㄹ'], 'jamoCard', mul, true)).toBe(false);
  // 학교 by syllable cards: 교학 is possible too.
  expect(removalReveals(['학', '교'], 'syllableCard', hakgyo, true)).toBe(false);
  // Word cards keep one wrong choice.
  expect(removalReveals(cardsAfterRemoval(hakgyo, 'wordCard', 'beginner', seed), 'wordCard', hakgyo, true)).toBe(false);
  // Every arrangement is an accepted answer: settled.
  expect(removalReveals(['학', '교'], 'syllableCard', { ...hakgyo, acceptedAnswers: ['교학'] }, true)).toBe(true);
  // Too many cards to check: counted as partial.
  expect(removalReveals([...'가나다라마바사아자'], 'syllableCard', hakgyo, false)).toBe(false);
  expect(exposure({ kind: 'removeCards', mode: 'syllableCard' }, mul, 'beginner', seed, true)).toBe('reveal');
  expect(exposure({ kind: 'removeCards', mode: null }, mul, 'beginner', seed, true)).toBe('partial'); // method unknown
  expect(exposure({ kind: 'audio', mode: 'typing' }, hakgyo, 'beginner', seed, true)).toBe('reveal');
  expect(exposure({ kind: 'initials', mode: 'typing' }, hakgyo, 'beginner', seed, true)).toBe('partial');
});

test('R-29: Remove wrong cards is judged in every method it was later shown in, with the context recorded then', () => {
  const seed = 's:x';
  const wordCard = { kind: 'removeCards', mode: 'wordCard' } as const;
  expect(exposure(wordCard, mul, 'beginner', seed, true)).toBe('partial');
  expect(exposure(wordCard, mul, 'beginner', seed, true, [{ mode: 'syllableCard', syllableCount: true }])).toBe('reveal');
  expect(exposure(wordCard, mul, 'beginner', seed, true, [{ mode: 'jamoCard', syllableCount: true }])).toBe('partial'); // ㅁㅜㄹ: 물 or 룸
  // A view known only from a later screen counts even when the hint's own method is unknown (before DB v3).
  expect(exposure({ kind: 'removeCards', mode: null }, mul, 'beginner', seed, false, [{ mode: 'syllableCard', syllableCount: false }])).toBe('reveal');
  // Views belong to Remove wrong cards only.
  expect(exposure({ kind: 'meaning', mode: 'wordCard' }, mul, 'beginner', seed, true, [{ mode: 'syllableCard', syllableCount: true }])).toBe('partial');
});

test('R-07: feedback that contains an accepted answer is refused by content validation', () => {
  const vocabulary = content.vocabulary.filter((v) => v.wordId === 'hakgyo').map((v) => ({ ...v, reviewStatus: 'reviewed' }));
  const questions = content.questions
    .filter((x) => x.wordId === 'hakgyo')
    .map((x) => ({ ...x, reviewStatus: 'reviewed', feedbackByError: { typo: 'Try 학교.' } }));
  expect(validateContent(vocabulary, questions, 'reviewed')).toContain('hakgyo-1: feedback reveals the answer');
});
