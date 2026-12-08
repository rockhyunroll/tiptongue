import { useEffect, useState } from 'react';
import type { UserSettings } from '../../data/types';
import { Link } from 'react-router';
import { PROVIDER_NAME } from '../../components/ui';
import { study } from '../app-study';
import { GoalPicker, LEVEL_INFO } from '../onboarding/Onboarding';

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
    <label className="row">
      {label}
      <select className="pick" value={settings[key]} onChange={(e) => change({ [key]: e.target.value } as Partial<UserSettings>)}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  );
  const link = (to: string, text: string) => (
    <Link to={to} className="row row-link">
      {text}
    </Link>
  );

  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-bold">Profile</h1>
      <div className="card flex items-center justify-between gap-3">
        {settings.account ? (
          <p className="font-semibold">Signed in with {PROVIDER_NAME[settings.account]} (demo)</p>
        ) : (
          <>
            <p className="font-semibold">Guest learner · no account.</p>
            <Link to="/profile/account" className="btn btn-plain flex shrink-0 items-center">
              Sign in
            </Link>
          </>
        )}
      </div>

      <h2 className="section-title">Study settings</h2>
      <div className="card py-1">
        {select('level', 'Level', [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']])}
        <p className="-mt-1 pb-2 text-sm text-slate-500">{LEVEL_INFO[settings.level].can.join(' · ')}</p>
        <div className="row">
          <span>
            Daily goal
            <span className="block text-xs text-slate-500">(from the next session)</span>
          </span>
          <GoalPicker plan={settings.plan} value={settings.dailyGoal} onChange={(dailyGoal) => change({ dailyGoal })} />
        </div>
        {select('inputMode', 'Input method', [['wordCard', 'Word cards'], [settings.inputMode === 'jamoCard' ? 'jamoCard' : 'syllableCard', 'Build cards'], ['typing', 'Typing']])}
        <label className="row">
          Speech speed
          <select className="pick" value={settings.speechRate} onChange={(e) => change({ speechRate: Number(e.target.value) })}>
            <option value={0.7}>Slow</option>
            <option value={1}>Normal</option>
          </select>
        </label>
      </div>

      <h2 className="section-title">While studying</h2>
      <div className="card py-1">
        {TOGGLES.map(([key, label]) => (
          <label key={key} className="row">
            {label}
            <input type="checkbox" className="switch" checked={settings[key]} onChange={(e) => change({ [key]: e.target.checked })} />
          </label>
        ))}
      </div>

      <h2 className="section-title">Demo plan switch (no payment)</h2>
      <div className="card py-1">
        {select('plan', 'Plan', [['free', 'Free'], ['paid', 'Paid (simulated)']])}
        {link('/profile/plans', 'Plans and simulated checkout')}
      </div>
      {error && <p role="alert">{error}</p>}

      <h2 className="section-title">Not available in this version</h2>
      <div className="card py-1">
        {UNAVAILABLE.map((label) => (
          <label key={label} className="row text-slate-400">
            {label}
            <input type="checkbox" className="switch" disabled />
          </label>
        ))}
        {link('/profile/character', 'Character (coming later)')}
      </div>

      <h2 className="section-title">Your data</h2>
      <div className="card py-1">
        <p className="pt-2 text-sm text-slate-500">
          Progress is stored only in this browser. Clearing browser data or changing device loses it.
        </p>
        {link('/profile/export', 'Export study log')}
        {link('/profile/reset', 'Reset all data')}
        {link('/profile/sources', 'Sources')}
      </div>
    </div>
  );
}
