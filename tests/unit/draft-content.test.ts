import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import advancedQ from '../../content/draft/advanced/questions.json';
import advancedV from '../../content/draft/advanced/vocabulary.json';
import beginnerQ from '../../content/draft/beginner/questions.json';
import beginnerV from '../../content/draft/beginner/vocabulary.json';
import intermediateQ from '../../content/draft/intermediate/questions.json';
import intermediateV from '../../content/draft/intermediate/vocabulary.json';
import sampleQ from '../../content/sample/questions.json';
import trial from '../../content/sample/trial.json';
import { questionSchema, vocabularySchema } from '../../src/data/content-schema';
import { createDb } from '../../src/data/db';
import { createStudy } from '../../src/data/study';

// The other tests run on the 30-question sample; this one runs the app's data layer on the real draft content.
const draft = {
  vocabulary: [...beginnerV, ...intermediateV, ...advancedV].map((v) => vocabularySchema.parse(v)),
  questions: [...beginnerQ, ...intermediateQ, ...advancedQ].map((q) => questionSchema.parse(q)),
  trial: questionSchema.parse(trial),
};

test('sample and draft question IDs never overlap (old sessions point at IDs)', () => {
  const ids = new Set(draft.questions.map((q) => q.questionId));
  expect(sampleQ.filter((q) => ids.has(q.questionId)).map((q) => q.questionId)).toEqual([]);
});

test.each(['beginner', 'intermediate', 'advanced'] as const)('a full %s session on draft content completes', async (level) => {
  const db = createDb(`draft-${level}`);
  const study = createStudy(db, draft, () => new Date(2026, 11, 9, 12));
  await study.saveSettings({ level });
  const started = await study.start('daily');
  if (!('session' in started)) throw new Error(started.reason);
  let session = started.session;
  while (session.status === 'active') {
    const open = await study.present(session);
    if (open === 'limit') throw new Error('limit');
    const q = draft.questions.find((x) => x.questionId === open.current!.questionId)!;
    session = await study.next(await study.answer(open, q.expectedAnswer));
  }
  expect(session.status).toBe('completed');
  expect(session.wordIds).toHaveLength(5);
  await db.delete();
});
