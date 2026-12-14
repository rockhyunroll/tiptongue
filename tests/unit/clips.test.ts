import { expect, test } from 'vitest';
import { blankParts, checkClipAnswer, eojeols, shortsId } from '../../src/domain/clips/clips';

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
