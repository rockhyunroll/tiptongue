import { z } from 'zod';

// Automatic "what did you hear?" questions for a Short (D-053). Pure rules only; storage is in src/data/clips.ts.
// A question blanks part of ONE transcript piece (a whole word or just a particle/ending inside it) and asks
// which form was actually said. Passing these checks does NOT mean the translation, explanation or choices are right.

export const MAX_QUESTIONS = 3;
export const TARGET_TYPES = ['particle', 'ending', 'grammar', 'word'] as const;

export interface ShortQuestion {
  questionId: string;
  /** Index of the source piece in clip.lines, and its time range when the question was made. */
  line: number;
  start: number;
  end: number;
  /** The piece's text when the question was made; if the line changes later the question is stale. */
  sourceText: string;
  /** The blank as character offsets in sourceText, so a particle inside a word can be blanked. */
  charStart: number;
  charEnd: number;
  answer: string;
  choices: string[];
  targetType: (typeof TARGET_TYPES)[number];
  /** The one learning target, e.g. "이 (subject particle)". */
  target: string;
  translationEn: string;
  explanationEn: string;
  generator: { kind: 'ai' | 'test'; model: string | null; createdAt: number };
  review: 'unreviewed' | 'approved' | 'rejected';
  tried: string | null;
  correct: boolean | null;
}

/** What the generator returns for one question (before it is checked and stored). */
const draft = z.object({
  line: z.number().int(),
  charStart: z.number().int(),
  charEnd: z.number().int(),
  answer: z.string().min(1),
  choices: z.array(z.string()).length(4),
  targetType: z.enum(TARGET_TYPES),
  target: z.string().trim().min(1),
  translationEn: z.string().trim().min(1),
  explanationEn: z.string().trim().min(1),
});
const output = z.object({ questions: z.array(z.unknown()), note: z.string().default('') });

// shortcut: a short substring list; misses spelling tricks and slang, and over-excludes innocent words
// (e.g. 새끼 "baby animal", 미친 듯이). Replace with a reviewed list before any public use.
const PROFANITY = ['씨발', '시발', '씨바', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '존나', '졸라', '좆', '지랄', 'ㅈㄹ', '개새', '새끼', '미친', '닥쳐', '꺼져', '염병', '썅', '엿먹'];

/** True if the text contains a word from the profanity list (spaces and symbols ignored). */
export const hasProfanity = (text: string) => {
  const t = text.replace(/[^가-힣ㄱ-ㅎ]/g, '');
  return PROFANITY.some((w) => t.includes(w));
};

type Line = { start: number; end: number; text: string };

/** Lines a generator may use: no profanity. Their original index is kept. */
export const eligibleLines = (lines: readonly Line[]) => lines.flatMap((l, line) => (hasProfanity(l.text) ? [] : [{ line, ...l }]));

/** Problems that keep a question from being shown to a learner; empty means it passed the format checks. */
export function questionProblems(q: Omit<ShortQuestion, 'questionId' | 'generator' | 'review' | 'tried' | 'correct'>, lines: readonly Line[]): string[] {
  const p: string[] = [];
  const l = lines[q.line];
  if (!l) return ['source line does not exist'];
  if (l.text !== q.sourceText) p.push('source line was edited after the question was made');
  if (!(Number.isFinite(q.start) && Number.isFinite(q.end) && q.start < q.end) || Math.abs(q.start - l.start) > 0.01 || Math.abs(q.end - l.end) > 0.01) p.push('times do not match the source line');
  if (!(0 <= q.charStart && q.charStart < q.charEnd && q.charEnd <= q.sourceText.length)) p.push('blank is outside the text or empty');
  else if (q.sourceText.slice(q.charStart, q.charEnd) !== q.answer) p.push('answer is not the text at the blank');
  if (q.answer.trim() !== q.answer || q.answer === '') p.push('answer is empty or has spaces at the edges');
  const choices = q.choices.map((c) => c.trim());
  if (choices.length !== 4 || choices.some((c) => c === '')) p.push('needs 4 non-empty choices');
  if (new Set(choices).size !== choices.length) p.push('choices repeat');
  if (choices.filter((c) => c === q.answer).length !== 1) p.push('answer is not exactly one of the choices');
  if (!TARGET_TYPES.includes(q.targetType)) p.push('unknown learning target type');
  if (!q.target.trim() || !q.translationEn.trim() || !q.explanationEn.trim()) p.push('missing target, translation or explanation');
  if (hasProfanity(q.sourceText)) p.push('source line contains profanity');
  return p;
}

export interface Rejected {
  index: number;
  problems: string[];
}

/**
 * Turns generator output into stored questions: the first MAX_QUESTIONS that pass every check.
 * Nothing in the output is trusted: the source text and times are copied from the transcript, not from the generator.
 */
export function acceptQuestions(
  raw: unknown,
  lines: readonly Line[],
  generator: ShortQuestion['generator'],
  newId: () => string = () => crypto.randomUUID(),
  /** Questions that stay (checked ones): they count toward the limit and new ones may not overlap them. */
  kept: readonly ShortQuestion[] = [],
) {
  const parsed = output.safeParse(raw);
  if (!parsed.success) return { questions: [] as ShortQuestion[], rejected: [{ index: -1, problems: ['output is not { questions: [...] }'] }], note: '' };
  const questions: ShortQuestion[] = [];
  const rejected: Rejected[] = [];
  parsed.data.questions.forEach((item, index) => {
    const d = draft.safeParse(item);
    if (!d.success) return rejected.push({ index, problems: d.error.issues.map((i) => `${i.path.join('.') || 'question'}: ${i.message}`) });
    const l = lines[d.data.line];
    const q = { ...d.data, choices: d.data.choices.map((c) => c.trim()), sourceText: l?.text ?? '', start: l?.start ?? NaN, end: l?.end ?? NaN };
    const problems = questionProblems(q, lines);
    if (kept.length + questions.length >= MAX_QUESTIONS) problems.push(`more than ${MAX_QUESTIONS} questions`);
    if ([...kept, ...questions].some((x) => x.line === q.line && x.charStart < q.charEnd && q.charStart < x.charEnd)) problems.push('overlaps another question');
    if (problems.length) return rejected.push({ index, problems });
    questions.push({ ...q, questionId: newId(), generator, review: 'unreviewed', tried: null, correct: null });
  });
  return { questions, rejected, note: parsed.data.note };
}

/** A question a learner may answer: checked by the owner in review (D-053) and still passing the checks. */
export const usable = (q: ShortQuestion, lines: readonly Line[]) => q.review === 'approved' && questionProblems(q, lines).length === 0;

/**
 * What a new generation does to the questions already there (D-053): checked questions always stay;
 * the rest (unchecked or rejected, with their answers) are replaced only if at least one new question passed.
 * A failed or empty generation changes nothing.
 */
export const replaceable = (questions: readonly ShortQuestion[]) => questions.filter((q) => q.review !== 'approved');
export function mergeQuestions(existing: readonly ShortQuestion[], fresh: readonly ShortQuestion[]) {
  if (fresh.length === 0) return { questions: [...existing], replaced: 0 };
  const kept = existing.filter((q) => q.review === 'approved');
  return { questions: [...kept, ...fresh], replaced: existing.length - kept.length };
}

/**
 * A line's text with unanswered question answers replaced by ＿, so the transcript view does not give them away.
 * Spaces are kept, so the line keeps its word count (manual blanks are stored by word index).
 */
export function hideAnswers(lines: readonly Line[], line: number, questions: readonly ShortQuestion[]) {
  let text = lines[line]?.text ?? '';
  for (const q of [...questions].filter((q) => q.line === line && !q.correct && usable(q, lines)).sort((a, b) => b.charStart - a.charStart))
    text = text.slice(0, q.charStart) + q.answer.replace(/\S+/g, '＿') + text.slice(q.charEnd);
  return text;
}
