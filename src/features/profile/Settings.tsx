import { useEffect, useState } from 'react';
import type { UserSettings } from '../../data/types';
import { Link } from 'react-router';
import { PROVIDER_NAME } from '../../components/ui';
import { study } from '../app-study';
import { goalOptions, LEVEL_INFO } from '../onboarding/Onboarding';

const TOGGLES = [
  ['highlightTarget', 'Highlight the target word in English'],
  ['showSyllableCount', 'Show answer syllable count'],
  ['showHints', 'Show hints'],
  ['autoPlayAudio', 'Play audio on the result screen'],
] as const;

/** Screen-only settings (docs/01): shown, switched off, not built. */
const UNAVAILABLE = ['App language (English only)', 'Study reminders', 'Sync across devices', 'More voice options'];

export function Settings() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    study.settings().then(setSettings);
  }, []);
  if (!settings) return <p>Loading…</p>;

  // The control moves at once; the stored value is read back, and restored if saving failed.
  const change = async (patch: Partial<UserSettings>) => {
    setSettings({ ...settings, ...patch });
    try {
      await study.saveSettings(patch);
      setError('');
    } catch {
      setError('Could not save the setting.');
    }
    setSettings(await study.settings());
  };
  const select = <K extends 'level' | 'inputMode' | 'plan'>(key: K, label: string, options: [UserSettings[K], string][]) => (
    <label className="flex justify-between gap-2">
      {label}
      <select className="border" value={settings[key]} onChange={(e) => change({ [key]: e.target.value } as Partial<UserSettings>)}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  );
  const goals = goalOptions(settings.plan);

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Profile</h1>
      {settings.account ? (
        <p>Signed in with {PROVIDER_NAME[settings.account]} (demo)</p>
      ) : (
        <p>
          Guest learner · no account.{' '}
          <Link to="/profile/account" className="underline">
            Sign in
          </Link>
        </p>
      )}
      <h2 className="font-bold">Study settings</h2>
      {select('level', 'Level', [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']])}
      <p className="text-sm text-slate-600">{LEVEL_INFO[settings.level].can.join(' · ')}</p>
      <label className="flex justify-between gap-2">
        Daily goal (from the next session)
        <select className="border" value={settings.dailyGoal} onChange={(e) => change({ dailyGoal: Number(e.target.value) })}>
          {goals.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {select('inputMode', 'Input method', [['wordCard', 'Word cards'], [settings.inputMode === 'jamoCard' ? 'jamoCard' : 'syllableCard', 'Build cards'], ['typing', 'Typing']])}
      {TOGGLES.map(([key, label]) => (
        <label key={key} className="flex min-h-11 items-center justify-between gap-2">
          {label}
          <input type="checkbox" checked={settings[key]} onChange={(e) => change({ [key]: e.target.checked })} />
        </label>
      ))}
      <label className="flex justify-between gap-2">
        Speech speed
        <select className="border" value={settings.speechRate} onChange={(e) => change({ speechRate: Number(e.target.value) })}>
          <option value={0.7}>Slow</option>
          <option value={1}>Normal</option>
        </select>
      </label>
      <h2 className="font-bold">Demo plan switch (no payment)</h2>
      {select('plan', 'Plan', [['free', 'Free'], ['paid', 'Paid (simulated)']])}
      <Link to="/profile/plans" className="block underline">
        Plans and simulated checkout
      </Link>
      {error && <p role="alert">{error}</p>}
      <h2 className="font-bold">Not available in this version</h2>
      {UNAVAILABLE.map((label) => (
        <label key={label} className="flex min-h-11 items-center justify-between gap-2 text-slate-500">
          {label}
          <input type="checkbox" disabled />
        </label>
      ))}
      <Link to="/profile/character" className="block underline">
        Character (coming later)
      </Link>
      <h2 className="font-bold">Your data</h2>
      <p className="text-sm text-slate-600">
        Progress is stored only in this browser. Clearing browser data or changing device loses it.
      </p>
      <Link to="/profile/export" className="block underline">
        Export study log
      </Link>
      <Link to="/profile/reset" className="block underline">
        Reset all data
      </Link>
      <Link to="/profile/sources" className="block underline">
        Sources
      </Link>
    </div>
  );
}
