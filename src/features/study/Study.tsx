import { useCallback, useEffect, useRef, useState } from 'react';
import { ReportProblem } from '../report/ReportProblem';
import { Link, useParams } from 'react-router';
import { Button, Mascot, ICONS, PixelIcon } from '../../components/ui';
import { StaleSessionError } from '../../data/repository';
import type { Draft } from '../../data/study';
import type { HintKind, InputMode, Session, UserSettings } from '../../data/types';
import { MAX_CORRECTIONS } from '../../domain/grading/attempts';
import { hintFor, initials, revealed } from '../../domain/learning/cards';
import { localDate } from '../../domain/learning/usage';
import { study, growth } from '../app-study';
import { AnswerArea, entryFor, onScreen } from './AnswerArea';
import { ModeTabs } from './ModeTabs';
import { OriginalClip } from './OriginalClip';
import { emptyBlank, Sentence, Translation } from './Question';
import { speak, stopSpeech, useKoreanVoice } from './speech';

type Problem = 'stale' | 'save' | 'limit' | 'missing' | null;

/**
 * A different session id mounts a fresh screen, so nothing of the previous session (state, queued saves,
 * audio) can reach the new one. React would otherwise reuse the component across history moves.
 */
// A mini lesson's title (D-065): the course and the lesson's number, never the Korean expression it asks for.
const COURSES = { fanLesson: ['K-pop Fan Korean', 'kpop-fan'], mzLesson: ['MZ Korean', 'mz'] } as const;
function lessonTitle(type: Session['type'], wordId: string) {
  if (type !== 'fanLesson' && type !== 'mzLesson') return null;
  const [name, course] = COURSES[type];
  const n = study.content.vocabulary.filter((v) => v.course === course).findIndex((v) => v.wordId === wordId) + 1;
  return n ? `${name} · Lesson ${n}` : name;
}

/** Once the on-screen keyboard is open, puts the sentence at the top of what is still visible (D-063). */
function keepInView(el: HTMLElement | null) {
  const go = () => el?.scrollIntoView({ block: 'start' });
  // The keyboard takes a moment to open; the visible area resizes when it does.
  window.visualViewport?.addEventListener('resize', go, { once: true });
  setTimeout(go, 400);
}

export function StudyPage() {
  const { sessionId } = useParams();
  // Opened from a scrolled list (the Lessons screen): start at the top, as a new screen does.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [sessionId]);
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
  const card = useRef<HTMLDivElement>(null);
  const acting = useRef(false); // grading or continuing: no drafts, no second submit
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // The answer shown in grey by "Show answer"; any further input takes it away (D-036).
  const [peek, setPeek] = useState(false);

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
  useEffect(() => stopSpeech, [item?.questionId, session?.logSeq, session?.current === null]);

  // Autoplay happens only on the result screen.
  const resultKey = finished && session?.status === 'active' ? `${item!.questionId}:${session!.logSeq}` : null;
  const fullSentence = question?.koreanText.replace('{{blank}}', question.expectedAnswer);
  useEffect(() => {
    if (resultKey && settings?.autoPlayAudio) speak(fullSentence!, settings.speechRate);
  }, [resultKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The word's review date as stored after this answer (docs/11 7), shown as a badge on the card (D-033).
  const [schedule, setSchedule] = useState<{ badge: string; early: boolean } | null>(null);
  useEffect(() => {
    setSchedule(null);
    if (!resultKey) return;
    let current = true;
    void study.reviewOf(sessionId, item!.wordId).then((found) => {
      if (!current || !found?.dueAt) return;
      const days = Math.round((Date.parse(localDate(new Date(found.dueAt))) - Date.parse(localDate(new Date()))) / 86_400_000);
      setSchedule({
        badge: days <= 0 ? 'Review today' : days === 1 ? 'Review tomorrow' : `Review in ${days} days`,
        early: found.review.notAppliedReason === 'notDue',
      });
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
    stopSpeech();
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
        <Link to="/" className="btn btn-plain block text-center">Back to Home</Link>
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
      <div className="study-bg min-h-dvh">
        <div className="mx-auto flex min-h-[inherit] max-w-md flex-col justify-center gap-5 p-6 text-center">
          <Mascot className="h-36" />
          <h1 className="text-3xl font-extrabold">Session complete</h1>
          <div className="study-card space-y-1">
            {steps > 0 && (
              <p data-testid="reward" className="text-4xl font-extrabold text-primary">
                +{steps} {steps === 1 ? 'stair' : 'stairs'}
              </p>
            )}
            <p className="text-slate-600">
              You completed {session.target} {session.type === 'fanLesson' || session.type === 'mzLesson' || session.type === 'videoLesson' ? 'expression' : 'word'}
              {session.target === 1 ? '' : 's'}.
            </p>
          </div>
          <Link to="/" className="btn btn-primary block">Back to Home</Link>
        </div>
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
        <Link to="/" className="btn btn-plain block text-center">Back to Home</Link>
      </div>
    );
  }
  if (!item || !question || !word) return <p className="p-4">Loading…</p>;

  /** Shows a draft at once and saves it behind the UI, so typing and IME never wait. */
  const draft = (patch: Draft) => {
    if (acting.current) return;
    setPeek(false);
    setSession({ ...session, current: { ...item, ...patch } });
    void enqueue(async () => {
      saved.current = await study.update(saved.current!, patch);
    });
  };
  const submit = (answer: string) => {
    setPeek(false);
    act(() => study.answer(saved.current!, answer));
  };
  /** Applies one setting change on top of whatever is stored now. */
  const prefer = (patch: Partial<UserSettings>) => {
    setSettings({ ...settings, ...patch });
    void enqueue(async () => setSettings(await study.saveSettings(patch)));
  };
  const setMode = (inputMode: InputMode) => {
    if (acting.current || inputMode === item.inputMode) return;
    stopSpeech();
    setPeek(false);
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
  const takeHint = (kinds: HintKind[]) => {
    if (acting.current) return;
    // A hint reaches the screen only once it is on record for this very question (D-013).
    // Until then the screen is busy, so a second click or a draft cannot slip in between.
    acting.current = true;
    setBusy(true);
    const { questionId } = item;
    const { logSeq } = session;
    void enqueue(async () => {
      const at = saved.current!;
      if (at.current?.questionId !== questionId || at.logSeq !== logSeq || at.current.attempts.outcome) return;
      for (const kind of kinds) saved.current = await study.hint(saved.current!, kind);
      if (!alive.current) return;
      setSession(saved.current);
      if (kinds.includes('reveal')) setPeek(true);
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
  const answer = question.expectedAnswer;
  // The clue stays in the blank; the full answer is there only while peeking.
  const blank =
    finished || peek
      ? answer
      : syllablesShown
        ? revealed(answer, syllablesShown)
        : item.hints.includes('initials')
          ? initials(answer)
          : emptyBlank(answer, settings.showSyllableCount);
  // Video lesson (D-063): one screen from listening to submitting. The keyboard opens on a tap, not by itself,
  // and once open the sentence, the answer and Check are kept in view; the video may scroll away.
  const compact = session.type === 'videoLesson';
  const baseEntry = finished
    ? undefined
    : entryFor({ item, question, level: word.level, seed, useAppKeyboard: settings.useAppKeyboard, busy, onDraft: draft, onSubmit: submit });
  const entry =
    compact && baseEntry?.kind === 'typing'
      ? { ...baseEntry, autoFocus: false, onFocus: () => keepInView(card.current) }
      : baseEntry;
  const showAnswer = () => (item.hints.includes('reveal') ? setPeek(true) : takeHint(['reveal']));

  return (
    <div className="study-bg min-h-dvh">
      <div
        className={`mx-auto flex min-h-[inherit] max-w-md flex-col ${compact ? 'gap-2 px-4 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]' : 'gap-4 p-4'}`}
        data-question={item.questionId}>
        <header className="flex items-start justify-between gap-3 text-slate-600">
          <Link to="/" aria-label="Pause" className="flex size-11 items-center justify-center"><PixelIcon icon={ICONS.close} className="size-3.5" /></Link>
          <div className="flex min-w-0 flex-col items-center gap-0.5">
            <span data-testid="progress" className="mt-2 rounded-full bg-white px-4 py-1 text-sm font-bold text-ink ring-1 ring-hairline">
              {done}/{session.target}
            </span>
            {/* The video lesson's title sits in the header to leave room for the video and the answer (D-063). */}
            {compact && (
              <p data-testid="lesson-title" className="text-center text-xs font-bold text-slate-600">
                Korean on the road · V’s Drive Vlog
                {item.practice && <span className="block font-semibold">Now use it in a new situation (practice)</span>}
              </p>
            )}
          </div>
          <progress aria-label="Session progress" className="sr-only" value={done} max={session.target} />
          <details className="relative">
            <summary aria-label="Session menu" className="flex size-11 list-none items-center justify-center p-0!"><PixelIcon icon={ICONS.more} className="size-[21px]" /></summary>
            <div className="absolute right-0 z-10 w-56 space-y-2 rounded-2xl bg-white p-3 ring-1 ring-hairline">
              <Button className="w-full" disabled={busy} onClick={endSession}>
                End session
              </Button>
              <button type="button" disabled className="min-h-11 w-full text-sm text-slate-500">
                <PixelIcon icon={ICONS.mic} /> Voice input (not available)
              </button>
            </div>
          </details>
        </header>
        {lessonTitle(session.type, item.wordId) && (
          <p data-testid="lesson-title" className="-mt-2 text-center text-sm font-bold text-slate-600">
            {lessonTitle(session.type, item.wordId)}
            {item.practice && <span className="block text-xs font-semibold">Now use it in a new situation (practice)</span>}
          </p>
        )}

        {question.clip && <OriginalClip key={question.questionId} clip={question.clip} />}

        <div ref={card} className={`study-card ${compact ? 'scroll-mt-2 py-3!' : 'my-auto py-5!'} ${finished && right ? 'ok' : ''}`}>
          {/* A missed or hinted word comes back in this session; its long-term date is not the news here. */}
          {finished && !item.practice && (item.attempts.outcome === 'requeue' || schedule) && (
            <p data-testid="next-review" className="review-badge">
              {item.attempts.outcome === 'requeue' ? 'Again in this session' : schedule!.badge}
            </p>
          )}
          <Sentence question={question} blank={blank} peek={!finished && peek} entry={entry} />
          <hr className={`${compact ? 'my-2' : 'my-4'} border-t-2 border-dashed border-slate-200`} />
          <Translation question={question} highlight={settings.highlightTarget} />
        </div>

        {finished ? (
          <section aria-live="polite" className="sheet">
            <h2 className={`text-xl font-extrabold ${right ? 'text-[#14804d]' : 'text-orange-700'}`}>
              {right ? (item.hints.length ? 'Correct, with a hint' : 'Correct') : 'Not this time'}
            </h2>
            {!right && (
              <p>
                Your answer: <span lang="ko">{last!.answer}</span> · Answer: <b lang="ko">{question.expectedAnswer}</b>
              </p>
            )}
            {!right && <p>{item.feedback}</p>}
            {item.attempts.outcome === 'requeue' && <p>You will see this sentence again at the end.</p>}
            {item.practice && <p className="text-sm text-slate-600">Practice: this answer does not change the review date.</p>}
            {!item.practice && schedule?.early && <p className="text-sm text-slate-600">Studied before its review date, so the date stays.</p>}
            <p>
              <b lang="ko" className="font-serif">{word.lemma}</b> · {word.pos} · {word.meaningsEn.join(', ')}
            </p>
            {word.nuance && (
              <p data-testid="usage-note" className="text-sm text-slate-700">
                <b>When to use it:</b> {word.nuance}
              </p>
            )}
            {hasVoice ? (
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => speak(word.lemma, settings.speechRate)}>Play word</Button>
                <Button onClick={() => speak(fullSentence!, settings.speechRate)}>Play sentence</Button>
              </div>
            ) : (
              <p className="text-sm text-slate-600">No Korean voice on this device.</p>
            )}
            <details hidden={session.type === 'videoLesson'}>
              <summary>More about this word</summary>
              <ul className="mt-2 space-y-2">
                {study.content.questions
                  .filter((q) => q.wordId === word.wordId)
                  .map((q) => (
                    <li key={q.questionId} className="whitespace-pre-line">
                      <span lang="ko" className="font-serif">{q.koreanText.replace('{{blank}}', q.expectedAnswer)}</span>
                      <br />
                      <span className="text-slate-600">{q.englishText}</span>
                    </li>
                  ))}
              </ul>
            </details>
            <ReportProblem wordId={word.wordId} questionId={question.questionId} />
            <Button
              primary
              className="min-h-13 w-full"
              disabled={busy}
              autoFocus
              // A held-down Enter from submitting must not skip past the feedback.
              onKeyDown={(e) => e.repeat && e.preventDefault()}
              onClick={() => act(() => study.next(saved.current!))}>
              Continue
            </Button>
          </section>
        ) : (
          // In a video lesson the method choice sits right under the sentence, then the answer, then Hint.
          <div className={compact ? 'flex flex-col gap-3' : 'mt-auto space-y-3'}>
            {last && (
              <p role="status" className="rounded-2xl bg-[#ffe3a6] p-3">
                {item.feedback} Tries left: {MAX_CORRECTIONS + 1 - attempts.length}
              </p>
            )}
            {/* The blank shows these; the list says them to screen readers. */}
            <ul aria-label="Used hints" aria-live="polite" className="sr-only">
              {item.hints.includes('initials') && <li lang="ko">Initials: {initials(answer)}</li>}
              {syllablesShown > 0 && <li lang="ko">Syllables: {revealed(answer, syllablesShown)}</li>}
              {peek && <li lang="ko">Answer: {answer}</li>}
            </ul>
            {settings.showHints && (
              <div className={`text-center ${compact ? 'order-last' : ''}`}>
                <Button
                  className="text-sm text-slate-600"
                  disabled={busy}
                  onClick={() => (item.hints.length ? showAnswer() : takeHint(hintFor(question, item.inputMode)))}>
                  {item.hints.length ? 'Show answer' : 'Hint'}
                </Button>
              </div>
            )}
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
            <div className={compact ? 'order-first' : ''}>
              <ModeTabs value={item.inputMode} labels={['Words', 'Build', 'Type']} disabled={busy} onChange={setMode} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
