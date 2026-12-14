import { z } from 'zod';

// Shared, read-only content (docs/03). Personal data lives in types.ts.
const text = z.string().trim().min(1);
const level = z.enum(['beginner', 'intermediate', 'advanced']);
// draft: Phase 8 content written but not yet reviewed by the user; never shipped.
const reviewStatus = z.enum(['sample', 'draft', 'reviewed', 'hold']);

export const vocabularySchema = z.strictObject({
  wordId: text,
  lemma: text,
  senseId: text,
  level,
  pos: text,
  meaningsEn: z.array(text).min(1),
  otherMeanings: z.array(text).optional(),
  inflections: z.array(text).optional(),
  synonyms: z.array(text).optional(),
  antonyms: z.array(text).optional(),
  nuance: text.optional(),
  romanization: text.optional(),
  /** A separate course (D-059). Absent: the basic course, the only one new daily words come from. */
  course: z.enum(['kpop-fan']).optional(),
  audioRef: text.optional(),
  sourceRefs: z.array(text).min(1),
  license: text,
  reviewStatus,
  contentVersion: z.int().positive(),
});

export const questionSchema = z.strictObject({
  questionId: text,
  wordId: text,
  senseId: text,
  type: z.enum(['sentence', 'dialogue']),
  koreanText: text.refine((s) => s.split('{{blank}}').length === 2, 'needs exactly one {{blank}}'),
  englishText: text,
  targetHighlight: text.optional(),
  expectedAnswer: text,
  acceptedAnswers: z.array(text),
  distractors: z.array(text),
  // Curated wrong answers: the only evidence for tense / inflection / synonym verdicts.
  tenseErrors: z.array(text),
  inflectionErrors: z.array(text),
  synonymAnswers: z.array(text),
  spacingSensitive: z.array(text).optional(),
  hintData: z.record(z.string(), z.string()).optional(),
  feedbackByError: z.record(z.string(), z.string()).optional(),
  audioRef: text.optional(),
  sourceRefs: z.array(text).min(1),
  reviewStatus,
  contentVersion: z.int().positive(),
});

export type Vocabulary = z.infer<typeof vocabularySchema>;
export type Question = z.infer<typeof questionSchema>;
