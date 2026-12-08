import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Mascot, SampleNotice, SimNotice } from '../../components/ui';
import type { Draft } from '../../data/study';
import type { Diagnosis, InputMode, ItemState, Level, UserSettings } from '../../data/types';
import { newAttempts } from '../../domain/grading/attempts';
import { grade } from '../../domain/grading/grade';
import { FREE_DAILY_WORDS } from '../../domain/learning/usage';
import { PER_STAGE, stages } from '../../domain/onboarding/diagnosis';
import { onboarding, study } from '../app-study';
import { AnswerArea } from '../study/AnswerArea';
import { Sentence, Translation } from '../study/Question';

// Setup (docs/12 6): welcome → level (choose or check) → input methods → daily goal → Home.
// Nothing here writes study records; only settings and level checks are saved.

export const LEVELS: [Level, string][] = [
  ['beginner', 'Beginner'],
  ['intermediate', 'Intermediate'],
  ['advanced', 'Advanced'],
];
const MODES: [InputMode, string][] = [
  ['wordCard', 'Word cards'],
  ['syllableCard', 'Syllable cards'],
  ['jamoCard', 'Jamo cards'],
  ['typing', 'Typing'],
];
export const goalOptions = (plan: UserSettings['plan']) =>
  plan === 'free' ? Array.from({ length: FREE_DAILY_WORDS }, (_, i) => i + 1) : [1, 2, 3, 4, 5, 10, 15, 20];

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md space-y-4 p-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      {study.content.isSample && <SampleNotice />}
      {children}
    </div>
  );
}

/** Landing screen. The sign-in buttons are simulated (D-030): no account, no request, no input. */
export function Welcome() {
  const [provider, setProvider] = useState('');
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-4 p-6 text-center">
      <Mascot className="h-40" />
      <h1 className="text-4xl font-bold text-green-800">Korvoca</h1>
      <p className="text-lg">
        Climb the stairs,
        <br />
        one Korean word at a time.
      </p>
      <p className="text-sm text-slate-600">Learn words inside real sentences, and review them before you forget.</p>
      {provider ? (
        <>
          <SimNotice>Simulated {provider} sign-in: no account is created and nothing is sent.</SimNotice>
          <Link to="/welcome/level" className="btn btn-primary block">
            Continue
          </Link>
          <Button onClick={() => setProvider('')}>Back</Button>
        </>
      ) : (
        <>
          <Button className="w-full" onClick={() => setProvider('Apple')}>
            Continue with Apple
          </Button>
          <Button className="w-full" onClick={() => setProvider('Google')}>
            Continue with Google
          </Button>
          <Link to="/welcome/level" className="btn btn-primary block">
            Start without account
          </Link>
          <p className="text-xs text-slate-600">Apple and Google sign-in are simulated. Progress stays in this browser.</p>
        </>
      )}
      {study.content.isSample && <SampleNotice />}
    </div>
  );
}

export function ChooseLevel() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const choose = (level: Level) =>
    onboarding.chooseLevel(level).then(() => navigate('/welcome/input'), () => setError('Could not save. Try again.'));
  return (
    <Page title="Your level">
      <p>Choose where to start. You can change it any time in Profile.</p>
      {LEVELS.map(([level, label]) => (
        <Button key={level} className="w-full" onClick={() => choose(level)}>
          {label}
        </Button>
      ))}
      {onboarding.available && (
        <Link to="/welcome/check" className="block underline">
          Not sure? Take a level check
        </Link>
      )}
      {error && <p role="alert">{error}</p>}
    </Page>
  );
}

/** The level check. No hints, no second try, and no right/wrong shown per question (docs/12 4). */
export function LevelCheck() {
  const navigate = useNavigate();
  const [d, setD] = useState<Diagnosis | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    study.settings().then(setSettings);
    onboarding.start().then(setD, () => setError('The level check is not available.'));
  }, []);

  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    work()
      .catch(() => setError('Could not save. Reload to continue where you left off.'))
      .finally(() => setBusy(false));
  };
  const after = () => navigate(settings?.onboardingDone ? '/' : '/welcome/input');

  if (error) {
    return (
      <Page title="Level check">
        <p role="alert">{error}</p>
        <Link to="/" className="block underline">Back to Home</Link>
      </Page>
    );
  }
  if (!d || !settings) return <p className="p-4">Loading…</p>;
  const sampleNote = d.mode === 'sample' && (
    <p className="rounded bg-amber-100 p-2 text-sm">
      Development check on unreviewed draft words. It does not recommend a level.
    </p>
  );

  if (d.status !== 'active') {
    return (
      <Page title="Level check finished">
        {sampleNote}
        <ul aria-label="Scores">
          {stages(d.items).map((s, i) => (
            <li key={i}>
              Part {i + 1} ({LEVELS.find(([l]) => l === s.level)![1]}): {s.correct}/{s.count}
            </li>
          ))}
        </ul>
        {d.mode === 'sample' ? (
          <>
            <p>Development check only: no level is suggested or applied.</p>
            <Link to={settings.onboardingDone ? '/profile' : '/welcome/level'} className="block rounded-lg bg-slate-900 py-3 text-center text-white">
              Choose your level yourself
            </Link>
          </>
        ) : (
          <>
            {d.result ? (
              <p>
                Suggested level: <b>{LEVELS.find(([l]) => l === d.result)![1]}</b>
              </p>
            ) : (
              <p>No level is suggested. Choose one yourself.</p>
            )}
            {LEVELS.map(([level, label]) => (
              <Button key={level} primary={level === d.result} className="w-full" disabled={busy} onClick={() => run(() => onboarding.chooseLevel(level, d).then(after))}>
                Use {label}
              </Button>
            ))}
          </>
        )}
        <p className="text-sm text-slate-600">This is not an official TOPIK grade.</p>
        <p className="text-sm text-slate-600">After setup, the Words tab lists every word by level.</p>
      </Page>
    );
  }

  const shown = onboarding.question(d)!;
  const answer = (choice: string | null) => run(async () => setD(await onboarding.answer(d, choice)));
  return (
    <Page title="Level check">
      {sampleNote}
      <p>
        Question {d.items.length + 1} of {onboarding.total(d)} · part {Math.floor(d.items.length / PER_STAGE) + 1}
      </p>
      <Sentence question={shown.question} blank="    " />
      <Translation question={shown.question} highlight={false} />
      <div className="grid grid-cols-2 gap-2">
        {shown.choices.map((choice) => (
          <Button key={choice} className="text-lg" disabled={busy} onClick={() => answer(choice)}>
            <span lang="ko">{choice}</span>
          </Button>
        ))}
      </div>
      <Button className="w-full" disabled={busy} onClick={() => answer(null)}>
        I don’t know
      </Button>
      <Button
        className="w-full"
        disabled={busy}
        onClick={() => run(() => onboarding.quit(d).then(() => navigate(settings.onboardingDone ? '/' : '/welcome/level')))}>
        Stop the check
      </Button>
    </Page>
  );
}

const trialItem = (inputMode: InputMode): ItemState => ({
  wordId: 'trial',
  questionId: study.content.trial.questionId,
  inputMode,
  modesUsed: [inputMode],
  input: '',
  tiles: [],
  hints: [],
  switches: [],
  attempts: newAttempts(),
  feedback: null,
});

/** Try every input method on a practice sentence outside the study list. Nothing is recorded. */
export function InputTrial() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [item, setItem] = useState(() => trialItem('syllableCard'));
  const [result, setResult] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    study.settings().then(setSettings);
  }, []);
  if (!settings) return <p className="p-4">Loading…</p>;

  const q = study.content.trial;
  // Syllable cards and typing are the core methods (docs/02); typing suits learners past beginner.
  const suggested: InputMode = settings.level === 'beginner' ? 'syllableCard' : 'typing';
  const label = (mode: InputMode) => MODES.find(([m]) => m === mode)![1];
  const tryMode = (mode: InputMode) => {
    setItem(trialItem(mode));
    setResult(null);
  };
  const use = () =>
    study.saveSettings({ inputMode: item.inputMode }).then(() => navigate('/welcome/goal'), () => setError('Could not save. Try again.'));

  return (
    <Page title="How do you want to answer?">
      <p>Try each way on a practice sentence. Syllable cards and typing are the main ones.</p>
      <p>
        Suggested for your level: <b>{label(suggested)}</b>
      </p>
      <div role="group" aria-label="Input method" className="grid grid-cols-2 gap-1">
        {MODES.map(([mode, text]) => (
          <Button key={mode} aria-pressed={item.inputMode === mode} primary={item.inputMode === mode} onClick={() => tryMode(mode)}>
            {text}
          </Button>
        ))}
      </div>
      <Sentence question={q} blank={result ? q.expectedAnswer : '    '} />
      <Translation question={q} highlight={settings.highlightTarget} />
      {result === null ? (
        <AnswerArea
          key={item.inputMode}
          item={item}
          question={q}
          level="beginner"
          seed="trial"
          showSyllableCount={settings.showSyllableCount}
          useAppKeyboard={settings.useAppKeyboard}
          busy={false}
          onDraft={(patch: Draft) => setItem((x) => ({ ...x, ...patch }))}
          onSubmit={(text) => {
            const verdict = grade(text, q, item.inputMode).verdict;
            setResult(verdict === 'correct' || verdict === 'accepted');
          }}
          onToggleKeyboard={() => {
            const useAppKeyboard = !settings.useAppKeyboard;
            setSettings({ ...settings, useAppKeyboard });
            void study.saveSettings({ useAppKeyboard });
          }}
        />
      ) : (
        <div role="status" className="space-y-2">
          <p className="font-bold">{result ? 'Correct' : `Not quite. The answer is ${q.expectedAnswer}.`}</p>
          <Button onClick={() => tryMode(item.inputMode)}>Try again</Button>
        </div>
      )}
      <Button primary className="w-full" onClick={use}>
        Use {label(item.inputMode)}
      </Button>
      <p className="text-sm text-slate-600">You can switch methods during any question, and change the default in Profile.</p>
      {error && <p role="alert">{error}</p>}
    </Page>
  );
}

export function DailyGoal() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [goal, setGoal] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    study.settings().then((s) => {
      setSettings(s);
      setGoal(s.dailyGoal);
    });
  }, []);
  if (!settings) return <p className="p-4">Loading…</p>;
  const finish = async () => {
    try {
      await study.saveSettings({ dailyGoal: goal });
      await onboarding.finish();
      navigate('/', { replace: true });
    } catch {
      setError('Could not save. Try again.');
    }
  };
  return (
    <Page title="Daily goal">
      <p>How many words a day? New words and reviews count together.</p>
      {settings.plan === 'free' && <p className="text-sm text-slate-600">The free plan allows up to {FREE_DAILY_WORDS} words a day.</p>}
      <div role="group" aria-label="Words per day" className="grid grid-cols-5 gap-1">
        {goalOptions(settings.plan).map((n) => (
          <Button key={n} aria-pressed={goal === n} primary={goal === n} onClick={() => setGoal(n)}>
            {n}
          </Button>
        ))}
      </div>
      <Button primary className="w-full" onClick={finish}>
        Start learning
      </Button>
      {error && <p role="alert">{error}</p>}
    </Page>
  );
}
