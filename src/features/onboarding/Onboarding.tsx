import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Mascot, SimNotice } from '../../components/ui';
import type { Draft } from '../../data/study';
import type { InputMode, ItemState, Level, UserSettings } from '../../data/types';
import { newAttempts } from '../../domain/grading/attempts';
import { grade } from '../../domain/grading/grade';
import { FREE_DAILY_WORDS } from '../../domain/learning/usage';
import { onboarding, study } from '../app-study';
import { AnswerArea } from '../study/AnswerArea';
import { ModeTabs } from '../study/ModeTabs';
import { Sentence, Translation } from '../study/Question';

// Setup (docs/12 6): welcome → level → input methods → daily goal → Home.
// Nothing here writes study records; only settings are saved.

export const LEVELS: [Level, string][] = [
  ['beginner', 'Beginner'],
  ['intermediate', 'Intermediate'],
  ['advanced', 'Advanced'],
];
/** What each level assumes, in the learner's words (D-032). The example is a sentence from that level. */
export const LEVEL_INFO: Record<Level, { can: string[]; example: string }> = {
  beginner: { can: ['I can read Hangul slowly', 'I know greetings and a few basic words'], example: '저 사람은 우리 반 선생님이에요.' },
  intermediate: { can: ['I know basic Korean', 'I can talk about daily life'], example: '조선 시대에는 사람들이 한복을 매일 입었어요.' },
  advanced: { can: ['I can follow news and work or school topics', 'I want more precise words'], example: '이 조직은 다섯 개의 부서로 이루어져 있어요.' },
};
export const goalOptions = (plan: UserSettings['plan']) =>
  plan === 'free' ? Array.from({ length: FREE_DAILY_WORDS }, (_, i) => i + 1) : [1, 2, 3, 4, 5, 10, 15, 20];

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md space-y-4 p-4">
      <h1 className="text-2xl font-bold">{title}</h1>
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
    </div>
  );
}

export function ChooseLevel() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const choose = (level: Level) =>
    onboarding.chooseLevel(level).then(() => navigate('/welcome/input'), () => setError('Could not save. Try again.'));
  return (
    <Page title="How much Korean do you know?">
      {LEVELS.map(([level, label]) => (
        <Button key={level} aria-labelledby={`${level}-name`} aria-describedby={`${level}-about`} className="w-full rounded-3xl! p-4! text-left" onClick={() => choose(level)}>
          <span id={`${level}-name`} className="block text-lg text-green-800">{label}</span>
          <span id={`${level}-about`} className="block font-normal">
            {LEVEL_INFO[level].can.map((line) => (
              <span key={line} className="block text-sm">✓ {line}</span>
            ))}
            <span lang="ko" className="mt-1 block text-sm text-slate-500">e.g. {LEVEL_INFO[level].example}</span>
          </span>
        </Button>
      ))}
      <p className="text-sm text-slate-600">You can change this any time in Profile.</p>
      {error && <p role="alert">{error}</p>}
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
  const label = (mode: InputMode) => (mode === 'wordCard' ? 'Word cards' : mode === 'typing' ? 'Typing' : 'Build cards');
  const tryMode = (mode: InputMode) => {
    setItem(trialItem(mode));
    setResult(null);
  };
  const use = () =>
    study.saveSettings({ inputMode: item.inputMode }).then(() => navigate('/welcome/goal'), () => setError('Could not save. Try again.'));

  return (
    <Page title="How do you want to answer?">
      <p>Try each way on a practice sentence. Building cards and typing are the main ones.</p>
      <p>
        Suggested for your level: <b>{label(suggested)}</b>
      </p>
      <ModeTabs value={item.inputMode} labels={['Word cards', 'Build cards', 'Typing']} onChange={tryMode} />
      <div className={`study-card ${result ? 'ok' : ''}`}>
        <Sentence question={q} blank={result ? q.expectedAnswer : '    '} />
        <hr className="my-3 border-t-2 border-dashed border-slate-200" />
        <Translation question={q} highlight={settings.highlightTarget} />
      </div>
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
