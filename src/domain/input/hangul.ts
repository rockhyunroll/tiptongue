// Hangul <-> 2-set keyboard jamo. Double consonants are one key; compound vowels and finals are two.
const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const SPLIT: Record<string, string> = {
  ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ',
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
};
const JOIN = new Map(Object.entries(SPLIT).map(([whole, parts]) => [parts, whole]));

/** [initial, vowel, final] of a precomposed syllable, or null for anything else. */
export function splitSyllable(char: string): [string, string, string] | null {
  const i = char.charCodeAt(0) - 0xac00;
  if (i < 0 || i > 11171) return null;
  return [CHO[Math.floor(i / 588)]!, JUNG[Math.floor(i / 28) % 21]!, JONG[i % 28]!];
}

export function toJamo(text: string): string[] {
  return [...text].flatMap((c) => (splitSyllable(c) ?? [c]).flatMap((j) => [...(SPLIT[j] ?? j)]));
}

export function assemble(keys: string[]): string {
  let out = '';
  let l = '';
  let v = '';
  let t = '';
  const flush = () => {
    out += l && v ? String.fromCharCode(0xac00 + CHO.indexOf(l) * 588 + JUNG.indexOf(v) * 28 + JONG.indexOf(t)) : l + v;
    l = v = t = '';
  };
  for (const key of keys) {
    if (JUNG.includes(key)) {
      if (t) {
        // The (last part of the) final moves to the next syllable.
        const [first, second] = [...(SPLIT[t] ?? t)];
        t = second ? first! : '';
        flush();
        l = second ?? first!;
        v = key;
      } else if (!v) v = key;
      else if (JOIN.has(v + key)) v = JOIN.get(v + key)!;
      else {
        flush();
        v = key;
      }
    } else if (CHO.includes(key)) {
      if (l && v && !t && JONG.includes(key)) t = key;
      else if (t && JOIN.has(t + key)) t = JOIN.get(t + key)!;
      else {
        flush();
        l = key;
      }
    } else {
      flush();
      out += key;
    }
  }
  flush();
  return out;
}
