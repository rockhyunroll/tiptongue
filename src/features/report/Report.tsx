import { useEffect, useState } from 'react';
import { localDate } from '../../domain/learning/usage';
import { growth } from '../app-study';

type Data = Awaited<ReturnType<typeof growth.report>>;

/** Streak and badges from real records (docs/13). Other statistics come in Phase 7. */
export function Report() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    growth.report().then(setData, () => setError('Could not open local storage.'));
  }, []);
  if (!data) return <p>{error || 'Loading…'}</p>;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Report</h1>
      <section>
        <p>
          Streak: <b data-testid="streak">{data.streak}</b> {data.streak === 1 ? 'day' : 'days'}
        </p>
        <p className="text-sm text-slate-600">
          Days in a row with the daily goal reached. Best: {data.longest}.
        </p>
      </section>
      <h2 className="font-bold">Badges</h2>
      <ul aria-label="Badges" className="space-y-2">
        {data.badges.map((b) => (
          <li key={b.id} className={b.earnedAt ? '' : 'text-slate-500'}>
            <b>{b.earnedAt ? '★' : '☆'} {b.name}</b>
            <span className="sr-only">{b.earnedAt ? ', earned' : ', not earned yet'}</span>
            <br />
            <span className="text-sm">
              {b.rule}
              {b.earnedAt && ` · earned ${localDate(new Date(b.earnedAt))}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-slate-600">Study statistics and charts are not built yet.</p>
    </div>
  );
}
