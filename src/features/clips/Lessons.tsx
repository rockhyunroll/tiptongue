import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button, ICONS, PixelIcon } from '../../components/ui';
import { lessonFor, lessonUrl, VIDEO_LESSONS, type LessonQuestion } from '../../data/videoLessons';
import { youtubeId } from '../../domain/clips/clips';
import { emptyBlank, Sentence, Translation } from '../study/Question';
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
  const [index, setIndex] = useState(0);
  // Each sentence plays by itself and stops at its end, so the learner answers right after hearing it.
  // Browsers may block sound before any tap on the page (e.g. opening the link directly); Listen still works then.
  const player = useRangePlayer(seek?.n ?? 0, setPlayerError, () => {
    const q = lesson?.questions[index];
    if (q) player.play(q.start, q.end);
  });

  if (!lesson)
    return (
      <div className="space-y-3">
        <Link to="/clips" className="text-sm font-bold text-slate-600">
          <PixelIcon icon={ICONS.prev} className="size-3.5" /> Shorts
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
        <PixelIcon icon={ICONS.prev} className="size-3.5" /> Shorts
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
      {q ? (
        <LessonCard key={q.id} q={q} position={`${index + 1} / ${lesson.questions.length}`} onPlay={play} onNext={() => {
            const next = lesson.questions[index + 1];
            setIndex(index + 1);
            if (next) play(next.start, next.end);
          }} />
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

/** The study screen's card (sentence with its blank, then the English) and its word cards, for a video sentence. */
function LessonCard({ q, position, onPlay, onNext }: { q: LessonQuestion; position: string; onPlay: (start: number, end: number) => void; onNext: () => void }) {
  const [tried, setTried] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  const correct = tried.includes(q.answer);
  const done = correct || shown;
  const koreanText = q.sentence.replace(q.answer, '{{blank}}');
  return (
    <div data-testid="lesson-question" className="space-y-3">
      <p className="flex justify-between text-sm font-bold text-slate-600">
        <span data-testid="position">{position}</span>
        <span>
          {q.start.toFixed(1)}–{q.end.toFixed(1)}s
        </span>
      </p>
      <div data-testid="lesson-sentence" className={`study-card py-5! ${correct ? 'ok' : ''}`}>
        <Sentence question={{ koreanText }} blank={done ? q.answer : emptyBlank(q.answer, true)} />
        <hr className="my-4 border-t-2 border-dashed border-slate-200" />
        <Translation question={{ englishText: q.meaningEn, targetHighlight: q.answerEn }} highlight />
      </div>
      <Button className="w-full" onClick={() => onPlay(q.start, q.end)}><PixelIcon icon={ICONS.play} className="size-3.5" /> Listen to this sentence</Button>
      {done ? (
        <section role="status" className="sheet">
          <h2 className={`text-xl font-extrabold ${correct ? 'text-[#14804d]' : 'text-orange-700'}`}>{correct ? 'Correct!' : 'Not this time'}</h2>
          {!correct && (
            <p>
              The answer is <b lang="ko">{q.answer}</b>.
            </p>
          )}
          <p className="text-sm text-slate-600">{q.explanationEn}</p>
          <p className="text-xs text-slate-500">Text check: {q.textCheck}</p>
          <Button primary className="min-h-13 w-full" onClick={onNext}>
            Next sentence <PixelIcon icon={ICONS.next} className="size-3.5" />
          </Button>
        </section>
      ) : (
        <>
          {tried.length > 0 && (
            <p role="status" className="rounded-2xl bg-[#ffe3a6] p-3">
              Not what was said. Listen again and try another.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3" role="group" aria-label="Choices">
            {q.choices.map((c) => (
              <Button key={c} className="tile" disabled={tried.includes(c)} onClick={() => setTried([...tried, c])}>
                <span lang="ko">{c}</span>
              </Button>
            ))}
          </div>
          <Button className="w-full" onClick={() => setShown(true)}>
            Show answer
          </Button>
        </>
      )}
    </div>
  );
}
