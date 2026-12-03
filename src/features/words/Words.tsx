import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, SampleNotice, SimNotice } from '../../components/ui';
import type { Vocabulary } from '../../data/content-schema';
import type { Level } from '../../data/types';
import { normalize } from '../../domain/grading/grade';
import { study } from '../app-study';
import { ReportProblem } from '../report/ReportProblem';
import { LEVELS } from '../onboarding/Onboarding';
import { speak, useKoreanVoice } from '../study/speech';

type Library = Awaited<ReturnType<typeof study.library>>;

/** The paid plan is a switch in Profile, not an account or a payment (docs/01). */
const SIMULATED = 'The paid plan here is a local simulation: no real account or payment.';

/** Same three states as selection (D-012, D-018): shown counts even when never answered. */
const status = (lib: Library, wordId: string) =>
  lib.states.get(wordId)?.completedAt ? 'Completed' : lib.states.has(wordId) || lib.shown.has(wordId) ? 'In progress' : 'New';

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
        {saved ? '★ Saved' : '☆ Save'}
      </Button>
      <p className="text-sm text-slate-600">{SIMULATED}</p>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function WordRow({ v, lib }: { v: Vocabulary; lib: Library }) {
  return (
    <li>
      <Link to={`/words/${v.wordId}`} className="flex min-h-11 items-center justify-between gap-2 border-b py-2">
        <span>
          <b lang="ko">{v.lemma}</b> {v.meaningsEn.join(', ')}
          {lib.saved.has(v.wordId) && <span aria-label="saved"> ★</span>}
        </span>
        <span className="shrink-0 text-sm text-slate-600">{status(lib, v.wordId)}</span>
      </Link>
    </li>
  );
}

export function Words() {
  const [lib] = useLibrary();
  const [level, setLevel] = useState<Level>('beginner');
  const [query, setQuery] = useState('');
  if (!lib) return <p>Loading…</p>;
  // A search looks through every level.
  const list = study.content.vocabulary.filter((v) => (query.trim() ? matches(v, query) : v.level === level));
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Words</h1>
      {study.content.isSample && <SampleNotice />}
      <input
        type="search"
        aria-label="Search words"
        placeholder="Search in Korean or English"
        className="min-h-11 w-full rounded-lg border border-slate-400 px-3"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!query.trim() && (
        <div role="group" aria-label="Level" className="grid grid-cols-3 gap-1">
          {LEVELS.map(([l, label]) => (
            <Button key={l} aria-pressed={level === l} primary={level === l} onClick={() => setLevel(l)}>
              {label}
            </Button>
          ))}
        </div>
      )}
      <ul aria-label="Word list">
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
      <h1 className="text-2xl font-bold">My saved words</h1>
      <p className="text-sm text-slate-600">{SIMULATED}</p>
      {lib.settings.plan !== 'paid' ? (
        <p>Saved words are a paid feature.{list.length ? ' Your saved words are kept and come back with the paid plan.' : ''}</p>
      ) : list.length ? (
        <ul aria-label="Saved word list">
          {list.map((v) => (
            <WordRow key={v.wordId} v={v} lib={lib} />
          ))}
        </ul>
      ) : (
        <p>No saved words yet. Use ☆ Save on a word.</p>
      )}
      <Link to="/words" className="block underline">
        Back to Words
      </Link>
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
    ['Romanization', v.romanization],
    ['Other meanings', v.otherMeanings?.join(', ')],
    ['Forms', v.inflections?.join(', ')],
    ['Similar words', v.synonyms?.join(', ')],
    ['Opposites', v.antonyms?.join(', ')],
    ['Nuance', v.nuance],
  ];
  return (
    <div className="space-y-3">
      <h1 className="text-3xl font-bold" lang="ko">
        {v.lemma}
      </h1>
      {study.content.isSample && <SampleNotice />}
      <p>
        {v.pos} · {v.meaningsEn.join(', ')} · {LEVELS.find(([l]) => l === v.level)![1]} · {status(lib, v.wordId)}
      </p>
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
      <Star lib={lib} wordId={v.wordId} onChange={() => void reload()} />
      <h2 className="font-bold">Examples</h2>
      <ul aria-label="Examples" className="space-y-3">
        {examples.map((q) => {
          const sentence = q.koreanText.replace('{{blank}}', q.expectedAnswer);
          return (
            <li key={q.questionId} className="whitespace-pre-line">
              <span lang="ko">{sentence}</span>
              <br />
              <span className="text-slate-600">{q.englishText}</span>
              {hasVoice && (
                <Button className="mt-1 block" aria-label={`Play example ${examples.indexOf(q) + 1}`} onClick={() => speak(sentence, rate)}>
                  Play
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ReportProblem wordId={v.wordId} questionId={null} />
      <Link to="/words" className="block underline">
        Back to Words
      </Link>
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
      <h1 className="text-2xl font-bold">{title}</h1>
      <SimNotice>Preview only: this screen shows a planned feature. Nothing here works yet.</SimNotice>
      <p>{text}</p>
      <Link to="/words" className="block underline">
        Back to Words
      </Link>
    </div>
  );
}
