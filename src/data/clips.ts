import { captionPieces, type CaptionEvent } from '../domain/clips/captions';
import { blankParts, checkClipAnswer, shortsId } from '../domain/clips/clips';
import { acceptQuestions, eligibleLines, mergeQuestions, type Rejected, type ShortQuestion } from '../domain/clips/questions';
import type { KorvocaDb } from './db';

// Study material made from a YouTube Short (D-049). Stored in its own table; it never touches word study,
// FSRS, streaks or rewards.

export type ClipErrorKind =
  | 'invalid_url' // not a Shorts link
  | 'server_unreachable' // the transcript server did not answer
  | 'video_unavailable' // private, removed, too long, or blocked for download
  | 'no_speech' // no speech found in the audio
  | 'transcription_failed' // anything else on the server
  | 'job_lost' // the server restarted and forgot the job
  | 'no_captions' // YouTube answered and lists no Korean original automatic captions (D-055)
  | 'captions_failed'; // captions could not be read; whether they exist is unknown

/** Where the transcript came from. Missing on clips saved before D-055: speech recognition. */
export type ClipSource = 'whisper' | 'youtube-auto';

export interface ClipLine {
  start: number;
  end: number;
  /** What the learner sees; may be corrected by the learner. */
  text: string;
  /** What speech recognition produced, kept so a correction is never mistaken for the machine output. */
  auto: string;
  /** YouTube captions only: the end time is estimated (they give no end), and how. */
  estimatedEnd?: 'next-word' | 'cap';
  /** YouTube captions only: ">>" before this line, YouTube's guess at a speaker change. */
  turn?: boolean;
}

export interface ClipBlank {
  blankId: string;
  line: number;
  from: number;
  to: number;
  answer: string;
  /** Last answer the learner checked and whether it matched. */
  tried: string | null;
  correct: boolean | null;
}

export interface Clip {
  clipId: string;
  videoId: string;
  createdAt: number;
  status: 'processing' | 'ready' | 'failed';
  jobId: string | null;
  stage: 'queued' | 'downloading' | 'transcribing' | 'captions' | null;
  source?: ClipSource;
  /** YouTube captions only: the caption events exactly as the server received them (the lines are derived from these). */
  captions?: { lang: string; kind: 'asr'; events: CaptionEvent[] };
  error: { kind: ClipErrorKind; message: string } | null;
  title: string | null;
  engine: string | null;
  elapsedSec: number | null;
  lines: ClipLine[];
  blanks: ClipBlank[];
  /** Automatic questions (D-053). Missing on clips saved before D-053; treated as none. */
  questions?: ShortQuestion[];
  /** Result of the last generation request, so a failure or a short list can be explained. */
  generation?: GenerationResult;
}

/** Usage the server reported for one AI call, so cost can be checked. */
export interface GenerationUsage {
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

export type GenerationResult = (
  | { ok: true; added: number; replaced: number; note: string; rejected: Rejected[] }
  | { ok: false; kind: GenerationErrorKind; message: string }
) & { at: number; source: 'ai' | 'test'; usage?: GenerationUsage };

export type GenerationErrorKind =
  | 'server_unreachable' // the server did not answer
  | 'generator_not_configured' // the server has no model, key or SDK set up: nothing was called
  | 'generation_failed' // the AI service failed or refused
  | 'transcript_changed'; // the transcript was edited while waiting: the answer was not used

interface Job {
  status: 'queued' | 'processing' | 'done' | 'failed';
  stage?: Clip['stage'];
  elapsedSec?: number;
  error?: { kind: ClipErrorKind; message: string };
  result?: { title: string; engine: string; segments?: { start: number; end: number; text: string }[]; captions?: Clip['captions'] };
}

/** The transcript server's address: a build setting, not a secret (server/README.md). */
export const SERVER = (import.meta.env.VITE_TRANSCRIPT_SERVER as string | undefined) ?? 'http://localhost:8787';

export function createClips(db: KorvocaDb, server = SERVER, fetcher: typeof fetch = (...a) => fetch(...a)) {
  const save = (clip: Clip) => db.clips.put(clip).then(() => clip);
  /** Read-modify-write of one clip in a single transaction, so changes made meanwhile are never overwritten. */
  const patch = (clipId: string, change: (clip: Clip) => Clip) =>
    db.transaction('rw', db.clips, async () => {
      const clip = await db.clips.get(clipId);
      return clip && save(change(clip));
    });
  /** Stores checked generator output on the clip as it is NOW; existing questions follow mergeQuestions. */
  const store = (clipId: string, raw: unknown, source: 'ai' | 'test', sentLines: string, usage?: GenerationUsage) =>
    patch(clipId, (clip) => {
      const at = Date.now();
      if (linesKey(clip) !== sentLines)
        return { ...clip, generation: { ok: false, at, source, usage, kind: 'transcript_changed', message: 'The transcript changed while the questions were being made.' } };
      const kept = (clip.questions ?? []).filter((q) => q.review === 'approved');
      const r = acceptQuestions(raw, clip.lines, { kind: source, model: usage?.model ?? null, createdAt: at }, undefined, kept);
      const m = mergeQuestions(clip.questions ?? [], r.questions);
      return { ...clip, questions: m.questions, generation: { ok: true, at, source, usage, added: r.questions.length, replaced: m.replaced, note: r.note, rejected: r.rejected } };
    });

  return {
    list: () => db.clips.orderBy('createdAt').reverse().toArray(),
    get: (clipId: string) => db.clips.get(clipId),
    remove: (clipId: string) => db.clips.delete(clipId),

    /** Sends a link to the server. A failure is still saved, so the learner sees what went wrong. */
    async create(url: string, source: ClipSource = 'whisper'): Promise<Clip> {
      const videoId = shortsId(url);
      if (!videoId) throw new Error('invalid_url');
      const clip: Clip = {
        clipId: crypto.randomUUID(),
        videoId,
        createdAt: Date.now(),
        status: 'processing',
        jobId: null,
        stage: 'queued',
        error: null,
        title: null,
        engine: null,
        elapsedSec: null,
        lines: [],
        blanks: [],
        source,
      };
      try {
        const res = await fetcher(`${server}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, source }) });
        const body = await res.json();
        if (!res.ok) return save({ ...clip, status: 'failed', stage: null, error: body.error ?? { kind: 'transcription_failed', message: `HTTP ${res.status}` } });
        return save({ ...clip, jobId: body.jobId });
      } catch {
        return save({ ...clip, status: 'failed', stage: null, error: { kind: 'server_unreachable', message: 'Could not reach the transcript server.' } });
      }
    },

    /** Asks the server about a clip still processing. Returns the clip (updated or not); throws if the server is unreachable. */
    async refresh(clipId: string): Promise<Clip | undefined> {
      const clip = await db.clips.get(clipId);
      if (!clip || clip.status !== 'processing' || !clip.jobId) return clip;
      const res = await fetcher(`${server}/jobs/${clip.jobId}`);
      if (res.status === 404) return save({ ...clip, status: 'failed', stage: null, error: { kind: 'job_lost', message: 'The transcript server restarted and lost this job.' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const job = (await res.json()) as Job;
      if (job.status === 'done' && job.result) {
        const r = job.result;
        const lines: ClipLine[] = r.captions
          ? captionPieces(r.captions.events).map((p) => ({ start: p.start, end: p.end, text: p.text, auto: p.text, estimatedEnd: p.estimatedEnd, ...(p.turn && { turn: true }) }))
          : (r.segments ?? []).map((s) => ({ start: s.start, end: s.end, text: s.text, auto: s.text }));
        if (!lines.length) return save({ ...clip, status: 'failed', stage: null, error: { kind: r.captions ? 'captions_failed' : 'no_speech', message: 'The transcript had no text.' } });
        return save({
          ...clip,
          status: 'ready',
          stage: null,
          title: r.title,
          engine: r.engine,
          elapsedSec: job.elapsedSec ?? null,
          lines,
          ...(r.captions && { captions: r.captions }),
        });
      }
      if (job.status === 'failed') return save({ ...clip, status: 'failed', stage: null, elapsedSec: job.elapsedSec ?? null, error: job.error ?? { kind: 'transcription_failed', message: '' } });
      return job.stage === clip.stage ? clip : save({ ...clip, stage: job.stage ?? 'queued' });
    },

    /** Corrects a line. Its blanks are dropped, because their words may no longer be there. */
    async editLine(clipId: string, line: number, text: string) {
      const clip = await db.clips.get(clipId);
      if (!clip?.lines[line] || !text.trim()) return clip;
      const lines = clip.lines.map((l, i) => (i === line ? { ...l, text: text.trim() } : l));
      return save({ ...clip, lines, blanks: clip.blanks.filter((b) => b.line !== line) });
    },

    async addBlank(clipId: string, line: number, from: number, to: number) {
      const clip = await db.clips.get(clipId);
      if (!clip?.lines[line]) return clip;
      const { answer } = blankParts(clip.lines[line].text, from, to);
      const blank: ClipBlank = { blankId: crypto.randomUUID(), line, from, to, answer, tried: null, correct: null };
      return save({ ...clip, blanks: [...clip.blanks, blank] });
    },

    async removeBlank(clipId: string, blankId: string) {
      const clip = await db.clips.get(clipId);
      return clip && save({ ...clip, blanks: clip.blanks.filter((b) => b.blankId !== blankId) });
    },

    /** Asks the server's AI generator for questions. Replaces earlier questions; called only when the learner asks. */
    async generateQuestions(clipId: string) {
      const clip = await db.clips.get(clipId);
      if (!clip || clip.status !== 'ready') return clip;
      const sent = linesKey(clip);
      // A failure only records what happened; questions, answers and reviews are left as they are.
      const fail = (kind: GenerationErrorKind, message: string, usage?: GenerationUsage) =>
        patch(clipId, (c) => ({ ...c, generation: { ok: false, at: Date.now(), source: 'ai', usage, kind, message } }));
      let res: Response;
      try {
        res = await fetcher(`${server}/questions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lines: eligibleLines(clip.lines) }),
        });
      } catch {
        return fail('server_unreachable', 'Could not reach the server.');
      }
      const body = await res.json().catch(() => ({}));
      const usage: GenerationUsage | undefined = body.model || body.usage ? { model: body.model ?? null, inputTokens: body.usage?.inputTokens ?? null, outputTokens: body.usage?.outputTokens ?? null } : undefined;
      if (!res.ok) return fail(body.error?.kind === 'generator_not_configured' ? 'generator_not_configured' : 'generation_failed', body.error?.message ?? `HTTP ${res.status}`, usage);
      return store(clipId, body.output, 'ai', sent, usage);
    },

    /** Loads hand-written test questions through the same checks. They are labelled as test input, never as AI output. */
    async loadTestQuestions(clipId: string, json: string) {
      const clip = await db.clips.get(clipId);
      if (!clip || clip.status !== 'ready') return clip;
      let raw: unknown;
      try {
        raw = JSON.parse(json);
      } catch {
        raw = null;
      }
      return store(clipId, raw, 'test', linesKey(clip));
    },

    async reviewQuestion(clipId: string, questionId: string, review: ShortQuestion['review']) {
      const clip = await db.clips.get(clipId);
      return clip && save({ ...clip, questions: clip.questions?.map((q) => (q.questionId === questionId ? { ...q, review } : q)) });
    },

    async answerQuestion(clipId: string, questionId: string, choice: string) {
      const clip = await db.clips.get(clipId);
      return clip && save({ ...clip, questions: clip.questions?.map((q) => (q.questionId === questionId ? { ...q, tried: choice, correct: choice === q.answer } : q)) });
    },

    async answer(clipId: string, blankId: string, input: string) {
      const clip = await db.clips.get(clipId);
      if (!clip) return undefined;
      const blanks = clip.blanks.map((b) => (b.blankId === blankId ? { ...b, tried: input, correct: checkClipAnswer(input, b.answer) } : b));
      return save({ ...clip, blanks });
    },
  };
}

/** The transcript as it affects questions: any change to a line's text or time changes this. */
const linesKey = (clip: Clip) => JSON.stringify(clip.lines.map((l) => [l.start, l.end, l.text]));

export type Clips = ReturnType<typeof createClips>;
