import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BackLink, Button, Mascot, ProviderButton, SimNotice, type Provider } from '../../components/ui';
import type { UserSettings } from '../../data/types';
import { FREE_DAILY_WORDS } from '../../domain/learning/usage';
import { study } from '../app-study';

// Screen-only and simulated parts of Profile (docs/01, D-023). No field asks for an email, password or card:
// nothing here may look like it collects real details.

const back = <BackLink to="/profile" label="Profile" />;

export function Account() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const signIn = (account: Provider) =>
    study.saveSettings({ account }).then(() => navigate('/'), () => setError('Could not save. Try again.'));
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <ProviderButton provider="apple" onClick={() => signIn('apple')} />
      <ProviderButton provider="google" onClick={() => signIn('google')} />
      {error && <p role="alert">{error}</p>}
      <Link to="/profile" className="btn btn-plain block text-center">
        Continue as guest
      </Link>
      <SimNotice small>Demo: sign-in is simulated. No account is created; progress stays in this browser.</SimNotice>
    </div>
  );
}

/** Demo price (D-039): shown to try the flow, not a decided price (O09). */
const PRICE = '$9.99/year';

const PLAN_ROWS: [string, string, string][] = [
  ['Words a day', `${FREE_DAILY_WORDS}`, 'No limit'],
  ['Extra study', 'No', 'No limit'],
  ['Saved words', 'Locked', 'Yes'],
  ['Mistake notes', 'No', 'Preview only'],
  ['Price', 'Free', PRICE],
];

function usePlan() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  useEffect(() => {
    study.settings().then(setSettings);
  }, []);
  return [settings, setSettings] as const;
}

export function Plans() {
  const [settings, setSettings] = usePlan();
  const [error, setError] = useState('');
  if (!settings) return <p>Loading…</p>;
  const cancel = () =>
    study.saveSettings({ plan: 'free' }).then(setSettings, () => setError('Could not change the plan.'));
  return (
    <div className="space-y-3">
      {back}
      <h1 className="text-2xl font-bold">Plans</h1>
      <table className="card w-full border-separate border-spacing-0 py-1! text-left text-sm">
        <thead>
          <tr className="text-xs text-ink-muted">
            <th scope="col" className="py-2"></th>
            <th scope="col" className="py-2">Free</th>
            <th scope="col" className="py-2 text-primary">Membership</th>
          </tr>
        </thead>
        <tbody>
          {PLAN_ROWS.map(([name, free, paid]) => (
            <tr key={name}>
              <th scope="row" className="border-t border-hairline py-3 font-normal">{name}</th>
              <td className="border-t border-hairline py-3">{free}</td>
              <td className="border-t border-hairline py-3 font-semibold">{paid}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Your plan: <b data-testid="plan">{settings.plan === 'paid' ? 'Membership' : 'Free'}</b>
      </p>
      {settings.plan === 'free' ? (
        <Link to="/profile/checkout" className="btn btn-primary block text-center">
          Get Membership
        </Link>
      ) : (
        <>
          <Button className="w-full" onClick={cancel}>
            Cancel membership
          </Button>
          <p className="text-sm text-slate-600">Your saved words are kept, locked, if you go back to Free.</p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <SimNotice small>Demo: there is no real subscription or payment.</SimNotice>
    </div>
  );
}

/** Store-style purchase sheet (D-039). No field asks for card or account details; Subscribe only switches the plan. */
export function Checkout() {
  const navigate = useNavigate();
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const pay = () => study.saveSettings({ plan: 'paid' }).then(() => setDone(true), () => setError('Could not change the plan.'));
  return (
    <div className="fixed inset-0 z-10 flex items-end justify-center bg-black/40">
      <section
        aria-labelledby="sheet-title"
        className="w-full max-w-md space-y-3 rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        {done ? (
          <>
            <h1 id="sheet-title" className="text-center text-xl font-bold">You're all set</h1>
            <p className="text-center" aria-live="polite">Tiptongue Membership is on. Study as much as you like.</p>
            <Button primary className="w-full" onClick={() => navigate('/')}>
              Start studying
            </Button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              <Mascot className="!mx-0 h-12 w-10 shrink-0 rounded-lg bg-parchment p-1" />
              <div className="min-w-0">
                <h1 id="sheet-title" className="font-bold">Tiptongue Membership</h1>
                <p className="text-sm text-slate-600">Yearly · no daily word limit</p>
              </div>
            </div>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt>Price</dt>
                <dd className="font-bold">{PRICE}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Renews</dt>
                <dd>Every year until cancelled</dd>
              </div>
            </dl>
            <Button primary className="w-full" onClick={pay}>
              Subscribe
            </Button>
            <Button className="w-full" onClick={() => navigate('/profile/plans')}>
              Cancel
            </Button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <SimNotice small>Demo: no payment is made and no money is charged.</SimNotice>
      </section>
    </div>
  );
}

const COATS = [
  ['Yellow', '#facc15'],
  ['Red', '#dc2626'],
  ['Blue', '#2563eb'],
] as const;

export function Character() {
  return (
    <div className="space-y-3">
      {back}
      <h1 className="text-2xl font-bold">Character</h1>
      <SimNotice>Coming later: the traveler's final look is decided in the design phase. Nothing here is saved.</SimNotice>
      <div role="group" aria-label="Raincoat colour (preview)" className="flex gap-3">
        {COATS.map(([name, colour]) => (
          <div key={name} className="flex flex-col items-center gap-1 text-sm">
            <span className="block h-11 w-11 rounded" style={{ background: colour }} aria-hidden="true" />
            {name}
          </div>
        ))}
      </div>
    </div>
  );
}
