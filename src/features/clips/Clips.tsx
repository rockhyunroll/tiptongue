import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button } from '../../components/ui';
import type { Clip, ClipErrorKind, ClipSource, GenerationErrorKind } from '../../data/clips';
import { eojeols, maskedTokens, shortsId, type Token } from '../../domain/clips/clips';
import { hideAnswers, MAX_QUESTIONS, questionProblems, replaceable, type ShortQuestion } from '../../domain/clips/questions';
import { utterances } from '../../domain/clips/utterances';
import { clips } from '../app-study';
import { BUFFERING, loadYouTubeApi, PLAYING, type YTPlayer } from './youtube';

// Learning from a YouTube Short (D-049): link → processing → video and transcript → pick words → blanks.

const ERRORS: Record<ClipErrorKind, string> = {
  invalid_url: 'Only YouTube Shorts links (youtube.com/shorts/…) work.',
  server_unreachable: 'Could not reach the transcript server. It runs on a separate computer and may be off.',
  video_unavailable: 'The video could not be opened. It may be private, removed, longer than 3 minutes, or blocked.',
  no_speech: 'No speech was found in this video.',
  transcription_failed: 'Making the transcript failed.',
  job_lost: 'The transcript server restarted before it finished. Try again.',
  no_captions: 'YouTube lists no Korean automatic captions for this video.',
  captions_failed: 'The YouTube captions could not be read. Whether this video has them is not known.',
};

const STAGES = { queued: 'Waiting in line…', downloading: 'Getting the audio…', transcribing: 'Writing the transcript…', captions: 'Getting the YouTube captions…' };

const SOURCE_LABEL: Record<ClipSource, string> = { whisper: 'Speech recognition (Whisper)', 'youtube-auto': 'YouTube automatic captions · experiment' };

function Status({ clip }: { clip: Clip }) {
  if (clip.status === 'ready') return <span className="text-green-800">Ready</span>;
  if (clip.status === 'failed') return <span className="text-red-700">Failed</span>;
  return <span className="text-slate-600">Preparing</span>;
}

export function ClipList() {
  const [list, setList] = useState<Clip[] | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    clips.list().then(setList, () => setError('Could not open local storage.'));
  }, []);

  async function submit(e: FormEvent, source: ClipSource = 'whisper') {
    e.preventDefault();
    if (!shortsId(url)) return setError(ERRORS.invalid_url);
    setBusy(true);
    try {
      const clip = await clips.create(url, source);
      navigate(`/clips/${clip.clipId}`);
    } catch {
      setError('Could not save. Nothing was started.');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Learn from a Short</h1>
      <form onSubmit={submit} className="card space-y-2">
        <label htmlFor="short-url" className="block font-bold">
          YouTube Shorts link
        </label>
        <input
          id="short-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://youtube.com/shorts/…"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError('');
          }}
        />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button primary type="submit" className="w-full" disabled={busy || !url.trim()}>
          Make study material
        </Button>
        <p className="text-xs text-slate-500">
          The audio is sent to a transcript server and turned into text by speech recognition. The transcript can be wrong; check it against the video.
        </p>
        <Button type="button" className="w-full" disabled={busy || !url.trim()} onClick={(e) => void submit(e, 'youtube-auto')}>
          Try YouTube automatic captions
        </Button>
        <p className="text-xs text-slate-500">
          Local experiment: reads the Korean captions YouTube made automatically, without the audio, and saves them as a separate Short. Unofficial method; not cleared for use in the service.
        </p>
      </form>
      <h2 className="section-title">Your Shorts</h2>
      {list?.length === 0 && <p className="px-1 text-slate-600">Nothing yet.</p>}
      <ul className="card py-1">
        {list?.map((c) => (
          <li key={c.clipId}>
            <Link to={`/clips/${c.clipId}`} className="row row-link">
              <span className="min-w-0 flex-1 truncate">{c.title ?? c.videoId}</span>
              <span className="text-sm">
                {c.source === 'youtube-auto' && <span className="text-slate-500">YouTube captions · </span>}
                <Status clip={c} />
                {c.blanks.length > 0 && ` · ${c.blanks.length} blanks`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ClipPage() {
  const { clipId = '' } = useParams();
  const [clip, setClip] = useState<Clip | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);
  const [seek, setSeek] = useState<Seek | null>(null);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const player = useRangePlayer(seek?.n ?? 0);

  const load = useCallback(() => clips.get(clipId).then((c) => setClip(c ?? null)), [clipId]);
  useEffect(() => {
    void load();
  }, [load]);

  // Ask the server every few seconds while the transcript is being made.
  const processing = clip?.status === 'processing';
  useEffect(() => {
    if (!processing) return;
    const ask = () =>
      clips.refresh(clipId).then(
        (c) => {
          setOffline(false);
          setClip(c ?? null);
        },
        () => setOffline(true),
      );
    void ask();
    const timer = setInterval(ask, 3000);
    return () => clearInterval(timer);
  }, [processing, clipId]);

  if (clip === undefined) return <p>Loading…</p>;
  if (clip === null) return <p>This Short is not on this device.</p>;

  const update = (p: Promise<Clip | undefined>) => p.then((c) => void (c && setClip(c)), console.error);

  return (
    <div className="space-y-3">
      <Link to="/clips" className="text-sm font-bold text-slate-600">
        ‹ Shorts
      </Link>
      <h1 className="truncate text-lg font-extrabold">{clip.title ?? 'YouTube Short'}</h1>
      <p data-testid="clip-source" className="text-xs text-slate-600">
        Transcript: {SOURCE_LABEL[clip.source ?? 'whisper']}
      </p>
      {/* Official embedded player (D-049), nothing drawn over it; at least 200 px wide (YouTube minimum player size). */}
      <iframe
        key={seek?.n ?? 0}
        ref={player.frame}
        title="YouTube video player"
        src={embedUrl(clip.videoId, seek ?? cueFor(clip, params.get('u')))}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="mx-auto block aspect-[9/16] w-[min(100%,max(200px,calc(48dvh*9/16)))] rounded-2xl bg-black"
      />
      {clip.status === 'processing' && (
        <div role="status" data-testid="clip-status" className="card">
          <p className="font-bold">Preparing the transcript</p>
          <p className="text-sm text-slate-600">{STAGES[clip.stage ?? 'queued']} This can take about a minute.</p>
          {offline && <p className="text-sm text-red-700">{ERRORS.server_unreachable} Still trying…</p>}
        </div>
      )}
      {clip.status === 'failed' && clip.error && (
        <div role="alert" data-testid="clip-status" className="card space-y-2">
          <p className="font-bold text-red-700">No transcript</p>
          <p>{ERRORS[clip.error.kind] ?? ERRORS.transcription_failed}</p>
          {clip.error.message && <p className="text-xs break-words text-slate-500">Details: {clip.error.message}</p>}
          <Button onClick={() => void clips.remove(clip.clipId).then(() => navigate('/clips'))}>Remove</Button>
        </div>
      )}
      {clip.status === 'ready' && <Study
          clip={clip}
          // Play stops at the exact (fractional) end through the player API; without it, the embed is reloaded with whole-second start/end.
          onSeek={(start, end, play) => (play && player.play(start, end)) || setSeek((o) => ({ start, end, play, n: (o?.n ?? 0) + 1 }))}
          update={update}
        />}
    </div>
  );
}

/**
 * Attaches the YouTube player API to the embed (re-attached whenever the embed reloads) and plays a range,
 * pausing at its fractional end with a local timer. `play` returns false if the API is not ready, so the caller falls back.
 */
function useRangePlayer(embed: number) {
  const frame = useRef<HTMLIFrameElement>(null);
  const api = useRef<YTPlayer | null>(null);
  const range = useRef<{ end: number; since: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let gone = false;
    const stopAtEnd = () => {
      clearTimeout(timer.current);
      const p = api.current;
      const r = range.current;
      if (!p || !r) return;
      const left = r.end - p.getCurrentTime();
      if (left <= 0.03) {
        range.current = null;
        p.pauseVideo();
      } else timer.current = window.setTimeout(stopAtEnd, Math.min(left * 1000, 250) / (p.getPlaybackRate() || 1)); // re-check at least every 250 ms
    };
    loadYouTubeApi().then(
      (YT) => {
        if (gone || !frame.current) return;
        const p = new YT.Player(frame.current, {
          events: {
            onReady: () => void (api.current = p),
            onStateChange: ({ data }) => {
              if (data === PLAYING) return stopAtEnd();
              clearTimeout(timer.current);
              // The learner paused, ended or took over: stop managing the range (but not right after we started it).
              if (data !== BUFFERING && range.current && Date.now() - range.current.since > 1000) range.current = null;
            },
          },
        });
      },
      () => undefined, // no API: Play falls back to reloading the embed
    );
    return () => {
      gone = true;
      clearTimeout(timer.current);
      api.current = null;
      range.current = null;
    };
  }, [embed]);

  return {
    frame,
    play(start: number, end: number) {
      const p = api.current;
      if (!p) return false;
      range.current = { end, since: Date.now() };
      p.seekTo(start, true);
      p.playVideo();
      return true;
    },
  };
}

/** A request to show the player at a time range. A new `n` reloads the embed. */
interface Seek {
  start: number;
  end: number;
  play: boolean;
  n: number;
}

// Cueing sets only the start (rounded down). The fallback Play, used when the player API is unavailable, adds
// `end` rounded up, so up to ~1 s of the next speech can be heard there. Play normally uses useRangePlayer.
function embedUrl(videoId: string, seek: Seek | null) {
  const q = new URLSearchParams({ playsinline: '1', enablejsapi: '1', origin: window.location.origin });
  if (seek) {
    q.set('start', String(Math.floor(seek.start)));
    // Only the fallback Play sets `end`: on a cued embed it would also cut later API ranges at that whole second.
    if (seek.play) {
      q.set('end', String(Math.max(Math.ceil(seek.end), Math.floor(seek.start) + 1)));
      q.set('autoplay', '1');
    }
  }
  return `https://www.youtube.com/embed/${videoId}?${q}`;
}

type OnSeek = (start: number, end: number, play: boolean) => void;

/** 0-based utterance index from ?u= (1-based); anything invalid or out of range falls back safely. */
function positionOf(raw: string | null, count: number) {
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), Math.max(count, 1)) - 1 : 0;
}

/** Where the player should sit when the page opens: the current utterance, cued but not playing. */
function cueFor(clip: Clip, raw: string | null): Seek | null {
  if (clip.status !== 'ready') return null;
  const groups = utterances(clip.lines);
  const u = groups[positionOf(raw, groups.length)];
  return u ? { start: u.start, end: u.end, play: false, n: 0 } : null;
}

/** Words with hidden blanks shown as an empty line; `input` renders a blank that is being answered. */
function Masked({ tokens, input }: { tokens: Token[]; input?: { id: string; el: ReactNode } }) {
  return tokens.map((t, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      {'word' in t ? t.word : t.blank === input?.id ? input.el : <span data-testid="hidden-blank" aria-label="blank" className="inline-block w-12 border-b-2 border-slate-400 align-baseline">&nbsp;</span>}
    </Fragment>
  ));
}

/** Default view: one utterance at a time under the player (D-051). The full transcript is behind a disclosure. */
function Study({ clip, onSeek, update }: { clip: Clip; onSeek: OnSeek; update: Update }) {
  const groups = utterances(clip.lines);
  const [params, setParams] = useSearchParams();
  const at = positionOf(params.get('u'), groups.length);
  const u = groups[at];
  const picker = useRef<HTMLDetailsElement>(null);
  if (!u) return <p className="card">This transcript has no lines.</p>;
  const go = (i: number) => {
    setParams({ u: String(i + 1) }, { replace: true });
    onSeek(groups[i]!.start, groups[i]!.end, false);
  };
  const blanks = clip.blanks.filter((b) => b.line >= u.from && b.line <= u.to);
  return (
    <>
      <section data-testid="current-utterance" aria-label="Current sentence" className="card space-y-3">
        <p className="flex items-center justify-between text-sm font-bold text-slate-500">
          <span data-testid="position">
            {at + 1} / {groups.length}
          </span>
          <span>
            {u.start.toFixed(1)}–{u.end.toFixed(1)}s
          </span>
        </p>
        {/* An unanswered blank's words are hidden here too; answered (correct) ones are shown. */}
        <p lang="ko" data-testid="utterance-text" className="font-serif text-2xl leading-relaxed break-words">
          <Masked tokens={maskedTokens(shownLines(clip, u.from, u.to), u.from, clip.blanks, (id) => !clip.blanks.find((b) => b.blankId === id)?.correct)} />
        </p>
        <p className="text-xs text-slate-500">Automatic transcript: it can be wrong. No translation yet.</p>
        <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 whitespace-nowrap [&>button]:px-2.5">
          <Button disabled={at === 0} onClick={() => go(at - 1)}>
            ‹ Prev
          </Button>
          <Button primary onClick={() => onSeek(u.start, u.end, true)}>
            ▶ Play
          </Button>
          <Button disabled={at === groups.length - 1} onClick={() => go(at + 1)}>
            Next ›
          </Button>
        </div>
      </section>
      {blanks.map((b) => (
        <BlankCard key={b.blankId} clip={clip} blank={b} update={update} />
      ))}
      <Questions clip={clip} onPlay={(s, e) => onSeek(s, e, true)} update={update} />
      <details className="card" ref={picker}>
        <summary className="min-h-11 cursor-pointer content-center font-bold">Make a blank from this sentence</summary>
        <Picker onMade={() => picker.current?.removeAttribute('open')} key={`${u.from}-${u.to}-${clip.lines.slice(u.from, u.to + 1).map((l) => l.text).join('|')}`} clip={clip} from={u.from} to={u.to} update={update} />
      </details>
      <details data-testid="transcript-editor" className="card">
        <summary className="min-h-11 cursor-pointer content-center font-bold">Transcript & fixes</summary>
        <Transcript clip={clip} onPlay={(s, e) => onSeek(s, e, true)} update={update} />
      </details>
    </>
  );
}

/** Words of the current utterance; a blank stays inside one original piece, because blanks are stored per piece. */
function Picker({ clip, from, to, update, onMade }: { clip: Clip; from: number; to: number; update: Update; onMade: () => void }) {
  const [pick, setPick] = useState<{ line: number; a: number; b: number } | null>(null);
  const tap = (line: number, i: number) =>
    setPick(pick && pick.line === line && pick.a === pick.b ? { line, a: Math.min(pick.a, i), b: Math.max(pick.a, i) } : { line, a: i, b: i });
  return (
    <div className="space-y-2 pt-2">
      <p className="text-sm text-slate-600">Tap a word, then another in the same part to blank everything between.</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Words in this sentence">
        {shownLines(clip, from, to).flatMap((text, k) =>
          eojeols(text).map((w, i) => {
            if (clip.blanks.some((b) => b.line === from + k && i >= b.from && i <= b.to && !b.correct))
              return (
                <span key={`${k}-${i}`} aria-label="blank" className="min-h-11 content-center rounded-xl bg-slate-50 px-3 text-slate-400">
                  ____
                </span>
              );
            const on = !!pick && pick.line === from + k && i >= pick.a && i <= pick.b;
            return (
              <button
                key={`${k}-${i}`}
                type="button"
                aria-pressed={on}
                onClick={() => tap(from + k, i)}
                className={`min-h-11 rounded-xl px-3 font-serif text-lg ${on ? 'bg-[#dbe8ff] font-bold text-[#2a3f6b]' : 'bg-slate-100'}`}
              >
                {w}
              </button>
            );
          }),
        )}
      </div>
      <Button primary disabled={!pick} onClick={() => pick && void update(clips.addBlank(clip.clipId, pick.line, pick.a, pick.b)).then(() => (setPick(null), onMade()))}>
        Make blank
      </Button>
    </div>
  );
}

type Update = (p: Promise<Clip | undefined>) => Promise<void>;

function Transcript({ clip, onPlay, update }: { clip: Clip; onPlay: (start: number, end: number) => void; update: Update }) {
  const [open, setOpen] = useState<number | null>(null);
  const groups = utterances(clip.lines);
  // Utterances on either side of an unreliable-timing boundary.
  const unsure = new Set(groups.flatMap((u, i) => (u.endsBy === 'timing' ? [u.from, groups[i + 1]!.from] : [])));
  return (
    <>
      <section className="space-y-1 pt-2">
        <p data-testid="auto-notice" className="rounded bg-amber-100 px-2 py-1 text-sm text-amber-900">
          {clip.source === 'youtube-auto'
            ? "From YouTube's automatic captions (not checked by anyone). Lines are split at sentence ends and at YouTube's \">>\" mark, which only guesses a speaker change. Captions give no end times: each end is estimated from the next word's start (at most 1.5 s after a line's last word). It can be wrong: check it against the video."
            : `Made automatically by speech recognition (${clip.engine}). It can be wrong: check it against the video and fix a line before you study it.`}
        </p>
        <p className="text-xs text-slate-500">
          Pieces that seem to continue each other are grouped (no speaker detection). Each piece keeps its own text and time.
        </p>
        <ol className="divide-y divide-slate-100">
          {groups.map((u) => (
            <li key={u.from} data-testid="utterance" className={u.to > u.from ? 'my-1 border-l-4 border-sky-200 pl-2' : ''}>
              {u.to > u.from && (
                <p className="pt-1 text-xs text-slate-500">
                  {u.to - u.from + 1} pieces joined · {u.start.toFixed(1)}–{u.end.toFixed(1)}s
                </p>
              )}
              {unsure.has(u.from) && <p className="pt-1 text-xs text-amber-800">Times here look unreliable; pieces not grouped.</p>}
              <ol>
                {clip.lines.slice(u.from, u.to + 1).map((l, k) => {
                  const i = u.from + k;
                  return (
                    <li key={i}>
                      <button type="button" className="w-full py-2 text-left font-serif text-lg" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                        <span className="mr-2 font-sans text-xs text-slate-400">{l.start.toFixed(0)}s</span>
                        {l.text}
                        {l.text !== l.auto && <span className="ml-1 font-sans text-xs text-slate-500">(edited)</span>}
                      </button>
                      {open === i && <LineTools clip={clip} line={i} onPlay={onPlay} update={update} done={() => setOpen(null)} />}
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      </section>
      <Quiz clip={clip} update={update} />
    </>
  );
}

/** Pick one or more neighbouring words to make a blank, or correct the line. */
function LineTools({ clip, line, onPlay, update, done }: { clip: Clip; line: number; onPlay: (start: number, end: number) => void; update: Update; done: () => void }) {
  const l = clip.lines[line]!;
  const words = eojeols(l.text);
  const [pick, setPick] = useState<[number, number] | null>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(l.text);
  const tap = (i: number) => setPick(!pick || pick[0] !== pick[1] ? [i, i] : [Math.min(pick[0], i), Math.max(pick[0], i)]);
  const inPick = (i: number) => !!pick && i >= pick[0] && i <= pick[1];

  if (editing)
    return (
      <div className="space-y-2 pb-3">
        <label className="block text-sm font-bold">
          Fix this line (its blanks will be removed)
          <textarea className="mt-1 w-full rounded-xl border border-slate-300 p-2 font-serif text-base" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <p className="text-xs text-slate-500">Recognised as: {l.auto}</p>
        <div className="flex gap-2">
          <Button onClick={() => setEditing(false)}>Cancel</Button>
          <Button primary disabled={!text.trim()} onClick={() => void update(clips.editLine(clip.clipId, line, text)).then(done)}>
            Save line
          </Button>
        </div>
      </div>
    );
  return (
    <div className="space-y-2 pb-3">
      <p className="text-sm text-slate-600">Tap a word to blank it. Tap another to blank everything between.</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Words in this line">
        {words.map((w, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={inPick(i)}
            onClick={() => tap(i)}
            className={`min-h-11 rounded-xl px-3 font-serif text-lg ${inPick(i) ? 'bg-[#dbe8ff] font-bold text-[#2a3f6b]' : 'bg-slate-100'}`}
          >
            {w}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button primary disabled={!pick} onClick={() => pick && void update(clips.addBlank(clip.clipId, line, pick[0], pick[1])).then(() => setPick(null))}>
          Make blank
        </Button>
        <Button onClick={() => onPlay(l.start, l.end)}>▶ Play line</Button>
        <Button onClick={() => setEditing(true)}>Fix text</Button>
      </div>
    </div>
  );
}

function Quiz({ clip, update }: { clip: Clip; update: Update }) {
  if (clip.blanks.length === 0)
    return <p className="pt-2 text-slate-600">No blanks yet.</p>;
  return (
    <section className="space-y-3">
      <h2 className="section-title">All blanks ({clip.blanks.length})</h2>
      <p className="px-1 text-xs text-slate-500">
        Only the exact words from the transcript count as correct (spacing and . , ! ? are ignored). Other endings and synonyms are not accepted yet. Not part of
        your word reviews.
      </p>
      {clip.blanks.map((b) => (
        <BlankCard key={b.blankId} clip={clip} blank={b} update={update} />
      ))}
    </section>
  );
}

function BlankCard({ clip, blank, update }: { clip: Clip; blank: Clip['blanks'][number]; update: Update }) {
  const [input, setInput] = useState('');
  const [shown, setShown] = useState(false);
  const u = utterances(clip.lines).find((x) => blank.line >= x.from && blank.line <= x.to)!;
  const tokens = maskedTokens(
    shownLines(clip, u.from, u.to),
    u.from,
    clip.blanks,
    (id) => id === blank.blankId || !clip.blanks.find((b) => b.blankId === id)?.correct,
  );
  return (
    <form
      data-testid="clip-blank"
      className={`study-card space-y-3 ${blank.correct ? 'ok' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        void update(clips.answer(clip.clipId, blank.blankId, input));
      }}
    >
      <p className="font-serif text-xl leading-loose break-words">
        <Masked
          tokens={tokens}
          input={{
            id: blank.blankId,
            el: (
              <label className="blank">
                <span className="sr-only">Answer</span>
                <input
                  className="w-full min-w-0 bg-transparent text-center outline-none"
                  size={Math.max(2, blank.answer.length)}
                  lang="ko"
                  autoComplete="off"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
              </label>
            ),
          }}
        />
      </p>
      {blank.correct !== null && (
        <p role="status" className={blank.correct ? 'font-bold text-green-800' : 'font-bold text-red-700'}>
          {blank.correct ? 'Correct!' : `Not quite${blank.tried ? ` (you wrote “${blank.tried}”)` : ''}.`}
        </p>
      )}
      {shown && <p>Answer: <span className="font-serif font-bold">{blank.answer}</span></p>}
      <div className="flex flex-wrap gap-2">
        <Button primary type="submit" disabled={!input.trim()}>
          Check
        </Button>
        <Button onClick={() => setShown(true)}>Show answer</Button>
        <Button onClick={() => void update(clips.removeBlank(clip.clipId, blank.blankId))}>Delete</Button>
      </div>
    </form>
  );
}

/** Texts of lines [from, to] as the learner sees them: unanswered question answers hidden. */
const shownLines = (clip: Clip, from: number, to: number) => clip.lines.slice(from, to + 1).map((_, k) => hideAnswers(clip.lines, from + k, clip.questions ?? []));

const GEN_ERRORS: Record<GenerationErrorKind, string> = {
  server_unreachable: 'Could not reach the server.',
  generator_not_configured: 'Automatic questions are not set up on the server yet (no AI service connected).',
  generation_failed: 'The AI service could not make questions this time.',
  transcript_changed: 'The transcript was changed while the questions were being made, so they were not used.',
};

/** Automatic listening questions (D-053): max 3 per video, from transcript lines as they are. */
function Questions({ clip, onPlay, update }: { clip: Clip; onPlay: (start: number, end: number) => void; update: Update }) {
  const [busy, setBusy] = useState(false);
  const [json, setJson] = useState('');
  const qs = clip.questions ?? [];
  const g = clip.generation;
  const replacing = replaceable(qs).length;
  const run = (p: () => Promise<Clip | undefined>) => {
    if (replacing && !window.confirm(`Questions you checked are kept. ${replacing} unchecked question(s) and their answers will be replaced if new questions pass the checks. Continue?`)) return;
    setBusy(true);
    void update(p()).finally(() => setBusy(false));
  };
  return (
    <section data-testid="questions" aria-label="Listening questions" className="card space-y-3">
      <h2 className="font-bold">Listening questions</h2>
      <p className="text-sm text-slate-600">Each question asks what was actually said in the video. Play the line, then pick the form you heard.</p>
      {g && !g.ok && (
        <p role="alert" data-testid="generation-error" className="text-sm text-red-700">
          {GEN_ERRORS[g.kind]} Existing questions were not changed. <span className="text-xs break-words text-slate-500">({g.message})</span>
        </p>
      )}
      {g?.ok && (
        <p data-testid="generation-note" className="text-sm text-slate-600">
          {g.added === 0 ? 'No new questions could be made; existing questions were not changed.' : `${g.added} new question${g.added > 1 ? 's' : ''}${g.replaced ? `, replacing ${g.replaced} unchecked` : ''}.`}{' '}
          {g.added < MAX_QUESTIONS && (g.note || 'No reason was given.')}
          {g.rejected.length > 0 && ` ${g.rejected.length} failed the automatic checks.`}
        </p>
      )}
      {g?.usage && (
        <p data-testid="generation-usage" className="text-xs text-slate-500">
          Last AI call: {g.usage.model ?? 'unknown model'} · {g.usage.inputTokens ?? '?'} input / {g.usage.outputTokens ?? '?'} output tokens
        </p>
      )}
      {qs.map((q) => (
        <QuestionCard key={q.questionId} clip={clip} q={q} onPlay={onPlay} update={update} />
      ))}
      {replacing > 0 && (
        <p className="text-xs text-slate-500">
          Making questions again keeps the ones you checked and replaces the {replacing} unchecked one(s), with their answers, only if new questions pass the checks.
        </p>
      )}
      <Button disabled={busy} onClick={() => run(() => clips.generateQuestions(clip.clipId))}>
        {busy ? 'Making questions…' : qs.length ? 'Make questions again (replaces these)' : 'Make questions with AI'}
      </Button>
      <p className="text-xs text-slate-500">
        Sends this transcript's text (no video, no answers of yours) to the transcript server, which asks an AI service once. Lines with swear words are not sent.
      </p>
      <details>
        <summary className="min-h-11 cursor-pointer content-center text-sm font-bold text-slate-600">Developer: load test questions (not AI)</summary>
        <label className="block text-sm">
          Test questions JSON
          <textarea className="mt-1 w-full rounded-xl border border-slate-300 p-2 font-mono text-xs" rows={4} value={json} onChange={(e) => setJson(e.target.value)} />
        </label>
        <Button disabled={busy || !json.trim()} onClick={() => run(() => clips.loadTestQuestions(clip.clipId, json))}>
          Load test questions
        </Button>
      </details>
    </section>
  );
}

function origin(q: ShortQuestion) {
  if (q.generator.kind === 'test') return `Test input, not AI-generated · ${q.review === 'approved' ? 'checked by you' : 'not reviewed'}`;
  return `AI-generated${q.generator.model ? ` (${q.generator.model})` : ''} · ${q.review === 'approved' ? 'checked by you' : 'not reviewed'}`;
}

function QuestionCard({ clip, q, onPlay, update }: { clip: Clip; q: ShortQuestion; onPlay: (start: number, end: number) => void; update: Update }) {
  const problems = questionProblems(q, clip.lines);
  // Only questions the owner checked are answerable (D-053); the rest are shown for review only.
  const ok = problems.length === 0 && q.review === 'approved';
  return (
    <div data-testid="question" className={`study-card space-y-2 ${q.correct ? 'ok' : ''}`}>
      <p data-testid="question-origin" className="text-xs font-bold text-amber-800">
        {q.review === 'rejected' ? 'Rejected in review' : origin(q)}
      </p>
      {problems.length > 0 && <p className="text-sm text-red-700">Not used: {problems.join('; ')}.</p>}
      {problems.length === 0 && q.review === 'unreviewed' && <p className="text-sm text-slate-600">Not shown as a question until you check it in Review.</p>}
      {ok && (
        <>
          <p className="text-sm font-bold">What did you hear?</p>
          <p lang="ko" className="font-serif text-xl leading-loose break-words">
            {q.sourceText.slice(0, q.charStart)}
            {q.correct ? <b>{q.answer}</b> : <span data-testid="hidden-blank" aria-label="blank" className="inline-block w-10 border-b-2 border-slate-400">&nbsp;</span>}
            {q.sourceText.slice(q.charEnd)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onPlay(q.start, q.end)}>▶ Play this line</Button>
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Choices">
            {q.choices.map((c) => (
              <Button key={c} primary={q.tried === c} onClick={() => void update(clips.answerQuestion(clip.clipId, q.questionId, c))}>
                <span lang="ko">{c}</span>
              </Button>
            ))}
          </div>
          {q.tried !== null && (
            <div role="status" className="space-y-1">
              <p className={q.correct ? 'font-bold text-green-800' : 'font-bold text-red-700'}>{q.correct ? 'Correct!' : 'Not what was said. Play the line again.'}</p>
              {q.correct && (
                <>
                  <p className="text-sm">{q.translationEn}</p>
                  <p className="text-sm text-slate-600">{q.explanationEn}</p>
                </>
              )}
            </div>
          )}
        </>
      )}
      <details data-testid="question-review">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-bold text-slate-600">Review</summary>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm break-words [&>dt]:font-bold">
          <dt>Line</dt>
          <dd lang="ko">
            #{q.line + 1} · {q.start.toFixed(1)}–{q.end.toFixed(1)}s · {q.sourceText}
          </dd>
          <dt>Blank</dt>
          <dd lang="ko">
            chars {q.charStart}–{q.charEnd}: “{q.answer}”
          </dd>
          <dt>Choices</dt>
          <dd lang="ko">{q.choices.join(' / ')}</dd>
          <dt>Target</dt>
          <dd>
            {q.targetType}: <span lang="ko">{q.target}</span>
          </dd>
          <dt>English</dt>
          <dd>{q.translationEn}</dd>
          <dt>Why</dt>
          <dd>{q.explanationEn}</dd>
          <dt>Checks</dt>
          <dd>{problems.length ? problems.join('; ') : 'Format checks passed. Meaning, translation and choices are not checked automatically.'}</dd>
          <dt>Review</dt>
          <dd data-testid="review-status">{q.review === 'approved' ? 'Checked by you' : q.review === 'rejected' ? 'Rejected' : 'Not reviewed'}</dd>
        </dl>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button disabled={q.review === 'approved' || problems.length > 0} onClick={() => void update(clips.reviewQuestion(clip.clipId, q.questionId, 'approved'))}>
            Mark checked
          </Button>
          <Button disabled={q.review === 'rejected'} onClick={() => void update(clips.reviewQuestion(clip.clipId, q.questionId, 'rejected'))}>
            Reject
          </Button>
        </div>
      </details>
    </div>
  );
}
