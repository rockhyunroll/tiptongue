import { useCallback, useEffect, useRef, useState } from 'react';
import { ReportProblem } from '../report/ReportProblem';
import { Link, useParams } from 'react-router';
import { Button, Mascot, SampleNotice } from '../../components/ui';
import { StaleSessionError } from '../../data/repository';
import type { Draft } from '../../data/study';
import type { HintKind, InputMode, Session, UserSettings } from '../../data/types';
import { MAX_CORRECTIONS } from '../../domain/grading/attempts';
import { availableHints, initials, revealed } from '../../domain/learning/cards';
import { study, growth } from '../app-study';
import { AnswerArea, onScreen } from './AnswerArea';
import { emptyBlank, Sentence, Translation } from './Question';
import { speak, stopSpeech, useKoreanVoice } from './speech';

const MODES: [InputMode, string][] = [
  ['wordCard', 'Words'],
  ['syllableCard', 'Syllables'],
  ['jamoCard', 'Jamo'],
  ['typing', 'Type'],
];
const HINTS: Record<HintKind, string> = {
  meaning: 'Meaning',
  initials: 'Initial consonants',
  syllable: 'Reveal a syllable',
  audio: 'Listen',
  reveal: 'Show answer',
  removeCards: 'Remove wrong cards',
};

type Problem = 'stale' | 'save' | 'limit' | 'missing' | null;

/**
 * A different session id mounts a fresh screen, so nothing of the previous session (state, queued saves,
 * audio) can reach the new one. React would otherwise reuse the component across history moves.
 */
export function StudyPage() {
  const { sessionId } = useParams();
  return <Study key={sessionId} sessionId={sessionId!} />;
}

function Study({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [busy, setBusy] = useState(false);
  const hasVoice = useKoreanVoice();

  // `saved` is the last persisted copy; writes run one after another so revisions stay in order.
  const saved = useRef<Session | null>(null);
  const queue = useRef(Promise.resolve());
  const failed = useRef(false);
  const acting = useRef(false); // grading or continuing: no drafts, no second submit
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Bumped whenever audio is stopped, so a hint saved afterwards does not start playing.
  const audioEpoch = useRef(0);
  const silence = useCallback(() => {
    audioEpoch.current++;
    stopSpeech();
  }, []);

  const enqueue = useCallback((work: () => Promise<void>) => {
    queue.current = queue.current.then(async () => {
      if (failed.current) return;
      try {
        await work();
      } catch (error) {
        console.error(error);
        failed.current = true;
        setProblem(error instanceof StaleSessionError ? 'stale' : 'save');
      }
    });
    return queue.current;
  }, []);

  const show = useCallback(async (next: Session) => {
    saved.current = next;
    // A screen that was left does not present (and charge) the next word; resuming will.
    if (next.status === 'active' && !next.current && alive.current) {
      const presented = await study.present(next);
      if (presented === 'limit') setProblem('limit');
      else saved.current = presented;
    }
    // Removed cards shown in a way not yet on record (e.g. the count setting changed meanwhile): record first.
    saved.current = await study.view(saved.current!);
    setSession(saved.current);
  }, []);

  useEffect(() => {
    void enqueue(async () => {
      setSettings(await study.settings());
      const stored = saved.current ?? (await study.getSession(sessionId));
      if (!stored) setProblem('missing');
      else await show(stored);
    });
  }, [sessionId, enqueue, show]);

  const [steps, setSteps] = useState(0);
  useEffect(() => {
    if (session?.status === 'completed') void growth.steps(sessionId).then(setSteps, console.error);
  }, [session?.status, sessionId]);

  const item = session?.current ?? null;
  const question = item && study.content.questions.find((q) => q.questionId === item.questionId);
  const word = item && study.content.vocabulary.find((v) => v.wordId === item.wordId);
  const finished = item?.attempts.outcome != null;

  // Nothing keeps playing past the screen it belongs to: a new question, a new result, or leaving.
  // Declared before autoplay so the old audio is cancelled first.
  useEffect(() => silence, [item?.questionId, session?.logSeq, session?.current === null, silence]);

  // Autoplay happens only on the result screen; before that, listening is a hint.
  const resultKey = finished && session?.status === 'active' ? `${item!.questionId}:${session!.logSeq}` : null;
  const fullSentence = question?.koreanText.replace('{{blank}}', question.expectedAnswer);
  useEffect(() => {
    if (resultKey && settings?.autoPlayAudio) speak(fullSentence!, settings.speechRate);
  }, [resultKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The word's review date as stored after this answer (docs/11 7: shown on the result screen).
  const [schedule, setSchedule] = useState<string | null>(null);
  useEffect(() => {
    setSchedule(null);
    if (!resultKey) return;
    let current = true;
    void study.reviewOf(sessionId, item!.wordId).then((found) => {
      if (!current || !found?.dueAt) return;
      const date = new Date(found.dueAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
      setSchedule(
        found.review.notAppliedReason === 'notDue'
          ? `Studied before its review date, so the schedule stays: next review ${date}.`
          : `Next review: ${date}.`,
      );
    });
    return () => {
      current = false;
    };
  }, [resultKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const message: Record<Exclude<Problem, null>, string> = {
    stale: 'This session changed in another tab. Reload to continue.',
    save: 'Your progress could not be saved. Nothing after the last save counts. Reload to try again.',
    limit: 'You have used today’s 5 free words.',
    missing: 'Session not found.',
  };
  const act = (work: () => Promise<Session>) => {
    if (acting.current) return;
    silence();
    acting.current = true;
    setBusy(true);
    void enqueue(async () => show(await work())).finally(() => {
      acting.current = false;
      setBusy(false);
    });
  };
  /** The one way to end a session, from the question screen and from the free-limit screen. */
  const endSession = () => {
    const ok = window.confirm(
      'End this session? Your answers and finished words are kept. Unfinished words stay unfinished, ' +
        'earn nothing, and free words already shown still count for the day.',
    );
    if (!ok) return;
    act(async () => {
      const ended = await study.end(saved.current!);
      setProblem(null);
      return ended;
    });
  };

  if (problem) {
    return (
      <div role="alert" className="space-y-4 p-4">
        <p>{message[problem]}</p>
        {problem === 'limit' && saved.current && (
          <Button disabled={busy} onClick={endSession}>
            End session
          </Button>
        )}
        {(problem === 'stale' || problem === 'save') && <Button onClick={() => location.reload()}>Reload</Button>}
        <Link to="/" className="block underline">Back to Home</Link>
      </div>
    );
  }
  if (!session || !settings) return <p className="p-4">Loading…</p>;

  const done = Object.keys(session.completed).length;
  if (session.status === 'abandoned') {
    return (
      <div className="space-y-4 p-6 text-center">
        <h1 className="text-2xl font-bold">Session ended</h1>
        <p>You finished {done} of {session.target} words.</p>
        <Link to="/" className="btn btn-primary block">Back to Home</Link>
      </div>
    );
  }
  if (session.status === 'completed') {
    return (
      <div className="mx-auto max-w-md space-y-4 p-6 text-center">
        <Mascot className="h-36" />
        <h1 className="text-3xl font-bold">Session complete</h1>
        <p>You completed {session.target} {session.target === 1 ? 'word' : 'words'}.</p>
        {steps > 0 && (
          <p data-testid="reward" className="card text-2xl font-bold text-green-800">
            +{steps} {steps === 1 ? 'stair' : 'stairs'} 🎉
          </p>
        )}
        <Link to="/" className="btn btn-primary block">Back to Home</Link>
      </div>
    );
  }
  // A session saved before the word list changed (D-029) cannot be shown, only ended.
  if (item && (!question || !word)) {
    return (
      <div role="alert" className="space-y-4 p-4">
        <p>This session uses words that are no longer in the app. End it to start a new one.</p>
        <Button disabled={busy} onClick={endSession}>
          End session
        </Button>
        <Link to="/" className="block underline">Back to Home</Link>
      </div>
    );
  }
  if (!item || !question || !word) return <p className="p-4">Loading…</p>;

  /** Shows a draft at once and saves it behind the UI, so typing and IME never wait. */
  const draft = (patch: Draft) => {
    if (acting.current) return;
    setSession({ ...session, current: { ...item, ...patch } });
    void enqueue(async () => {
      saved.current = await study.update(saved.current!, patch);
    });
  };
  const submit = (answer: string) => act(() => study.answer(saved.current!, answer));
  /** Applies one setting change on top of whatever is stored now. */
  const prefer = (patch: Partial<UserSettings>) => {
    setSettings({ ...settings, ...patch });
    void enqueue(async () => setSettings(await study.saveSettings(patch)));
  };
  const setMode = (inputMode: InputMode) => {
    if (acting.current || inputMode === item.inputMode) return;
    silence();
    const exposed = onScreen(item, question, word.level, seed);
    const patch: Draft = {
      inputMode,
      input: '',
      tiles: [],
      modesUsed: [...new Set([...item.modesUsed, inputMode])],
      // Once unknown (migrated v1 item), the record stays unknown rather than looking complete.
      switches: item.switches && [...item.switches, { from: item.inputMode, to: inputMode, exposed }],
    };
    if (item.hints.includes('removeCards') && inputMode !== 'typing') {
      // The removed cards in another method can show more: on screen only once on record, like a hint (D-013).
      acting.current = true;
      setBusy(true);
      void enqueue(async () => {
        saved.current = await study.update(saved.current!, patch);
        if (alive.current) setSession(saved.current);
      }).finally(() => {
        acting.current = false;
        setBusy(false);
      });
    } else draft(patch);
    prefer({ inputMode });
  };
  const takeHint = (kind: HintKind) => {
    if (acting.current) return;
    // Every hint reaches the screen (or the speaker) only once it is on record for this very question.
    // Until then the screen is busy, so a second click or a draft cannot slip in between.
    acting.current = true;
    setBusy(true);
    const epoch = audioEpoch.current;
    const { questionId } = item;
    const { logSeq } = session;
    void enqueue(async () => {
      const at = saved.current!;
      if (at.current?.questionId !== questionId || at.logSeq !== logSeq || at.current.attempts.outcome) return;
      saved.current = await study.hint(at, kind);
      if (!alive.current) return;
      setSession(saved.current);
      if (kind === 'audio' && audioEpoch.current === epoch) speak(question.expectedAnswer, settings.speechRate);
    }).finally(() => {
      acting.current = false;
      setBusy(false);
    });
  };

  const attempts = item.attempts.attempts;
  const last = attempts.at(-1);
  const right = last?.verdict === 'correct' || last?.verdict === 'accepted';
  const syllablesShown = item.hints.filter((h) => h === 'syllable').length;
  const seed = `${session.sessionId}:${item.questionId}`;
  const blank = finished ? question.expectedAnswer : emptyBlank(question.expectedAnswer, settings.showSyllableCount);

  return (
    <div className="mx-auto max-w-md space-y-4 p-4" data-question={item.questionId}>
      <header className="flex items-center gap-3">
        <Link to="/" className="flex min-h-11 min-w-11 items-center underline">Pause</Link>
        <progress aria-label="Session progress" className="h-3 flex-1" value={done} max={session.target} />
        <span data-testid="progress">{done}/{session.target}</span>
        <button type="button" disabled={busy} className="min-h-11 text-sm underline" onClick={endSession}>
          End session
        </button>
      </header>
      {study.content.isSample && <SampleNotice />}

      <div className="card space-y-3">
        <Sentence question={question} blank={blank} />
        <Translation question={question} highlight={settings.highlightTarget} />
      </div>

      {finished ? (
        <section aria-live="polite" className="space-y-3">
          <h2 className={`rounded-2xl p-3 text-center text-xl font-bold ${right ? 'bg-green-100 text-green-900' : 'bg-orange-100 text-orange-900'}`}>
            {right ? (item.hints.length ? 'Correct, with a hint' : 'Correct') : 'Not this time'}
          </h2>
          {!right && (
            <p>
              Your answer: <span lang="ko">{last!.answer}</span> · Answer: <b lang="ko">{question.expectedAnswer}</b>
            </p>
          )}
          {!right && <p>{item.feedback}</p>}
          {item.attempts.outcome === 'requeue' && <p>You will see this sentence again at the end.</p>}
          <p>
            <b lang="ko">{word.lemma}</b> · {word.pos} · {word.meaningsEn.join(', ')}
          </p>
          {hasVoice ? (
            <div className="flex gap-2">
              <Button onClick={() => speak(word.lemma, settings.speechRate)}>Play word</Button>
              <Button onClick={() => speak(fullSentence!, settings.speechRate)}>Play sentence</Button>
            </div>
          ) : (
            <p className="text-sm text-slate-600">No Korean voice on this device.</p>
          )}
          <details>
            <summary>More about this word</summary>
            <ul className="mt-2 space-y-2">
              {study.content.questions
                .filter((q) => q.wordId === word.wordId)
                .map((q) => (
                  <li key={q.questionId} className="whitespace-pre-line">
                    <span lang="ko">{q.koreanText.replace('{{blank}}', q.expectedAnswer)}</span>
                    <br />
                    <span className="text-slate-600">{q.englishText}</span>
                  </li>
                ))}
            </ul>
          </details>
          <ReportProblem wordId={word.wordId} questionId={question.questionId} />
          {schedule && (
            <p data-testid="next-review" className="text-sm text-slate-600">
              {schedule}
            </p>
          )}
          <Button
            primary
            className="w-full"
            disabled={busy}
            autoFocus
            // A held-down Enter from submitting must not skip past the feedback.
            onKeyDown={(e) => e.repeat && e.preventDefault()}
            onClick={() => act(() => study.next(saved.current!))}>
            Continue
          </Button>
        </section>
      ) : (
        <>
          {last && (
            <p role="status" className="rounded bg-sky-100 p-2">
              {item.feedback} Tries left: {MAX_CORRECTIONS + 1 - attempts.length}
            </p>
          )}
          <div role="group" aria-label="Input method" className="grid grid-cols-4 gap-1">
            {MODES.map(([mode, label]) => (
              <Button key={mode} disabled={busy} aria-pressed={item.inputMode === mode} primary={item.inputMode === mode} onClick={() => setMode(mode)}>
                {label}
              </Button>
            ))}
          </div>
          <AnswerArea
            key={item.inputMode}
            item={item}
            question={question}
            level={word.level}
            seed={seed}
            showSyllableCount={settings.showSyllableCount}
            useAppKeyboard={settings.useAppKeyboard}
            busy={busy}
            onDraft={draft}
            onSubmit={submit}
            onToggleKeyboard={() => prefer({ useAppKeyboard: !settings.useAppKeyboard })}
          />
          <button type="button" disabled className="min-h-11 text-sm text-slate-500">
            🎤 Voice input (not available)
          </button>
          {settings.showHints && (
            <details className="card py-1">
              <summary>Hints (the word will come back)</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {availableHints(question, item.inputMode, item.hints).map((kind) => (
                  <Button key={kind} disabled={kind === 'audio' && !hasVoice} onClick={() => takeHint(kind)}>
                    {HINTS[kind]}
                  </Button>
                ))}
              </div>
              {!hasVoice && <p className="mt-1 text-sm">Listening needs a Korean voice, which this device does not have.</p>}
            </details>
          )}
          <ul aria-label="Used hints" className="space-y-1">
            {item.hints.includes('meaning') && <li>Meaning: {question.hintData?.meaning}</li>}
            {item.hints.includes('initials') && <li lang="ko">Initials: {initials(question.expectedAnswer)}</li>}
            {syllablesShown > 0 && <li lang="ko">Syllables: {revealed(question.expectedAnswer, syllablesShown)}</li>}
            {item.hints.includes('reveal') && <li lang="ko">Answer: {question.expectedAnswer}</li>}
            {item.hints.includes('audio') && (
              <li>
                <Button disabled={!hasVoice} onClick={() => speak(question.expectedAnswer, settings.speechRate)}>
                  Play again
                </Button>
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}
