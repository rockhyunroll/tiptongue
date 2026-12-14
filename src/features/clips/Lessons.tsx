import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui';
import { lessonFor, lessonUrl, VIDEO_LESSONS, type LessonQuestion } from '../../data/videoLessons';
import { youtubeId } from '../../domain/clips/clips';
import { embedUrl, useRangePlayer, type Seek } from './youtube';

// Prepared video lessons (D-056): open a chosen video by its link, listen to each sentence in the original
// video, answer a blank. Everything is shipped with the app; progress lives only on this screen.

export const NOT_SUPPORTED = 'This video is not supported yet. Try one of the prepared videos below.';

export function LessonOpener() {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const navigate = useNavigate();

  function open(e: FormEvent) {
    e.preventDefault();
    const id = youtubeId(url);
    if (!id || !lessonFor(id)) return setError(id ? NOT_SUPPORTED : 'That does not look like a YouTube video link.');
    navigate(`/lessons/${id}`);
  }

  return (
    <form onSubmit={open} className="card space-y-2" aria-labelledby="lessons-title">
      <h2 id="lessons-title" className="font-bold">
        Prepared video lessons
      </h2>
      <p className="text-xs text-slate-500">Sentences and questions for these videos were prepared in advance. Paste a link to open its lesson.</p>
      <label htmlFor="lesson-url" className="block text-sm font-bold">
        YouTube video link
      </label>
      <input
        id="lesson-url"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://youtube.com/…"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setError('');
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <Button primary type="submit" className="w-full" disabled={!url.trim()}>
        Open lesson
      </Button>
      <ul aria-label="Prepared videos" className="space-y-1 pt-1">
        {VIDEO_LESSONS.map((l) => (
          <li key={l.videoId} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 break-all">
              <span lang="ko" className="font-bold">
                {l.title}
              </span>{' '}
              <span className="text-slate-500">{lessonUrl(l.videoId)}</span>
            </span>
            <Button
              className="shrink-0"
              onClick={() =>
                navigator.clipboard.writeText(lessonUrl(l.videoId)).then(
                  () => setCopied(l.videoId),
                  () => setCopied('failed'),
                )
              }
            >
              {copied === l.videoId ? 'Copied' : 'Copy link'}
            </Button>
          </li>
        ))}
      </ul>
      {copied === 'failed' && <p className="text-sm text-red-700">Could not copy. Select the link above instead.</p>}
    </form>
  );
}

export function LessonPage() {
  const { videoId = '' } = useParams();
  const lesson = lessonFor(videoId);
  const [seek, setSeek] = useState<Seek | null>(null);
  const [playerError, setPlayerError] = useState<number | null>(null);
  const player = useRangePlayer(seek?.n ?? 0, setPlayerError);
  const [index, setIndex] = useState(0);

  if (!lesson)
    return (
      <div className="space-y-3">
        <Link to="/clips" className="text-sm font-bold text-slate-600">
          ‹ Shorts
        </Link>
        <p role="alert">{NOT_SUPPORTED}</p>
      </div>
    );

  const q = lesson.questions[index];
  // Cued at the first sentence and never changed afterwards: changing src would detach the player API.
  const first = lesson.questions[0];
  const cue = first ? { start: first.start, end: first.end, play: false, n: 0 } : null;
  const play = (start: number, end: number) => player.play(start, end) || setSeek((o) => ({ start, end, play: true, n: (o?.n ?? 0) + 1 }));

  return (
    <div className="space-y-3">
      <Link to="/clips" className="text-sm font-bold text-slate-600">
        ‹ Shorts
      </Link>
      <h1 lang="ko" className="truncate text-lg font-extrabold">
        {lesson.title}
      </h1>
      <p className="text-xs text-slate-600">
        Prepared lesson · <span lang="ko">{lesson.channel}</span> on YouTube · made in advance, not analysed live
      </p>
      {/* Official embedded player, nothing drawn over it (D-049). */}
      <iframe
        key={seek?.n ?? 0}
        ref={player.frame}
        title="YouTube video player"
        src={embedUrl(lesson.videoId, seek ?? cue)}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="mx-auto block aspect-[9/16] w-[min(100%,max(200px,calc(48dvh*9/16)))] rounded-2xl bg-black"
      />
      {playerError !== null && (
        <p role="alert" className="text-sm text-red-700">
          The video cannot play here{playerError === 101 || playerError === 150 ? ': its owner does not allow playing it in other apps' : ''}. You can still answer, or{' '}
          <a className="underline" href={lessonUrl(lesson.videoId)} target="_blank" rel="noreferrer">
            open it on YouTube
          </a>
          .
        </p>
      )}
      <p className="text-xs text-slate-500">
        Needs internet. If the video does not load,{' '}
        <a className="underline" href={lessonUrl(lesson.videoId)} target="_blank" rel="noreferrer">
          open it on YouTube
        </a>
        .
      </p>
      <p data-testid="lesson-review" className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">
        {lesson.reviewNote}
      </p>
      {q ? (
        <LessonCard key={q.id} q={q} position={`${index + 1} / ${lesson.questions.length}`} onPlay={play} onNext={() => setIndex(index + 1)} />
      ) : (
        <div className="study-card space-y-2 text-center">
          <p className="font-bold">You finished all {lesson.questions.length} sentences.</p>
          <Button primary onClick={() => setIndex(0)}>
            Start again
          </Button>
        </div>
      )}
    </div>
  );
}

function LessonCard({ q, position, onPlay, onNext }: { q: LessonQuestion; position: string; onPlay: (start: number, end: number) => void; onNext: () => void }) {
  const [tried, setTried] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const correct = tried === q.answer;
  const done = correct || shown;
  const at = q.sentence.indexOf(q.answer);
  return (
    <div data-testid="lesson-question" className={`study-card space-y-2 ${correct ? 'ok' : ''}`}>
      <p className="flex justify-between text-sm font-bold text-slate-600">
        <span data-testid="position">{position}</span>
        <span>
          {q.start.toFixed(1)}–{q.end.toFixed(1)}s
        </span>
      </p>
      <p className="text-sm font-bold">Listen to the video and choose the words you hear.</p>
      <p lang="ko" data-testid="lesson-sentence" className="font-serif text-xl leading-loose break-words">
        {q.sentence.slice(0, at)}
        {done ? <b className="text-green-800">{q.answer}</b> : <span aria-label="blank" className="inline-block w-12 border-b-2 border-slate-400">&nbsp;</span>}
        {q.sentence.slice(at + q.answer.length)}
      </p>
      <Button onClick={() => onPlay(q.start, q.end)}>▶ Listen to this sentence</Button>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Choices">
        {q.choices.map((c) => (
          <Button key={c} primary={tried === c} disabled={done} onClick={() => setTried(c)}>
            <span lang="ko">{c}</span>
          </Button>
        ))}
      </div>
      <div role="status" className="space-y-1">
        {tried !== null && !correct && !shown && <p className="font-bold text-red-700">Not what was said. Listen again and try another.</p>}
        {correct && <p className="font-bold text-green-800">Correct!</p>}
        {shown && !correct && (
          <p className="font-bold text-slate-700">
            The answer is <span lang="ko">{q.answer}</span>.
          </p>
        )}
        {done && (
          <>
            <p className="text-sm">{q.meaningEn}</p>
            <p className="text-sm text-slate-600">{q.explanationEn}</p>
            <p className="text-xs text-slate-500">Text check: {q.textCheck}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {!done && <Button onClick={() => setShown(true)}>Show answer</Button>}
        {done && (
          <Button primary onClick={onNext}>
            Next sentence ›
          </Button>
        )}
      </div>
    </div>
  );
}
