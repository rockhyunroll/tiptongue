import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui';
import type { Clip, ClipErrorKind } from '../../data/clips';
import { blankParts, eojeols, shortsId } from '../../domain/clips/clips';
import { utterances } from '../../domain/clips/utterances';
import { clips } from '../app-study';

// Learning from a YouTube Short (D-049): link → processing → video and transcript → pick words → blanks.

const ERRORS: Record<ClipErrorKind, string> = {
  invalid_url: 'Only YouTube Shorts links (youtube.com/shorts/…) work.',
  server_unreachable: 'Could not reach the transcript server. It runs on a separate computer and may be off.',
  video_unavailable: 'The video could not be opened. It may be private, removed, longer than 3 minutes, or blocked.',
  no_speech: 'No speech was found in this video.',
  transcription_failed: 'Making the transcript failed.',
  job_lost: 'The transcript server restarted before it finished. Try again.',
};

const STAGES = { queued: 'Waiting in line…', downloading: 'Getting the audio…', transcribing: 'Writing the transcript…' };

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

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!shortsId(url)) return setError(ERRORS.invalid_url);
    setBusy(true);
    try {
      const clip = await clips.create(url);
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
      </form>
      <h2 className="section-title">Your Shorts</h2>
      {list?.length === 0 && <p className="px-1 text-slate-600">Nothing yet.</p>}
      <ul className="card py-1">
        {list?.map((c) => (
          <li key={c.clipId}>
            <Link to={`/clips/${c.clipId}`} className="row row-link">
              <span className="min-w-0 flex-1 truncate">{c.title ?? c.videoId}</span>
              <span className="text-sm">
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
  const [start, setStart] = useState(0);
  const navigate = useNavigate();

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
    <div className="space-y-4">
      <Link to="/clips" className="text-sm font-bold text-slate-600">
        ‹ Shorts
      </Link>
      <h1 className="text-xl font-extrabold break-words">{clip.title ?? 'YouTube Short'}</h1>
      {/* Official embedded player (D-049); playback does not depend on the transcript. */}
      <iframe
        key={start}
        title="YouTube video player"
        src={`https://www.youtube.com/embed/${clip.videoId}?playsinline=1${start ? `&start=${Math.floor(start)}&autoplay=1` : ''}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="mx-auto aspect-[9/16] max-h-[60dvh] w-full max-w-xs rounded-2xl bg-black"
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
      {clip.status === 'ready' && <Transcript clip={clip} onPlay={setStart} update={update} />}
    </div>
  );
}

type Update = (p: Promise<Clip | undefined>) => Promise<void>;

function Transcript({ clip, onPlay, update }: { clip: Clip; onPlay: (s: number) => void; update: Update }) {
  const [open, setOpen] = useState<number | null>(null);
  const groups = utterances(clip.lines);
  // Utterances on either side of an unreliable-timing boundary.
  const unsure = new Set(groups.flatMap((u, i) => (u.endsBy === 'timing' ? [u.from, groups[i + 1]!.from] : [])));
  return (
    <>
      <section className="card space-y-1">
        <h2 className="font-extrabold">Transcript</h2>
        <p data-testid="auto-notice" className="rounded bg-amber-100 px-2 py-1 text-sm text-amber-900">
          Made automatically by speech recognition ({clip.engine}). It can be wrong: check it against the video and fix a line before you study it.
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
function LineTools({ clip, line, onPlay, update, done }: { clip: Clip; line: number; onPlay: (s: number) => void; update: Update; done: () => void }) {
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
        <Button onClick={() => onPlay(l.start || 0.01)}>▶ Play line</Button>
        <Button onClick={() => setEditing(true)}>Fix text</Button>
      </div>
    </div>
  );
}

function Quiz({ clip, update }: { clip: Clip; update: Update }) {
  if (clip.blanks.length === 0)
    return <p className="card text-slate-600">No blanks yet. Tap a line in the transcript to pick words to practise.</p>;
  return (
    <section className="space-y-3">
      <h2 className="section-title">Practice ({clip.blanks.length})</h2>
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
  const { before, after } = blankParts(clip.lines[blank.line]!.text, blank.from, blank.to);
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
        {before}{' '}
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
        </label>{' '}
        {after}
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
