import { normalize } from '../grading/grade';

// Learning from a YouTube Short (D-049). Pure rules only; storage is in src/data/clips.ts.

const SHORTS_URL = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([A-Za-z0-9_-]{11})(?:[/?#].*)?$/;

/** The video id of a YouTube Shorts link, or null. Same rule as server/transcribe_server.py. */
export function shortsId(url: string): string | null {
  return SHORTS_URL.exec(url.trim())?.[1] ?? null;
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * The video id of a YouTube link in any common form (shorts/, watch?v=, youtu.be/, embed/, live/), or null.
 * Parsed with URL and exact host names, so a link that only contains an id somewhere does not match.
 */
export function youtubeId(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (!['https:', 'http:'].includes(u.protocol) || u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  const [, first = '', second = '', ...more] = u.pathname.split('/');
  let id: string | null = null;
  if (host === 'youtu.be') id = more.length || second ? null : first;
  else if (YOUTUBE_HOSTS.has(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else if (['shorts', 'embed', 'live'].includes(first) && (more.length === 0 || (more.length === 1 && more[0] === ''))) id = second;
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

/** Eojeol (space-separated words) of a transcript line, the units a learner can pick. */
export const eojeols = (text: string) => text.split(/\s+/).filter(Boolean);

/** A line split around the picked words [from, to] (inclusive): what the question shows and the answer. */
export function blankParts(text: string, from: number, to: number) {
  const w = eojeols(text);
  if (from < 0 || to < from || to >= w.length) throw new Error('blank out of range');
  return { before: w.slice(0, from).join(' '), answer: w.slice(from, to + 1).join(' '), after: w.slice(to + 1).join(' ') };
}

/**
 * Only the picked words count. Spacing and . , ! ? ~ are ignored, like the word study (grade.ts normalize).
 * Other conjugations, synonyms and spelling variants are NOT accepted: the transcript is the only key.
 */
export const checkClipAnswer = (input: string, answer: string) => normalize(input) !== '' && normalize(input) === normalize(answer);

export type Token = { word: string } | { blank: string };

/**
 * The words of a run of transcript lines with blanked words hidden: each hidden blank becomes one
 * { blank } token, so no unanswered answer is ever on screen. `hide` decides which blanks to hide.
 */
export function maskedTokens(
  lines: readonly string[],
  firstLine: number,
  blanks: readonly { blankId: string; line: number; from: number; to: number }[],
  hide: (blankId: string) => boolean,
): Token[] {
  const out: Token[] = [];
  lines.forEach((text, k) =>
    eojeols(text).forEach((word, i) => {
      const b = blanks.find((x) => x.line === firstLine + k && i >= x.from && i <= x.to && hide(x.blankId));
      if (!b) return out.push({ word });
      const last = out.at(-1);
      if (!(last && 'blank' in last && last.blank === b.blankId)) out.push({ blank: b.blankId });
    }),
  );
  return out;
}
