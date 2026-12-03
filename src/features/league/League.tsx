import { useEffect, useState } from 'react';
import { addDays } from '../../domain/growth/growth';
import { DEMOTE, PLAYERS, POINTS_PER_WORD, PROMOTE } from '../../domain/league/league';
import { SimNotice } from '../../components/ui';
import { growth } from '../app-study';

type Data = Awaited<ReturnType<typeof growth.league>>;
/** Example friends, always shown as virtual (docs/01: real friends are excluded from the MVP). */
const FRIENDS = [['Mina', 48], ['Leo', 21], ['Sora', 9]] as const;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Weekly virtual league (docs/13 3.6). Every other player is simulated and labelled so. */
export function League() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    growth.league().then(setData, () => setError('Could not open local storage.'));
  }, []);
  if (!data) return <p>{error || 'Loading…'}</p>;
  const { last } = data;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">League</h1>
      <SimNotice>Simulated league: the other players are virtual, not real people. Their scores are generated on this device.</SimNotice>
      <p>
        <b data-testid="tier">{cap(data.tier)}</b> · week of {data.weekKey} to {addDays(data.weekKey, 6)}
      </p>
      <p className="text-sm text-slate-600">
        {POINTS_PER_WORD} points per word finished in a completed session. Top {PROMOTE} move up, bottom {DEMOTE} move down.
        The paid plan has no daily word limit, so it can score more.
      </p>
      <ol aria-label="This week" className="divide-y rounded-lg border">
        {data.table.map((s) => (
          <li
            key={s.name}
            className={`flex min-h-11 items-center justify-between px-3 ${s.virtual ? '' : 'bg-green-50 font-bold'}`}
          >
            <span>
              {s.rank}. {s.name}
              {s.virtual && <span className="text-xs text-slate-500"> (virtual)</span>}
              {s.rank <= PROMOTE && <span className="sr-only"> promotion zone</span>}
              {s.rank > PLAYERS - DEMOTE && <span className="sr-only"> demotion zone</span>}
            </span>
            <span>{s.score}</span>
          </li>
        ))}
      </ol>
      {last && (
        <p data-testid="last-week">
          Last result (week of {last.weekKey}):{' '}
          {last.rank ? `#${last.rank} with ${last.score} points, now ${cap(last.nextTier ?? last.tier)}.` : `no study, stayed ${cap(last.tier)}.`}
        </p>
      )}
      <h2 className="font-bold">Friends</h2>
      <SimNotice>Example only: these friends are virtual. Adding real friends is not available in this version.</SimNotice>
      <ul aria-label="Friends (virtual)" className="divide-y rounded-lg border">
        {FRIENDS.map(([name, stairs]) => (
          <li key={name} className="flex min-h-11 items-center justify-between px-3 text-slate-600">
            <span>
              {name} <span className="text-xs">(virtual)</span>
            </span>
            <span>{stairs} stairs</span>
          </li>
        ))}
      </ul>
      <button type="button" disabled className="min-h-11 text-sm text-slate-500">
        Add a friend (not available)
      </button>
    </div>
  );
}
