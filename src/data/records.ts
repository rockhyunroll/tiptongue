import { localDate } from '../domain/learning/usage';
import { exportSchema, EXPORT_VERSION, toCsv, type ExportFile } from '../domain/report/export-format';
import { wordRows, type WordRow } from '../domain/report/rows';
import type { Content } from './content';
import type { KorvocaDb } from './db';
import type { Study } from './study';
import type { ProblemReport } from './types';

const ROW_COLUMNS: (keyof WordRow)[] = [
  'learningDate', 'sessionType', 'sessionStatus', 'wordId', 'level', 'firstTryCorrect', 'showings', 'requeues',
  'hints', 'inputModes', 'completedOn', 'fsrsRating', 'fsrsApplied', 'nextReview',
];
const REPORT_COLUMNS = ['at', 'kind', 'wordId', 'questionId', 'note'] as const;

/** Reset, export and problem reports (Phase 7, D-023). Nothing here sends data anywhere. */
export function createRecords(db: KorvocaDb, content: Content, study: Study, now: () => Date = () => new Date()) {
  const levelOf = (id: string) => content.vocabulary.find((v) => v.wordId === id)?.level;

  return {
    /** Deletes every Korvoca record on this device, settings included, in one transaction. Content is not stored here. */
    reset: () => db.transaction('rw', db.tables, () => Promise.all(db.tables.map((t) => t.clear()))),

    /** The export, checked against its schema before it is offered as a file. */
    async exportFile(includeReports: boolean): Promise<ExportFile> {
      const [logs, sessions, reviews, settings] = await Promise.all([
        db.reviewLogs.toArray(),
        db.sessions.toArray(),
        db.fsrsReviews.toArray(),
        study.settings(),
      ]);
      const reports = includeReports
        ? (await db.reports.orderBy('at').toArray()).map((r) => ({
            at: new Date(r.at).toISOString(),
            kind: r.kind,
            wordId: r.wordId ?? '',
            questionId: r.questionId ?? '',
            note: r.note,
          }))
        : undefined;
      return exportSchema.parse({
        format: 'korvoca-study-log',
        version: EXPORT_VERSION,
        exportedAt: now().toISOString(),
        learnerId: settings.userId,
        rows: wordRows(logs, sessions, reviews, levelOf),
        ...(reports && { reports }),
      });
    },

    /** File names and contents: JSON, the rows as CSV, and the reports as CSV when included. */
    files(file: ExportFile) {
      const day = localDate(now());
      const rows = file.rows.map((r) => ({ learnerId: file.learnerId, ...r }));
      return [
        { name: `korvoca-log-${day}.json`, type: 'application/json', text: JSON.stringify(file, null, 2) },
        { name: `korvoca-log-${day}.csv`, type: 'text/csv', text: toCsv(rows, ['learnerId', ...ROW_COLUMNS]) },
        ...(file.reports ? [{ name: `korvoca-reports-${day}.csv`, type: 'text/csv', text: toCsv(file.reports, [...REPORT_COLUMNS]) }] : []),
      ];
    },

    async report(r: Omit<ProblemReport, 'reportId' | 'at'>) {
      await db.reports.add({ ...r, note: r.note.trim().slice(0, 500), reportId: crypto.randomUUID(), at: now().getTime() });
    },

    reportCount: () => db.reports.count(),
  };
}

export type Records = ReturnType<typeof createRecords>;
