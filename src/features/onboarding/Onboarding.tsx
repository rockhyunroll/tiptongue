import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Mascot, ProviderButton, SimNotice, type Provider, ICONS, PixelIcon } from '../../components/ui';
import type { Draft } from '../../data/study';
import type { InputMode, ItemState, Level, UserSettings } from '../../data/types';
import { newAttempts } from '../../domain/grading/attempts';
import { grade } from '../../domain/grading/grade';
import { FREE_DAILY_WORDS } from '../../domain/learning/usage';
import { onboarding, study } from '../app-study';
import { AnswerArea, entryFor } from '../study/AnswerArea';
import { ModeTabs } from '../study/ModeTabs';
import { Sentence, Translation } from '../study/Question';
import logo from '../../assets/tiptongue-logo-light-bg.svg';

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
/** Daily goal in steps of 5 (D-040). Free is fixed at the free limit; members step with − and +. */
export const GOAL_STEPS = [5, 10, 15, 20, 25];

export function GoalPicker({ plan, value, onChange }: { plan: UserSettings['plan']; value: number; onChange: (n: number) => void }) {
  if (plan === 'free') return <p className="text-2xl font-bold" data-testid="goal">{FREE_DAILY_WORDS} words a day <span className="text-base font-normal text-slate-500">(free plan)</span></p>;
  // A goal from before D-040 (e.g. 3) moves to the nearest step in the direction pressed.
  const fewer = [...GOAL_STEPS].reverse().find((n) => n < value);
  const more = GOAL_STEPS.find((n) => n > value);
  const step = 'size-11 shrink-0 rounded-full bg-slate-100 text-xl font-bold text-slate-700 disabled:opacity-35';
  return (
    <div role="group" aria-label="Daily goal" className="flex items-center gap-2">
      <button type="button" className={step} aria-label="Fewer words a day" disabled={!fewer} onClick={() => fewer && onChange(fewer)}>
        −
      </button>
      <output data-testid="goal" aria-live="polite" className="min-w-10 text-center text-lg font-extrabold">
        {value}
      </output>
      <button type="button" className={step} aria-label="More words a day" disabled={!more} onClick={() => more && onChange(more)}>
        +
      </button>
    </div>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md space-y-4 p-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </div>
  );
}

/** Landing screen. The sign-in buttons are simulated (D-030, D-039): no account, no request, no input. */
export function Welcome() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const signIn = (account: Provider) =>
    study.saveSettings({ account }).then(() => navigate('/welcome/level'), () => setError('Could not save. Try again.'));
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-4 p-6 text-center">
      <Mascot className="h-40" />
      <h1>
        <img src={logo} alt="Tiptongue" className="mx-auto h-16 w-auto" />
      </h1>
      <p className="text-lg">
        Climb the stairs,
        <br />
        one Korean word at a time.
      </p>
      <p className="text-sm text-slate-600">Learn words inside real sentences, and review them before you forget.</p>
      <ProviderButton provider="apple" onClick={() => signIn('apple')} />
      <ProviderButton provider="google" onClick={() => signIn('google')} />
      <Link to="/welcome/level" className="btn btn-primary block">
        Start without account
      </Link>
      {error && <p role="alert">{error}</p>}
      <SimNotice small>Demo: sign-in is simulated. No account is created; progress stays in this browser.</SimNotice>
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
        <Button key={level} aria-labelledby={`${level}-name`} aria-describedby={`${level}-about`} className="w-full rounded-2xl! p-4! text-left" onClick={() => choose(level)}>
          <span id={`${level}-name`} className="block text-lg text-ink">{label}</span>
          <span id={`${level}-about`} className="block font-normal">
            {LEVEL_INFO[level].can.map((line) => (
              <span key={line} className="block text-sm"><PixelIcon icon={ICONS.check} className="size-3.5 text-primary" /> {line}</span>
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
  const answering = {
    item,
    question: q,
    level: 'beginner' as const,
    seed: 'trial',
    useAppKeyboard: settings.useAppKeyboard,
    busy: false,
    onDraft: (patch: Draft) => setItem((x) => ({ ...x, ...patch })),
    onSubmit: (text: string) => {
      const verdict = grade(text, q, item.inputMode).verdict;
      setResult(verdict === 'correct' || verdict === 'accepted');
    },
  };
  const use = () =>
    study.saveSettings({ inputMode: item.inputMode }).then(() => navigate('/welcome/goal'), () => setError('Could not save. Try again.'));

  return (
    <Page title="How do you want to answer?">
      <p>Try each one on a practice sentence.</p>
      <p>
        Suggested for your level: <b>{label(suggested)}</b>
      </p>
      <ModeTabs value={item.inputMode} labels={['Word cards', 'Build cards', 'Typing']} onChange={tryMode} />
      <div className={`study-card ${result ? 'ok' : ''}`}>
        <Sentence question={q} blank={result ? q.expectedAnswer : '    '} entry={result === null ? entryFor(answering) : undefined} />
        <hr className="my-3 border-t-2 border-dashed border-slate-200" />
        <Translation question={q} highlight={settings.highlightTarget} />
      </div>
      {result === null ? (
        <AnswerArea
          key={item.inputMode}
          {...answering}
          showSyllableCount={settings.showSyllableCount}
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
      await study.saveSettings({ dailyGoal: settings.plan === 'free' ? FREE_DAILY_WORDS : goal });
      await onboarding.finish();
      navigate('/', { replace: true });
    } catch {
      setError('Could not save. Try again.');
    }
  };
  return (
    <Page title="Daily goal">
      <p>How many words a day? New words and reviews count together.</p>
      {settings.plan === 'free' ? (
        <GoalPicker plan={settings.plan} value={goal} onChange={setGoal} />
      ) : (
        <div className="card flex justify-center">
          <GoalPicker plan={settings.plan} value={goal} onChange={setGoal} />
        </div>
      )}
      {settings.plan === 'free' && <p className="text-sm text-slate-600">Members can choose up to {GOAL_STEPS.at(-1)} words a day.</p>}
      <Button primary className="w-full" onClick={finish}>
        Start learning
      </Button>
      {error && <p role="alert">{error}</p>}
    </Page>
  );
}
