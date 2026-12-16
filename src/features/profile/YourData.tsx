import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BackLink, Button } from '../../components/ui';
import { records } from '../app-study';

// Export and reset (docs/05, D-023). Files are only saved on this device; nothing is sent.

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportData() {
  const [agreed, setAgreed] = useState(false);
  const [withReports, setWithReports] = useState(false);
  const [reports, setReports] = useState(0);
  const [state, setState] = useState<'idle' | 'saved' | 'error'>('idle');
  useEffect(() => {
    records.reportCount().then(setReports, () => setReports(0));
  }, []);
  async function save() {
    try {
      const file = await records.exportFile(withReports);
      for (const f of records.files(file)) download(f.name, f.type, f.text);
      setState('saved');
    } catch (error) {
      console.error(error);
      setState('error');
    }
  }
  return (
    <div className="space-y-3">
      <BackLink to="/profile" label="Profile" />
      <h1 className="text-2xl font-bold">Export study log</h1>
      <p>This saves your study log on this device as a CSV file and a JSON file. Nothing is sent anywhere: you decide whether to share the files.</p>
      <h2 className="font-bold">What is in the files</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>A random learner ID made on this device (no name or email)</li>
        <li>For each word in each session: date, session type, word, level</li>
        <li>Whether your first try was right, how often the word came back, hints and input methods used</li>
        <li>The review rating and the next review date</li>
      </ul>
      <p className="text-sm text-slate-600">Not included: the answers you typed, and your settings.</p>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={withReports} disabled={!reports} onChange={(e) => setWithReports(e.target.checked)} />
        Also include my problem reports ({reports}), with any notes I wrote
      </label>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        I understand what is in the files and want to save them
      </label>
      <Button primary className="w-full" disabled={!agreed} onClick={save}>
        Save files
      </Button>
      {state === 'saved' && <p aria-live="polite">Files saved to this device's downloads.</p>}
      {state === 'error' && <p role="alert">Could not make the files. Nothing was saved.</p>}
    </div>
  );
}

const CONFIRM = 'RESET';

export function ResetData() {
  const [step, setStep] = useState<1 | 2>(1);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  async function reset() {
    try {
      await records.reset();
      navigate('/welcome', { replace: true });
    } catch (e) {
      console.error(e);
      setError('Could not reset. Nothing was deleted.');
    }
  }
  return (
    <div className="space-y-3">
      <BackLink to="/profile" label="Profile" />
      <h1 className="text-2xl font-bold">Reset all data</h1>
      {step === 1 ? (
        <>
          <p>This deletes everything Tiptongue keeps in this browser:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Study history and review schedule</li>
            <li>Stairs, streak, badges and league results</li>
            <li>Saved words and problem reports</li>
            <li>Settings and your learner ID</li>
          </ul>
          <p className="font-bold">This cannot be undone.</p>
          <Link to="/profile/export" className="block underline">
            Export your study log first
          </Link>
          <Button className="w-full" onClick={() => setStep(2)}>
            Continue
          </Button>
        </>
      ) : (
        <>
          <label className="block">
            Type {CONFIRM} to confirm
            <input
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-400 px-3"
              autoCapitalize="characters"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <Button primary className="w-full" disabled={typed.trim() !== CONFIRM} onClick={reset}>
            Delete everything
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <Link to="/profile" className="block underline">
        Cancel
      </Link>
    </div>
  );
}
