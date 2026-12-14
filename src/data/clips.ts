import { blankParts, checkClipAnswer, shortsId } from '../domain/clips/clips';
import type { KorvocaDb } from './db';

// Study material made from a YouTube Short (D-049). Stored in its own table; it never touches word study,
// FSRS, streaks or rewards.

export type ClipErrorKind =
  | 'invalid_url' // not a Shorts link
  | 'server_unreachable' // the transcript server did not answer
  | 'video_unavailable' // private, removed, too long, or blocked for download
  | 'no_speech' // no speech found in the audio
  | 'transcription_failed' // anything else on the server
  | 'job_lost'; // the server restarted and forgot the job

export interface ClipLine {
  start: number;
  end: number;
  /** What the learner sees; may be corrected by the learner. */
  text: string;
  /** What speech recognition produced, kept so a correction is never mistaken for the machine output. */
  auto: string;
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
  stage: 'queued' | 'downloading' | 'transcribing' | null;
  error: { kind: ClipErrorKind; message: string } | null;
  title: string | null;
  engine: string | null;
  elapsedSec: number | null;
  lines: ClipLine[];
  blanks: ClipBlank[];
}

interface Job {
  status: 'queued' | 'processing' | 'done' | 'failed';
  stage?: Clip['stage'];
  elapsedSec?: number;
  error?: { kind: ClipErrorKind; message: string };
  result?: { title: string; engine: string; segments: { start: number; end: number; text: string }[] };
}

/** The transcript server's address: a build setting, not a secret (server/README.md). */
export const SERVER = (import.meta.env.VITE_TRANSCRIPT_SERVER as string | undefined) ?? 'http://localhost:8787';

export function createClips(db: KorvocaDb, server = SERVER, fetcher: typeof fetch = (...a) => fetch(...a)) {
  const save = (clip: Clip) => db.clips.put(clip).then(() => clip);

  return {
    list: () => db.clips.orderBy('createdAt').reverse().toArray(),
    get: (clipId: string) => db.clips.get(clipId),
    remove: (clipId: string) => db.clips.delete(clipId),

    /** Sends a link to the server. A failure is still saved, so the learner sees what went wrong. */
    async create(url: string): Promise<Clip> {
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
      };
      try {
        const res = await fetcher(`${server}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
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
        return save({
          ...clip,
          status: 'ready',
          stage: null,
          title: r.title,
          engine: r.engine,
          elapsedSec: job.elapsedSec ?? null,
          lines: r.segments.map((s) => ({ start: s.start, end: s.end, text: s.text, auto: s.text })),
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

    async answer(clipId: string, blankId: string, input: string) {
      const clip = await db.clips.get(clipId);
      if (!clip) return undefined;
      const blanks = clip.blanks.map((b) => (b.blankId === blankId ? { ...b, tried: input, correct: checkClipAnswer(input, b.answer) } : b));
      return save({ ...clip, blanks });
    },
  };
}

export type Clips = ReturnType<typeof createClips>;
