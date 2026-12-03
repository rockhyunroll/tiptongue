import { useState } from 'react';
import { Button } from '../../components/ui';
import type { ProblemReport } from '../../data/types';
import { records } from '../app-study';

const KINDS: [ProblemReport['kind'], string][] = [
  ['sentence', 'Korean sentence'],
  ['translation', 'English translation'],
  ['answer', 'Answer or grading'],
  ['audio', 'Sound'],
  ['other', 'Other'],
];

/** Problem report, kept on this device only (D-023). It can be included in a study-log export. */
export function ReportProblem({ wordId, questionId }: { wordId: string; questionId: string | null }) {
  const [kind, setKind] = useState<ProblemReport['kind']>('sentence');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'saved' | 'error'>('idle');
  async function save() {
    try {
      await records.report({ kind, wordId, questionId, note });
      setState('saved');
      setNote('');
    } catch {
      setState('error');
    }
  }
  return (
    <details className="rounded-lg border border-slate-300 p-2">
      <summary>Report a problem</summary>
      <fieldset className="mt-2 space-y-1">
        <legend className="text-sm">What looks wrong?</legend>
        {KINDS.map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-2">
            <input type="radio" name="problem-kind" checked={kind === value} onChange={() => setKind(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="mt-2 block">
        Note (optional)
        <textarea className="mt-1 w-full rounded border border-slate-400 p-2" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <Button onClick={save}>Save report</Button>
      {state === 'saved' && <p aria-live="polite">Saved on this device only. Nothing was sent.</p>}
      {state === 'error' && <p role="alert">Could not save the report.</p>}
    </details>
  );
}
