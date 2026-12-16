import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import type { UserSettings } from '../../data/types';
import { study } from '../app-study';

/** Presenter's guide beside the PC phone frame (D-072). Hidden on phones by index.css; it changes nothing the app does. */
// Wording avoids the app's own labels, so a step is never mistaken for a control inside the phone.
const STEPS: [string, string, string][] = [
  ['Daily review on Home', 'Pick or build the missing word in a sentence', '/'],
  ['Mistake explained', 'Type a wrong ending to see the error named', '/'],
  ['K-pop fan expression', 'K-culture tab · first fan lesson', '/courses'],
  ['MZ slang expression', 'K-culture tab · first MZ lesson, with when-to-use notes', '/courses'],
  ['Lesson from a K-pop vlog', 'K-culture tab · hear the line, fill the gap', '/courses'],
  ['Progress', 'Report tab · streak, calendar, badges', '/report'],
  ['Dictionary', 'Words tab · meanings, forms, example sentences', '/words'],
];

const HOST = document.createElement('aside');
HOST.id = 'demo-panel';
HOST.setAttribute('aria-label', 'Demo guide');

export function DemoPanel() {
  const navigate = useNavigate();
  const [plan, setPlan] = useState<UserSettings['plan'] | null>(null);
  useEffect(() => {
    document.body.append(HOST);
    study.settings().then((s) => setPlan(s.plan), () => setPlan(null));
    return () => HOST.remove();
  }, []);
  // Screens read the plan when they open, so a reload shows the new plan everywhere at once.
  const switchPlan = (next: UserSettings['plan']) => study.saveSettings({ plan: next }).then(() => location.reload());

  return createPortal(
    <div className="space-y-5">
      <header className="space-y-1.5">
        <p className="text-xs font-bold tracking-wide text-primary">KORVOCA DEMO</p>
        <p className="text-3xl font-extrabold">Korvoca</p>
        <p className="text-sm text-slate-600">Korean for K-pop fans: type the word in a real sentence and hear why an answer is wrong.</p>
      </header>

      <section className="space-y-2">
        <h2 className="section-title px-0!">Tier (simulated, no payment)</h2>
        <div role="group" aria-label="Demo tier" className="flex gap-2 [&>*]:flex-1">
          {(['free', 'paid'] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={plan === p}
              onClick={() => plan !== p && void switchPlan(p)}
              className={`card min-h-11 p-3! text-left text-sm font-bold ${plan === p ? 'ring-2! ring-primary!' : ''}`}
            >
              {p === 'free' ? 'Free tier' : 'Member tier'}
              <span className="block text-xs font-normal text-slate-500">{p === 'free' ? '5 a day' : 'Up to 25 a day, saving'}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="section-title px-0!">Suggested demo order</h2>
        <ol className="card space-y-0 py-1!">
          {STEPS.map(([title, detail, to], i) => (
            <li key={title}>
              <button type="button" onClick={() => navigate(to)} className="row w-full justify-start! gap-3 text-left">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{i + 1}</span>
                <span>
                  <b className="block text-sm">{title}</b>
                  <span className="block text-xs text-slate-500">{detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-2 text-sm">
        <h2 className="section-title px-0!">What is real</h2>
        <ul className="card space-y-1.5 py-3!">
          <li><b>Works:</b> answer grading and feedback, review dates (FSRS), progress saved in this browser</li>
          <li><b>Simulated:</b> sign-in, membership and checkout, vocabulary percentile</li>
          <li><b>Not in this version:</b> AI questions, sync, reminders</li>
          <li><b>Drafts:</b> lesson sentences are not yet reviewed by a native speaker</li>
        </ul>
      </section>

      <button type="button" onClick={() => navigate('/profile/reset')} className="btn btn-plain w-full">
        Clear demo progress
      </button>
      <p className="text-xs text-slate-500">Demo data stays only in this browser.</p>
    </div>,
    HOST,
  );
}
