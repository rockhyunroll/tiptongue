import { normalize } from '../grading/grade';

// Learning from a YouTube Short (D-049). Pure rules only; storage is in src/data/clips.ts.

const SHORTS_URL = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([A-Za-z0-9_-]{11})(?:[/?#].*)?$/;

/** The video id of a YouTube Shorts link, or null. Same rule as server/transcribe_server.py. */
export function shortsId(url: string): string | null {
  return SHORTS_URL.exec(url.trim())?.[1] ?? null;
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
