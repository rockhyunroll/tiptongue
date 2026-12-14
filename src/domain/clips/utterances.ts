// Groups Whisper's short transcript pieces into utterances (D-050). Computed on the fly, never stored:
// the pieces (text and times) stay as they are; an utterance only points at a run of them.
// Conservative: pieces are joined only on a positive sign that the first one is unfinished. No speaker
// information exists, so a join never means "same speaker"; a likely reply starts a new utterance.

export interface Piece {
  start: number;
  end: number;
  text: string;
  /** The caption source marked a possible speaker change before this piece (D-055); never joined to the one before. */
  turn?: boolean;
}

export type Boundary =
  | 'joined' // first piece ends in a connective ending or particle, short gap
  | 'complete' // first piece has no sign of being unfinished
  | 'punctuation' // first piece ends in . ? !
  | 'gap' // silence too long
  | 'reply' // second piece opens like a reply or interjection: possible new speaker
  | 'tooLong' // the utterance would pass the length limits
  | 'timing'; // times look unreliable (see suspectTiming)

export interface Utterance {
  /** First and last piece index, inclusive. */
  from: number;
  to: number;
  start: number;
  end: number;
  /** The pieces' text joined with single spaces; nothing else added or changed. */
  text: string;
  /** Why it ended where it did (the boundary after `to`); null for the last one. */
  endsBy: Exclude<Boundary, 'joined'> | null;
}

/** Unverified starting values (D-050): judged on two real Shorts only. */
export const LIMITS = { maxGapSec: 0.5, maxSec: 8, maxEojeol: 15 };

// Endings and particles that leave a phrase open. A piece ending in one of these probably continues.
// Sentence-final endings (요, 다, 까, 죠, 네 …) are deliberately absent: they decide nothing alone.
const OPEN_ENDINGS = [
  '는데', '은데', '던데', '한데', '니까', '으니까', '지만', '면서', '으면서', '다가', '도록', '려고', '으려고',
  '거나', '든지', '는지', '은지', '고서', '어서', '아서', '해서', '해가지고', '가지고', '면은', '으면', '면',
  '고', '서', '며',
  '에서', '에게', '한테', '까지', '부터', '으로', '로', '은', '는', '을', '를', '이', '가', '에', '의', '와', '과', '랑', '도',
];
// A piece starting with one of these may be someone answering: never joined to what came before.
// 근데/그런데 added after a real case (D-050): "… 하면서 | 근데 실제로 겪었잖아요" joined two turns.
const REPLY_OPENERS = ['네', '예', '응', '어', '아', '야', '아니', '아니요', '그래', '맞아', '맞아요', '그쵸', '헐', '와', '오', '근데', '그런데'];

const eojeols = (s: string) => s.split(/\s+/).filter(Boolean);
const lastWord = (s: string) => (eojeols(s).at(-1) ?? '').replace(/[.,!?~…"'”’)\]]+$/, '');
const firstWord = (s: string) => (eojeols(s)[0] ?? '').replace(/^[("'“‘[]+/, '').replace(/[.,!?~…]+$/, '');

/** The piece ends in a connective ending or particle (a sign it is unfinished). */
export function soundsOpen(text: string): boolean {
  const w = lastWord(text);
  return w.length >= 2 && OPEN_ENDINGS.some((e) => w.endsWith(e) && w.length > e.length);
}

/**
 * Whisper sometimes falls back to evenly spaced times (seen: pieces exactly 1.00 s long, back to back).
 * Such times say little about pauses, so pieces in that stretch are not joined.
 */
export function suspectTiming(a: Piece, b: Piece): boolean {
  const even = (p: Piece) => Math.abs(p.end - p.start - Math.round(p.end - p.start)) < 0.015 && p.end - p.start >= 0.99;
  return even(a) && even(b) && Math.abs(b.start - a.end) < 0.015;
}

export function boundary(a: Piece, b: Piece, group: { start: number; words: number }, limits = LIMITS): Boundary {
  if (/[.?!]["'”’)]*$/.test(a.text.trim())) return 'punctuation';
  if (b.turn || REPLY_OPENERS.includes(firstWord(b.text))) return 'reply';
  if (suspectTiming(a, b)) return 'timing';
  if (b.start - a.end > limits.maxGapSec) return 'gap';
  if (!soundsOpen(a.text)) return 'complete';
  if (b.end - group.start > limits.maxSec || group.words + eojeols(b.text).length > limits.maxEojeol) return 'tooLong';
  return 'joined';
}

export function utterances(pieces: readonly Piece[], limits = LIMITS): Utterance[] {
  const out: Utterance[] = [];
  pieces.forEach((p, i) => {
    const cur = out.at(-1);
    const prev = pieces[i - 1];
    const why = cur && prev ? boundary(prev, p, { start: cur.start, words: eojeols(cur.text).length }, limits) : null;
    if (cur && why === 'joined') {
      cur.to = i;
      cur.end = p.end;
      cur.text = `${cur.text} ${p.text.trim()}`;
      return;
    }
    if (cur) cur.endsBy = why as Utterance['endsBy'];
    out.push({ from: i, to: i, start: p.start, end: p.end, text: p.text.trim(), endsBy: null });
  });
  return out;
}
