import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button, SimNotice } from '../../components/ui';
import type { UserSettings } from '../../data/types';
import { FREE_DAILY_WORDS } from '../../domain/learning/usage';
import { study } from '../app-study';

// Screen-only and simulated parts of Profile (docs/01, D-023). No field asks for an email, password or card:
// nothing here may look like it collects real details.

const back = (
  <Link to="/profile" className="block underline">
    Back to Profile
  </Link>
);

export function Account() {
  const [said, setSaid] = useState('');
  const simulate = () => setSaid('Simulation: no account is created and nothing is sent.');
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <SimNotice>Simulation: Korvoca has no accounts yet. You study as a guest; progress stays in this browser.</SimNotice>
      {['Continue with Google', 'Continue with Apple', 'Continue with email'].map((label) => (
        <Button key={label} className="w-full" onClick={simulate}>
          {label} (simulated)
        </Button>
      ))}
      {said && <p aria-live="polite">{said}</p>}
      <Link to="/profile" className="flex min-h-11 items-center justify-center rounded-lg bg-slate-900 text-white">
        Continue as guest
      </Link>
    </div>
  );
}

const PLAN_ROWS: [string, string, string][] = [
  ['Words a day', `${FREE_DAILY_WORDS}`, 'No limit'],
  ['Extra sessions', `Within ${FREE_DAILY_WORDS} words`, 'No limit'],
  ['Saved words', 'Locked', 'Yes'],
  ['Mistake notes', 'No', 'Preview only'],
  ['Price', 'Free', 'Price not decided'],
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
      <h1 className="text-2xl font-bold">Plans</h1>
      <SimNotice>Simulation: there is no real subscription or payment. The price is not decided.</SimNotice>
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th scope="col"></th>
            <th scope="col">Free</th>
            <th scope="col">Paid</th>
          </tr>
        </thead>
        <tbody>
          {PLAN_ROWS.map(([name, free, paid]) => (
            <tr key={name} className="border-t">
              <th scope="row" className="py-2 font-normal">{name}</th>
              <td>{free}</td>
              <td>{paid}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Your plan: <b data-testid="plan">{settings.plan === 'paid' ? 'Paid (simulated)' : 'Free'}</b>
      </p>
      {settings.plan === 'free' ? (
        <Link to="/profile/checkout" className="flex min-h-11 items-center justify-center rounded-lg bg-slate-900 text-white">
          Simulated checkout
        </Link>
      ) : (
        <>
          <Button className="w-full" onClick={cancel}>
            Cancel subscription (simulated)
          </Button>
          <p className="text-sm text-slate-600">Your saved words are kept, locked, if you go back to Free.</p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {back}
    </div>
  );
}

export function Checkout() {
  const [settings, setSettings] = usePlan();
  const [error, setError] = useState('');
  if (!settings) return <p>Loading…</p>;
  const pay = () => study.saveSettings({ plan: 'paid' }).then(setSettings, () => setError('Could not change the plan.'));
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Checkout</h1>
      <SimNotice>Payment simulation: no payment details are asked for and no money is charged.</SimNotice>
      {settings.plan === 'paid' ? (
        <p aria-live="polite">Payment simulated: no money was charged. The paid plan is on.</p>
      ) : (
        <>
          <p>Paid plan · price not decided</p>
          <Button primary className="w-full" onClick={pay}>
            Confirm simulated payment
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {back}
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
      {back}
    </div>
  );
}
