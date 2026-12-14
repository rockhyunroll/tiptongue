import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { createClips } from '../../src/data/clips';
import { createDb } from '../../src/data/db';
import { acceptQuestions, eligibleLines, hasProfanity, questionProblems } from '../../src/domain/clips/questions';

const lines = [
  { start: 0.5, end: 2.1, text: '저는 승소율이 매우 높죠' },
  { start: 2.1, end: 3.4, text: '나 사준 적 있어요?' },
  { start: 3.4, end: 4.2, text: '아 씨발 진짜' },
];
const gen = { kind: 'ai' as const, model: 'm', createdAt: 1 };
let n = 0;
const id = () => `q${++n}`;

// "이" inside 승소율이: chars 6..7 of line 0.
const particle = { line: 0, charStart: 6, charEnd: 7, answer: '이', choices: ['을', '이', '에', '로'], targetType: 'particle', target: '이 (subject)', translationEn: 'My win rate is very high.', explanationEn: '이 marks the subject.' };

test('a question blanking a particle inside a word passes; source text and times come from the transcript', () => {
  const r = acceptQuestions({ questions: [{ ...particle }], note: '' }, lines, gen, id);
  expect(r.rejected).toEqual([]);
  expect(r.questions[0]).toMatchObject({ sourceText: lines[0]!.text, start: 0.5, end: 2.1, answer: '이', review: 'unreviewed', generator: gen });
});

test('format checks reject a wrong position, bad choices, a missing line and profanity', () => {
  const bad = [
    { ...particle, charStart: 5, charEnd: 6 }, // text there is 율, not 이
    { ...particle, charEnd: 99 },
    { ...particle, choices: ['이', '이', '에', '로'] },
    { ...particle, choices: ['을', '가', '에', '로'] },
    { ...particle, line: 9 },
    { ...particle, line: 2, charStart: 2, charEnd: 4, answer: '씨발' },
    { ...particle, translationEn: ' ' },
    { ...particle, targetType: 'idiom' },
  ];
  const r = acceptQuestions({ questions: bad, note: '' }, lines, gen, id);
  expect(r.questions).toEqual([]);
  expect(r.rejected.map((x) => x.problems.join('; '))).toEqual([
    expect.stringContaining('answer is not the text at the blank'),
    expect.stringContaining('outside the text'),
    expect.stringContaining('choices repeat'),
    expect.stringContaining('answer is not exactly one'),
    expect.stringContaining('does not exist'),
    expect.stringContaining('profanity'),
    expect.stringContaining('translationEn'),
    expect.stringContaining('targetType'),
  ]);
  expect(acceptQuestions('nonsense', lines, gen, id).rejected[0]!.problems[0]).toContain('not { questions');
});

test('at most 3 questions, no overlaps, and a short list keeps the reason', () => {
  const grammar = { ...particle, line: 1, charStart: 5, charEnd: 6, answer: '적', choices: ['적', '줄', '수', '데'], targetType: 'grammar', target: '-ㄴ 적 있다' };
  const r = acceptQuestions({ questions: [particle, particle, grammar, { ...grammar, charStart: 0, charEnd: 1, answer: '나', choices: ['나', '너', '저', '우리'] }, grammar], note: 'Only short lines.' }, lines, gen, id);
  expect(r.questions.map((q) => q.answer)).toEqual(['이', '적', '나']);
  expect(r.rejected.map((x) => x.index)).toEqual([1, 4]);
  expect(r.note).toBe('Only short lines.');
});

test('a question becomes stale when its source line is edited', () => {
  const q = acceptQuestions({ questions: [particle], note: '' }, lines, gen, id).questions[0]!;
  expect(questionProblems(q, lines)).toEqual([]);
  const edited = lines.map((l, i) => (i === 0 ? { ...l, text: '저는 승소율도 높죠' } : l));
  expect(questionProblems(q, edited)).toContain('source line was edited after the question was made');
});

test('profanity lines are not sent to the generator; the list ignores spaces and symbols', () => {
  expect(hasProfanity('아 씨 발')).toBe(true);
  expect(hasProfanity('저는 승소율이 매우 높죠')).toBe(false);
  expect(eligibleLines(lines).map((l) => l.line)).toEqual([0, 1]);
});

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

async function readyClip(fetcher: typeof fetch, name: string) {
  const db = createDb(name);
  const clips = createClips(db, 'http://srv', fetcher);
  await db.clips.put({ clipId: 'c', videoId: 'v', createdAt: 1, status: 'ready', jobId: null, stage: null, error: null, title: 't', engine: 'e', elapsedSec: 1, lines: lines.map((l) => ({ ...l, auto: l.text })), blanks: [] });
  return { db, clips };
}

test('generation: not configured, failure and success are told apart; only eligible lines are sent', async () => {
  let res: () => Promise<Response> = () => reply(503, { error: { kind: 'generator_not_configured', message: 'no key' } });
  let sent: unknown;
  const { db, clips } = await readyClip(((_u: string, init?: RequestInit) => ((sent = JSON.parse(String(init?.body))), res())) as typeof fetch, 'gen');
  expect((await clips.generateQuestions('c'))!.generation).toMatchObject({ ok: false, kind: 'generator_not_configured' });
  expect((sent as { lines: { line: number }[] }).lines.map((l) => l.line)).toEqual([0, 1]);

  res = () => reply(502, { error: { kind: 'generation_failed', message: 'x' } });
  expect((await clips.generateQuestions('c'))!.generation).toMatchObject({ ok: false, kind: 'generation_failed' });
  res = () => Promise.reject(new TypeError('offline'));
  expect((await clips.generateQuestions('c'))!.generation).toMatchObject({ ok: false, kind: 'server_unreachable' });

  res = () => reply(200, { model: 'claude-x', output: { questions: [particle], note: '' } });
  const c = (await clips.generateQuestions('c'))!;
  expect(c.questions![0]!.generator).toMatchObject({ kind: 'ai', model: 'claude-x' });
  const qid = c.questions![0]!.questionId;
  expect((await clips.answerQuestion('c', qid, '을'))!.questions![0]).toMatchObject({ tried: '을', correct: false });
  expect((await clips.reviewQuestion('c', qid, 'approved'))!.questions![0]!.review).toBe('approved');
  await db.delete();
});

test('test input goes through the same checks and is labelled as test, not AI', async () => {
  const { db, clips } = await readyClip((() => Promise.reject(new Error('no network'))) as typeof fetch, 'testinput');
  const c = (await clips.loadTestQuestions('c', JSON.stringify({ questions: [particle, { ...particle, answer: 'x' }], note: '' })))!;
  expect(c.questions!.map((q) => q.generator.kind)).toEqual(['test']);
  expect(c.generation).toMatchObject({ ok: true, rejected: [{ index: 1 }] });
  expect((await clips.loadTestQuestions('c', '{oops'))!.generation).toMatchObject({ ok: true, rejected: [{ index: -1 }] });
  await db.delete();
});

test('unanswered answers are hidden in the transcript text without changing its word count', async () => {
  const { hideAnswers } = await import('../../src/domain/clips/questions');
  const [raw] = acceptQuestions({ questions: [particle], note: '' }, lines, gen, id).questions;
  expect(hideAnswers(lines, 0, [raw!])).toBe(lines[0]!.text); // unchecked questions are not answerable, nothing to hide
  const q = { ...raw!, review: 'approved' as const };
  expect(hideAnswers(lines, 0, [q!])).toBe('저는 승소율＿ 매우 높죠');
  expect(hideAnswers(lines, 0, [{ ...q!, correct: true }])).toBe(lines[0]!.text);
  expect(hideAnswers(lines, 0, [{ ...q!, review: 'rejected' }])).toBe(lines[0]!.text);
  expect(hideAnswers(lines, 1, [q!])).toBe(lines[1]!.text);
});

// --- D-053 protection: existing questions, answers and reviews are never lost to a failed, empty or late generation.

const grammar = { ...particle, line: 1, charStart: 5, charEnd: 6, answer: '적', choices: ['적', '줄', '수', '데'], targetType: 'grammar', target: '-ㄴ 적 있다' };

/** A fetcher whose answer arrives only when release() is called, to act while the request is in flight. */
function deferred() {
  let release!: (r: Response) => void;
  const fetcher = (() => new Promise<Response>((ok) => (release = ok))) as typeof fetch;
  return { fetcher, release: (status: number, body: unknown) => release(new Response(JSON.stringify(body), { status })) };
}

test('a failed, empty or all-invalid generation keeps existing questions, answers and reviews', async () => {
  let res: () => Promise<Response> = () => reply(200, { model: 'm', usage: { inputTokens: 10, outputTokens: 20 }, output: { questions: [particle, grammar], note: '' } });
  const { db, clips } = await readyClip((() => res()) as typeof fetch, 'keep-on-fail');
  const first = (await clips.generateQuestions('c'))!;
  const [a, b] = first.questions!;
  await clips.reviewQuestion('c', a!.questionId, 'approved');
  await clips.answerQuestion('c', a!.questionId, '이');
  const before = (await clips.get('c'))!.questions;

  for (const next of [
    () => reply(503, { error: { kind: 'generator_not_configured', message: 'no model' } }),
    () => reply(502, { error: { kind: 'generation_failed', message: 'x' }, model: 'm', usage: { inputTokens: 5, outputTokens: 1 } }),
    () => reply(200, { model: 'm', output: { questions: [], note: 'nothing usable' } }),
    () => reply(200, { model: 'm', output: { questions: [{ ...particle, answer: 'x' }], note: '' } }),
    () => reply(200, { model: 'm', output: 'garbage' }),
    () => Promise.reject(new TypeError('offline')),
  ]) {
    res = next;
    expect((await clips.generateQuestions('c'))!.questions).toEqual(before);
  }
  const failed = (await clips.get('c'))!;
  expect(failed.generation).toMatchObject({ ok: false, kind: 'server_unreachable' });
  expect(b!.review).toBe('unreviewed');
  await db.delete();
});

test('a successful generation keeps checked questions (with answers) and replaces only unchecked ones; the usage is kept', async () => {
  let output: object = { questions: [particle, grammar], note: '' };
  const { db, clips } = await readyClip((() => reply(200, { model: 'm-served', usage: { inputTokens: 1200, outputTokens: 900 }, output })) as typeof fetch, 'replace');
  const [a, b] = (await clips.generateQuestions('c'))!.questions!;
  await clips.reviewQuestion('c', a!.questionId, 'approved');
  await clips.answerQuestion('c', a!.questionId, '이');
  await clips.answerQuestion('c', b!.questionId, '줄');

  // The new set repeats the checked particle (overlap → dropped) and brings one new question.
  output = { questions: [particle, { ...grammar, charStart: 0, charEnd: 1, answer: '나', choices: ['나', '너', '저', '우리'] }], note: '' };
  const c = (await clips.generateQuestions('c'))!;
  expect(c.questions!.map((q) => [q.answer, q.review, q.tried])).toEqual([
    ['이', 'approved', '이'],
    ['나', 'unreviewed', null],
  ]);
  expect(c.generation).toMatchObject({ ok: true, added: 1, replaced: 1, rejected: [{ index: 0 }], usage: { model: 'm-served', inputTokens: 1200, outputTokens: 900 } });
  await db.delete();
});

test('a late answer never overwrites what changed meanwhile, and is not used if the transcript changed', async () => {
  const d = deferred();
  const { db, clips } = await readyClip(d.fetcher, 'late');
  // Earlier state: one checked question and one manual blank.
  await clips.loadTestQuestions('c', JSON.stringify({ questions: [particle], note: '' }));
  const q = (await clips.get('c'))!.questions![0]!;
  await clips.reviewQuestion('c', q.questionId, 'approved');

  // Request in flight → the learner answers, adds a blank, then the server answers.
  const pending = clips.generateQuestions('c');
  await clips.answerQuestion('c', q.questionId, '이');
  await clips.addBlank('c', 1, 1, 1);
  d.release(200, { model: 'm', output: { questions: [grammar], note: '' } });
  const after = (await pending)!;
  expect(after.questions!.map((x) => [x.answer, x.tried])).toEqual([
    ['이', '이'],
    ['적', null],
  ]);
  expect(after.blanks).toHaveLength(1);

  // Request in flight → a line is fixed → the answer is not used; the fix, answers and blanks stay.
  const d2 = deferred();
  const late = createClips(db, 'http://srv', d2.fetcher);
  const pending2 = late.generateQuestions('c');
  await late.editLine('c', 2, '아 진짜');
  d2.release(200, { model: 'm', output: { questions: [{ ...grammar, charStart: 0, charEnd: 1, answer: '나', choices: ['나', '너', '저', '우리'] }], note: '' } });
  const final = (await pending2)!;
  expect(final.generation).toMatchObject({ ok: false, kind: 'transcript_changed' });
  expect(final.lines[2]!.text).toBe('아 진짜');
  expect(final.questions).toEqual(after.questions);
  expect(final.blanks).toEqual(after.blanks);

  // A failure arriving late also keeps everything done meanwhile.
  const d3 = deferred();
  const third = createClips(db, 'http://srv', d3.fetcher);
  const pending3 = third.generateQuestions('c');
  await third.reviewQuestion('c', after.questions![1]!.questionId, 'rejected');
  d3.release(502, { error: { kind: 'generation_failed', message: 'x' } });
  expect((await pending3)!.questions![1]!.review).toBe('rejected');
  await db.delete();
});

test('a Short saved before D-053 (no questions fields) keeps its lines and blanks through a generation', async () => {
  const { db, clips } = await readyClip((() => reply(200, { model: 'm', output: { questions: [grammar], note: '' } })) as typeof fetch, 'old-format');
  await clips.addBlank('c', 0, 3, 3);
  const old = (await clips.get('c'))!;
  expect(old.questions).toBeUndefined();
  const c = (await clips.generateQuestions('c'))!;
  expect(c.lines).toEqual(old.lines);
  expect(c.blanks).toEqual(old.blanks);
  expect(c.questions).toHaveLength(1);
  await db.delete();
});
