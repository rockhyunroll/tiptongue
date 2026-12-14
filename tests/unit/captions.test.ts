import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { createClips } from '../../src/data/clips';
import { createDb } from '../../src/data/db';
import { captionPieces, captionWords, type CaptionEvent } from '../../src/domain/clips/captions';
import { utterances } from '../../src/domain/clips/utterances';

// Shaped like YouTube json3 (D-055): lines overlap on screen, words carry a start and no end.
const EVENTS: CaptionEvent[] = [
  { tStartMs: 40, dDurationMs: 3000, segs: [{ utf8: '앨범' }, { utf8: ' 저', tOffsetMs: 360 }, { utf8: ' 연락이', tOffsetMs: 2120 }] },
  { tStartMs: 2520, dDurationMs: 1920, segs: [{ utf8: '\n' }] },
  { tStartMs: 2520, dDurationMs: 1920, segs: [{ utf8: '왔었어요.' }] },
  { tStartMs: 3040, dDurationMs: 2040, segs: [{ utf8: '>> 그' }, { utf8: ' 말은', tOffsetMs: 120 }, { utf8: ' 연락이', tOffsetMs: 1120 }] },
  { tStartMs: 3040, dDurationMs: 2040, segs: [{ utf8: '>> 그' }] }, // an exact repeat of a shown word
  { tStartMs: 5080, dDurationMs: 3480, segs: [{ utf8: '>> 그렇다고' }, { utf8: ' 있죠.', tOffsetMs: 640 }] },
  { tStartMs: 17720, dDurationMs: 3800, segs: [{ utf8: '태연아,' }, { utf8: ' 해.', tOffsetMs: 1280 }] },
];

test('words: each once, in time order, with the >> mark on the word after it', () => {
  const w = captionWords(EVENTS);
  expect(w.map((x) => x.w)).toEqual(['앨범', '저', '연락이', '왔었어요.', '그', '말은', '연락이', '그렇다고', '있죠.', '태연아,', '해.']);
  expect(w.filter((x) => x.turn).map((x) => x.w)).toEqual(['그', '그렇다고']);
  expect(w[1]!.t).toBeCloseTo(0.4);
});

test('pieces split at >> and sentence ends; the end is the next word start, or capped after the last word', () => {
  expect(captionPieces(EVENTS)).toEqual([
    { start: 0.04, end: 3.04, text: '앨범 저 연락이 왔었어요.', turn: false, estimatedEnd: 'next-word' },
    { start: 3.04, end: 5.08, text: '그 말은 연락이', turn: true, estimatedEnd: 'next-word' },
    { start: 5.08, end: 7.22, text: '그렇다고 있죠.', turn: true, estimatedEnd: 'cap' }, // next word 12 s later: not 17.72
    { start: 17.72, end: 20.5, text: '태연아, 해.', turn: false, estimatedEnd: 'cap' }, // last: 19.0 + 1.5, not the 21.52 display end
  ]);
});

test('a piece after >> is never joined to the one before, even when that one sounds unfinished', () => {
  const p = captionPieces(EVENTS);
  expect(p[1]!.text.endsWith('연락이')).toBe(true);
  expect(utterances([p[1]!, { ...p[2]!, text: '그렇다고 했죠.', turn: false }]).length).toBe(1); // control: joins without the mark
  expect(utterances(p).map((u) => u.text)).toEqual(p.map((x) => x.text));
});

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

test('a captions Short is a separate record keeping the raw events; a captions failure leaves the Whisper Short alone', async () => {
  const db = createDb('clips-captions');
  const sent: unknown[] = [];
  let poll: Record<string, unknown> = {};
  const fetcher = ((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') sent.push(JSON.parse(String(init.body)));
    return init?.method === 'POST' ? reply(202, { jobId: `j${sent.length}` }) : reply(200, poll[url.split('/').pop()!]);
  }) as typeof fetch;
  const clips = createClips(db, 'http://srv', fetcher);
  const url = 'https://www.youtube.com/shorts/KrTt0B_3xrk';

  poll = { j1: { status: 'done', result: { title: 'T', engine: 'whisper', segments: [{ start: 0, end: 3.08, text: '앨범 저 발매되고' }] } } };
  const w = await clips.create(url);
  await clips.refresh(w.clipId);
  await clips.addBlank(w.clipId, 0, 0, 1);
  const before = await clips.get(w.clipId);

  const c = await clips.create(url, 'youtube-auto');
  const f = await clips.create(url, 'youtube-auto');
  expect(sent).toEqual([{ url, source: 'whisper' }, { url, source: 'youtube-auto' }, { url, source: 'youtube-auto' }]);
  poll.j2 = { status: 'done', result: { title: 'T', engine: 'YouTube automatic captions (ko)', captions: { lang: 'ko', kind: 'asr', events: EVENTS } } };
  poll.j3 = { status: 'failed', error: { kind: 'captions_failed', message: 'x' } };
  const ready = (await clips.refresh(c.clipId))!;
  expect(ready).toMatchObject({ status: 'ready', source: 'youtube-auto', captions: { events: EVENTS } });
  expect(ready.lines[1]).toEqual({ start: 3.04, end: 5.08, text: '그 말은 연락이', auto: '그 말은 연락이', estimatedEnd: 'next-word', turn: true });
  expect(await clips.refresh(f.clipId)).toMatchObject({ status: 'failed', error: { kind: 'captions_failed' } });

  expect(await clips.get(w.clipId)).toEqual(before);
  expect(before!.source).toBe('whisper');
  expect(await db.clips.count()).toBe(3);
  await db.delete();
});
