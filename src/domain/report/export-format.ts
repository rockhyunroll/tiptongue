import { z } from 'zod';

// Export file formats (docs/05, D-023). Files are only saved on the device; nothing is sent anywhere.

export const EXPORT_VERSION = 1;

const row = z.object({
  learningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sessionType: z.enum(['daily', 'extraAuto', 'extraReview', 'favorites', 'fanLesson', 'mzLesson', 'videoLesson']),
  sessionStatus: z.enum(['active', 'completed', 'abandoned']),
  wordId: z.string(),
  level: z.enum(['beginner', 'intermediate', 'advanced', '']),
  firstTryCorrect: z.boolean(),
  showings: z.number().int().min(1),
  requeues: z.number().int().min(0),
  hints: z.string(),
  inputModes: z.string(),
  completedOn: z.string(),
  fsrsRating: z.number().int().min(1).max(4).nullable(),
  fsrsApplied: z.boolean().nullable(),
  nextReview: z.string(),
});

const report = z.object({
  at: z.string(),
  kind: z.string(),
  wordId: z.string(),
  questionId: z.string(),
  note: z.string(),
});

export const exportSchema = z.strictObject({
  format: z.literal('korvoca-study-log'),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
  /** Random ID made on this device; no name or email exists in the app. */
  learnerId: z.string(),
  rows: z.array(row),
  /** Only when the learner chose to include their problem reports. */
  reports: z.array(report).optional(),
});

export type ExportFile = z.infer<typeof exportSchema>;

/** A cell a spreadsheet could read as a formula gets a leading quote (CSV injection). */
const safe = (value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
};

/** CSV with a header row; a byte-order mark so spreadsheet apps read Korean text as UTF-8. */
export function toCsv<T extends object>(rows: T[], columns: (keyof T & string)[]) {
  const lines = [columns.join(','), ...rows.map((r) => columns.map((c) => safe(r[c])).join(','))];
  return `﻿${lines.join('\r\n')}\r\n`;
}
