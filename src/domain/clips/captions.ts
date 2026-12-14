// YouTube automatic captions (json3) turned into transcript pieces (D-055, local experiment).
// The events are kept as YouTube sent them; pieces are derived from them and never edited back.
// json3 gives a start time per word and NO end time: every piece's end here is an estimate.

export interface CaptionEvent {
  tStartMs: number;
  /** How long the line stays on screen: display time, not speech time. */
  dDurationMs?: number;
  segs?: { utf8: string; tOffsetMs?: number }[];
}

export interface CaptionWord {
  /** Start, in seconds (event start + word offset). */
  t: number;
  w: string;
  /** Preceded by ">>": YouTube's guess that the speaker changed. A hint, not a fact. */
  turn: boolean;
}

export interface CaptionPiece {
  start: number;
  end: number;
  text: string;
  turn: boolean;
  /** How the end was estimated: the next word's start, or the last word's start + LAST_WORD_MAX_SEC. */
  estimatedEnd: 'next-word' | 'cap';
}

/** Unverified starting value: how long the last word of a piece may last when no next word bounds it. */
export const LAST_WORD_MAX_SEC = 1.5;

/** Every word once, in time order. Overlapping on-screen lines carry different words, but an exact repeat (same time, same text) is dropped. */
export function captionWords(events: readonly CaptionEvent[]): CaptionWord[] {
  const seen = new Set<string>();
  const words: CaptionWord[] = [];
  let turn = false;
  for (const e of events)
    for (const s of e.segs ?? []) {
      const t = (e.tStartMs + (s.tOffsetMs ?? 0)) / 1000;
      for (const w of s.utf8.split(/\s+/).filter(Boolean)) {
        if (w === '>>') {
          turn = true;
          continue;
        }
        const key = `${t}|${w}`;
        if (seen.has(key)) continue;
        seen.add(key);
        words.push({ t, w, turn });
        turn = false;
      }
    }
  return words.sort((a, b) => a.t - b.t);
}

const SENTENCE_END = /[.?!]["'”’)\]]*$/;

/** Pieces split at ">>" and at sentence-final punctuation. End = next word's start, capped (see LAST_WORD_MAX_SEC). */
export function captionPieces(events: readonly CaptionEvent[]): CaptionPiece[] {
  const groups: CaptionWord[][] = [];
  let cur: CaptionWord[] | null = null;
  for (const w of captionWords(events)) {
    if (!cur || w.turn) groups.push((cur = []));
    cur.push(w);
    if (SENTENCE_END.test(w.w)) cur = null;
  }
  return groups.map((g, i) => {
    const cap = g.at(-1)!.t + LAST_WORD_MAX_SEC;
    const next = groups[i + 1]?.[0]?.t;
    const byNext = next !== undefined && next <= cap;
    return {
      start: g[0]!.t,
      end: Math.round((byNext ? next : cap) * 100) / 100,
      text: g.map((w) => w.w).join(' '),
      turn: g[0]!.turn,
      estimatedEnd: byNext ? 'next-word' : 'cap',
    };
  });
}
