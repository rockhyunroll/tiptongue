import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { BackLink, Button, SimNotice, ICONS, PixelIcon } from '../../components/ui';
import type { Vocabulary } from '../../data/content-schema';
import type { Level } from '../../data/types';
import { normalize } from '../../domain/grading/grade';
import { study } from '../app-study';
import { ReportProblem } from '../report/ReportProblem';
import { LEVELS } from '../onboarding/Onboarding';
import { Translation } from '../study/Question';
import { speak, useKoreanVoice } from '../study/speech';

type Library = Awaited<ReturnType<typeof study.library>>;

/** The paid plan is a switch in Profile, not an account or a payment (docs/01). */
const SIMULATED = 'The paid plan here is a local simulation: no real account or payment.';

/** Same three states as selection (D-012, D-018): shown counts even when never answered. */
const status = (lib: Library, wordId: string) =>
  lib.states.get(wordId)?.completedAt ? 'Completed' : lib.states.has(wordId) || lib.shown.has(wordId) ? 'In progress' : 'New';
// A list of 100 words all marked New says nothing: the list shows only the other two (D-068).
const listStatus = (lib: Library, wordId: string) => (status(lib, wordId) === 'New' ? '' : status(lib, wordId));

/** Korean by lemma, English by meaning, and romanization where the content has it. */
export const matches = (v: Vocabulary, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    v.lemma.includes(normalize(query)) ||
    v.meaningsEn.some((m) => m.toLowerCase().includes(q)) ||
    Boolean(v.romanization?.toLowerCase().includes(q))
  );
};

function useLibrary() {
  const [lib, setLib] = useState<Library | null>(null);
  const reload = () => study.library().then(setLib);
  useEffect(() => {
    void reload();
  }, []);
  return [lib, reload] as const;
}

/** Paid: saves or unsaves. Free: says it is locked; saved words stay stored (G10, D-019). */
function Star({ lib, wordId, onChange }: { lib: Library; wordId: string; onChange: () => void }) {
  const [error, setError] = useState('');
  const saved = lib.saved.has(wordId);
  if (lib.settings.plan !== 'paid') {
    return <p className="text-sm text-slate-600">{saved ? 'Saved. ' : ''}Saving words is a paid feature. {SIMULATED}</p>;
  }
  return (
    <>
      <Button aria-pressed={saved} onClick={() => study.toggleFavorite(wordId).then(onChange, () => setError('Could not save.'))}>
        <PixelIcon icon={ICONS.star} className={`size-3.5 ${saved ? 'text-primary' : 'text-ink-muted'}`} /> {saved ? 'Saved' : 'Save'}
      </Button>
      <p className="text-sm text-slate-600">{SIMULATED}</p>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function WordRow({ v, lib }: { v: Vocabulary; lib: Library }) {
  return (
    <li>
      <Link to={`/words/${v.wordId}`} className="flex min-h-14 items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2 ring-1 ring-hairline">
        <span>
          <b lang="ko" className="mr-2 font-serif text-lg">{v.lemma}</b> <span className="text-slate-600">{v.meaningsEn.join(', ')}</span>
          {lib.saved.has(v.wordId) && <span aria-label="saved"> <PixelIcon icon={ICONS.star} className="size-3.5 text-primary" /></span>}
        </span>
        <span className="shrink-0 text-sm text-slate-600">{listStatus(lib, v.wordId)}</span>
      </Link>
    </li>
  );
}

export function Words() {
  const [lib] = useLibrary();
  const [level, setLevel] = useState<Level>('beginner');
  const [query, setQuery] = useState('');
  if (!lib) return <p>Loading…</p>;
  // A search looks through every level and course; a level tab lists the basic course only (D-060).
  const list = study.content.vocabulary.filter((v) => (query.trim() ? matches(v, query) : v.level === level && !v.course));
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Words</h1>
      <input
        type="search"
        aria-label="Search words"
        placeholder="Search in Korean or English"
        className="min-h-11 w-full rounded-full bg-white px-4 ring-1 ring-hairline"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!query.trim() && (
        <div role="group" aria-label="Level" className="grid grid-cols-3 gap-1">
          {LEVELS.map(([l, label]) => (
            <Button key={l} className="px-1! text-sm" aria-pressed={level === l} primary={level === l} onClick={() => setLevel(l)}>
              {label}
            </Button>
          ))}
        </div>
      )}
      <ul aria-label="Word list" className="space-y-2">
        {list.map((v) => (
          <WordRow key={v.wordId} v={v} lib={lib} />
        ))}
      </ul>
      {!list.length && <p>No words found.</p>}
      <Link to="/words/saved" className="block underline">
        My saved words
      </Link>
      <Link to="/words/mistakes" className="block underline">
        Mistake notes (paid, preview)
      </Link>
      <Link to="/words/topics" className="block underline">
        Topic lists (preview)
      </Link>
    </div>
  );
}

export function SavedWords() {
  const [lib] = useLibrary();
  if (!lib) return <p>Loading…</p>;
  const list = study.content.vocabulary.filter((v) => lib.saved.has(v.wordId));
  return (
    <div className="space-y-3">
      <BackLink to="/words" label="Words" />
      <h1 className="text-2xl font-bold">My saved words</h1>
      <p className="text-sm text-slate-600">{SIMULATED}</p>
      {lib.settings.plan !== 'paid' ? (
        <p>Saved words are a paid feature.{list.length ? ' Your saved words are kept and come back with the paid plan.' : ''}</p>
      ) : list.length ? (
        <ul aria-label="Saved word list" className="space-y-2">
          {list.map((v) => (
            <WordRow key={v.wordId} v={v} lib={lib} />
          ))}
        </ul>
      ) : (
        <p>No saved words yet. Use Save on a word.</p>
      )}
    </div>
  );
}

export function WordDetail() {
  const { wordId } = useParams();
  const [lib, reload] = useLibrary();
  const hasVoice = useKoreanVoice();
  const v = study.content.vocabulary.find((x) => x.wordId === wordId);
  if (!v) return <p>Word not found.</p>;
  if (!lib) return <p>Loading…</p>;
  const rate = lib.settings.speechRate;
  const examples = study.content.questions.filter((q) => q.wordId === v.wordId);
  // Only what the content has; nothing is filled in (docs/03).
  const extra: [string, string | undefined][] = [
    ['Other meanings', v.otherMeanings?.join(', ')],
    ['Forms', v.inflections?.join(', ')],
    ['Similar words', v.synonyms?.join(', ')],
    ['Opposites', v.antonyms?.join(', ')],
    ['Nuance', v.nuance],
  ];
  return (
    <div className="space-y-3">
      <BackLink to="/words" label="Words" />
      <p className="flex flex-wrap gap-1.5 text-xs font-bold">
        <span className="rounded-md bg-white px-2 py-1 text-ink ring-1 ring-hairline">{LEVELS.find(([l]) => l === v.level)![1]}</span>
        <span className="rounded-md bg-white px-2 py-1 text-ink capitalize ring-1 ring-hairline">{v.pos}</span>
        <span className="rounded-md bg-white px-2 py-1 text-slate-600 ring-1 ring-hairline">{status(lib, v.wordId)}</span>
      </p>
      <div className="study-card text-center">
        {v.romanization && <p className="text-sm text-slate-500">{v.romanization}</p>}
        <h1 className="font-serif text-4xl font-bold" lang="ko">
          {v.lemma}
        </h1>
        <p className="mt-2 text-lg font-bold">{v.meaningsEn.join(', ')}</p>
      </div>
      <dl className="space-y-1">
        {extra
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name}>
              <dt className="inline font-bold">{name}: </dt>
              <dd className="inline">{value}</dd>
            </div>
          ))}
      </dl>
      {hasVoice ? (
        <Button onClick={() => speak(v.lemma, rate)}>Play word</Button>
      ) : (
        <p className="text-sm text-slate-600">No Korean voice on this device.</p>
      )}
      {lib.settings.plan === 'paid' && <Star lib={lib} wordId={v.wordId} onChange={() => void reload()} />}
      <h2 className="font-bold">Examples</h2>
      <ul aria-label="Examples" className="space-y-2">
        {examples.map((q, i) => {
          const sentence = q.koreanText.replace('{{blank}}', q.expectedAnswer);
          const [before, after] = q.koreanText.split('{{blank}}');
          return (
            <li key={q.questionId} className="rounded-2xl bg-white p-4 ring-1 ring-hairline">
              <p lang="ko" className="font-serif text-lg leading-relaxed whitespace-pre-line">
                {before}
                <b className="text-[#14804d]">{q.expectedAnswer}</b>
                {after}
              </p>
              <Translation question={q} highlight />
              {hasVoice && (
                <Button className="mt-2 min-h-11 px-3! text-sm" aria-label={`Play example ${i + 1}`} onClick={() => speak(sentence, rate)}>
                  <PixelIcon icon={ICONS.speaker} /> Play
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {lib.settings.plan !== 'paid' && <Star lib={lib} wordId={v.wordId} onChange={() => void reload()} />}
      <ReportProblem wordId={v.wordId} questionId={null} />
    </div>
  );
}

/** Screen-only previews (docs/01): mistake notes (paid) and topic lists are not built. */
export function WordsPreview({ kind }: { kind: 'mistakes' | 'topics' }) {
  const [title, text] =
    kind === 'mistakes'
      ? ['Mistake notes', 'A list of the words you missed, to study again. A paid feature, not built in this version.']
      : ['Topic lists', 'Words grouped by topic, such as food or travel. Not built in this version.'];
  return (
    <div className="space-y-3">
      <BackLink to="/words" label="Words" />
      <h1 className="text-2xl font-bold">{title}</h1>
      <SimNotice>Preview only: this screen shows a planned feature. Nothing here works yet.</SimNotice>
      <p>{text}</p>
    </div>
  );
}
