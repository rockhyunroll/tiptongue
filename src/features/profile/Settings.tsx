import { useEffect, useState } from 'react';
import type { UserSettings } from '../../data/types';
import { Link } from 'react-router';
import { onboarding, study } from '../app-study';
import { goalOptions } from '../onboarding/Onboarding';

const TOGGLES = [
  ['highlightTarget', 'Highlight the target word in English'],
  ['showSyllableCount', 'Show answer syllable count'],
  ['showHints', 'Show hints'],
  ['autoPlayAudio', 'Play audio on the result screen'],
] as const;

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
      <h2 className="font-bold">Study settings</h2>
      {select('level', 'Level', [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']])}
      {onboarding.available && (
        <Link to="/welcome/check" className="block underline">
          Take a level check again (your study history is kept)
        </Link>
      )}
      <label className="flex justify-between gap-2">
        Daily goal (from the next session)
        <select className="border" value={settings.dailyGoal} onChange={(e) => change({ dailyGoal: Number(e.target.value) })}>
          {goals.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {select('inputMode', 'Input method', [['wordCard', 'Word cards'], ['syllableCard', 'Syllable cards'], ['jamoCard', 'Jamo cards'], ['typing', 'Typing']])}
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
      {error && <p role="alert">{error}</p>}
      <p className="text-sm text-slate-600">
        Progress is stored only in this browser. Clearing browser data or changing device loses it. Account, billing and data
        reset are not built yet.
      </p>
    </div>
  );
}
