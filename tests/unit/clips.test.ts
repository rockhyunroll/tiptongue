import { expect, test } from 'vitest';
import { blankParts, checkClipAnswer, eojeols, maskedTokens, shortsId } from '../../src/domain/clips/clips';

test('only YouTube Shorts links give a video id', () => {
  expect(shortsId('https://www.youtube.com/shorts/mg_qLZcGPFk')).toBe('mg_qLZcGPFk');
  expect(shortsId(' https://youtube.com/shorts/mg_qLZcGPFk?si=x ')).toBe('mg_qLZcGPFk');
  expect(shortsId('https://www.youtube.com/watch?v=mg_qLZcGPFk')).toBeNull();
  expect(shortsId('https://evil.example/youtube.com/shorts/mg_qLZcGPFk')).toBeNull();
  expect(shortsId('')).toBeNull();
});

test('a blank is a run of eojeol in a line', () => {
  const line = '저는 승소율이 매우 높죠';
  expect(eojeols(' 저는  승소율이 매우 높죠 ')).toEqual(['저는', '승소율이', '매우', '높죠']);
  expect(blankParts(line, 3, 3)).toEqual({ before: '저는 승소율이 매우', answer: '높죠', after: '' });
  expect(blankParts(line, 1, 2)).toEqual({ before: '저는', answer: '승소율이 매우', after: '높죠' });
  expect(() => blankParts(line, 2, 4)).toThrow();
  expect(() => blankParts(line, 2, 1)).toThrow();
});

test('only the transcript words count; spacing and end punctuation are ignored', () => {
  expect(checkClipAnswer('높죠', '높죠?')).toBe(true);
  expect(checkClipAnswer('승소율이매우', '승소율이 매우')).toBe(true);
  expect(checkClipAnswer('높아요', '높죠')).toBe(false); // another conjugation is not accepted
  expect(checkClipAnswer('', '높죠')).toBe(false);
  expect(checkClipAnswer(' ? ', '?')).toBe(false);
});

test('hidden blanks never show their words; answered ones can be shown', () => {
  const lines = ['그래야 마음이', '편하게 들어가거든요'];
  const blanks = [
    { blankId: 'a', line: 3, from: 1, to: 1 },
    { blankId: 'b', line: 4, from: 0, to: 1 },
  ];
  const all = maskedTokens(lines, 3, blanks, () => true);
  expect(all).toEqual([{ word: '그래야' }, { blank: 'a' }, { blank: 'b' }]);
  expect(JSON.stringify(all)).not.toMatch(/마음이|편하게|들어가거든요/);
  expect(maskedTokens(lines, 3, blanks, (id) => id === 'b')).toEqual([{ word: '그래야' }, { word: '마음이' }, { blank: 'b' }]);
  // Blanks of other lines are ignored.
  expect(maskedTokens(lines, 0, blanks, () => true)).toEqual(['그래야', '마음이', '편하게', '들어가거든요'].map((word) => ({ word })));
});
