import { expect, test } from 'vitest';
import { boundary, soundsOpen, utterances, type Piece } from '../../src/domain/clips/utterances';

const p = (start: number, end: number, text: string): Piece => ({ start, end, text });
const g = { start: 0, words: 0 };

test('pieces are joined only when the first is unfinished and the gap is short; text and times are kept', () => {
  const pieces = [p(0, 1.2, '그래야 마음이'), p(1.3, 2.4, '이렇게 들어가거든요'), p(2.5, 3, '왜냐면')];
  const u = utterances(pieces);
  expect(u).toEqual([
    { from: 0, to: 1, start: 0, end: 2.4, text: '그래야 마음이 이렇게 들어가거든요', endsBy: 'complete' },
    { from: 2, to: 2, start: 2.5, end: 3, text: '왜냐면', endsBy: null },
  ]);
  // The pieces themselves are untouched.
  expect(pieces).toEqual([p(0, 1.2, '그래야 마음이'), p(1.3, 2.4, '이렇게 들어가거든요'), p(2.5, 3, '왜냐면')]);
  // Nothing but single spaces is added.
  expect(u.map((x) => x.text.replace(/ /g, '')).join('')).toBe(pieces.map((x) => x.text.replace(/ /g, '')).join(''));
});

test('each reason to keep pieces apart', () => {
  expect(boundary(p(0, 1, '학교에'), p(1.1, 2, '갔어요'), g)).toBe('joined');
  expect(boundary(p(0, 1, '학교에'), p(1.6, 2, '갔어요'), g)).toBe('gap');
  expect(boundary(p(0, 1, '학교에 갔어요?'), p(1.1, 2, '그래서'), g)).toBe('punctuation');
  expect(boundary(p(0, 1, '학교에 갔어요'), p(1.1, 2, '그래서'), g)).toBe('complete');
  expect(boundary(p(0, 1, '돈 있잖아요 그런데'), p(1.1, 2, '네 있죠'), g)).toBe('reply');
  expect(boundary(p(0, 1, '학교에'), p(1.1, 2, '갔어요'), { start: 0, words: 15 })).toBe('tooLong');
  expect(boundary(p(0, 9, '학교에'), p(9.1, 10, '갔어요'), g)).toBe('tooLong');
  // Evenly spaced fallback times (1.00 s each, back to back) are not trusted.
  expect(boundary(p(62.64, 63.64, '쟤가 쟤를'), p(63.64, 64.64, '알겠습니다'), g)).toBe('timing');
});

test('open endings need a stem before them; sentence-final endings alone do not join or split', () => {
  expect(soundsOpen('저랑 같은 학교 다니면서')).toBe(true);
  expect(soundsOpen('사람들이')).toBe(true);
  expect(soundsOpen('이')).toBe(false); // a single syllable is not an ending
  expect(soundsOpen('높죠')).toBe(false);
  expect(soundsOpen('지나가다가.')).toBe(true);
});

test('no pieces, one piece', () => {
  expect(utterances([])).toEqual([]);
  expect(utterances([p(0, 1, ' 네 ')])).toEqual([{ from: 0, to: 0, start: 0, end: 1, text: '네', endsBy: null }]);
});
