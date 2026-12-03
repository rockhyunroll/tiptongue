import { expect, test } from 'vitest';
import { assemble, toJamo } from '../../src/domain/input/hangul';

test('every syllable survives decompose -> assemble, also when followed by another', () => {
  const failures: string[] = [];
  for (let i = 0; i < 11172; i++) {
    const s = String.fromCharCode(0xac00 + i);
    for (const text of [s, `${s}아`, `${s}가`]) if (assemble(toJamo(text)) !== text) failures.push(text);
  }
  expect(failures).toEqual([]);
});

test.each([
  ['ㄱㅏㅂㅅㅇㅣ', '값이'],
  ['ㄱㅏㅂㅅㅣ', '갑시'], // final moves when a vowel follows
  ['ㄷㅏㄹㄱ', '닭'],
  ['ㅇㅗㅏㅆㅇㅓ', '왔어'],
  ['ㄲㅜㅔ', '꿰'],
  ['ㅋㅋ', 'ㅋㅋ'],
])('keys %s -> %s', (keys, text) => {
  expect(assemble([...keys])).toBe(text);
});
