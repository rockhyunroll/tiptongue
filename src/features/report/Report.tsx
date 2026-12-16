import { useEffect, useState } from 'react';
import { ICONS, PixelIcon, SimNotice } from '../../components/ui';
import { localDate } from '../../domain/learning/usage';
import { growth } from '../app-study';
import { LEVELS } from '../onboarding/Onboarding';

type Data = Awaited<ReturnType<typeof growth.report>>;

/** Words completed per day, last 14 days: one series, so one colour and no legend; a table carries the values. */
function DailyChart({ days }: { days: Data['daily'] }) {
  const [focus, setFocus] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.words));
  const shown = focus === null ? null : days[focus]!;
  const most = Math.max(0, ...days.map((d) => d.words));
  return (
    <figure className="card space-y-1">
      <figcaption className="font-bold">Words completed, last 14 days</figcaption>
      <p className="h-5 text-sm" aria-hidden="true">
        {shown ? `${shown.date}: ${shown.words} ${shown.words === 1 ? 'word' : 'words'}` : most ? `Most in a day: ${most}` : 'No words completed yet. Bars appear after your first session.'}
      </p>
      <div className="flex h-28 items-end gap-0.5 border-b border-hairline" aria-hidden="true" onPointerLeave={() => setFocus(null)}>
        {days.map((d, i) => (
          // The hit area is the whole column, taller than the bar.
          <div key={d.date} className="flex h-full flex-1 items-end" onPointerEnter={() => setFocus(i)} onClick={() => setFocus(i)}>
            <div
              className={`w-full rounded-t ${focus === i ? 'bg-ink' : 'bg-primary'}`}
              style={{ height: d.words ? `${(d.words / max) * 100}%` : 0 }}
            />
          </div>
        ))}
      </div>
      <p className="flex justify-between text-xs text-slate-600" aria-hidden="true">
        <span>{days[0]!.date.slice(5)}</span>
        <span>Today</span>
      </p>
      <details>
        <summary className="text-sm">Show as a table</summary>
        <table className="mt-1 w-full text-sm">
          <thead>
            <tr>
              <th scope="col" className="text-left">Date</th>
              <th scope="col" className="text-right">Words</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <td>{d.date}</td>
                <td className="text-right">{d.words}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** This month: ● goal met, ○ studied without meeting it. Never colour alone. */
function Calendar({ days }: { days: Data['calendar'] }) {
  const first = new Date(`${days[0]!.date}T00:00`).getDay(); // 0 = Sunday
  const offset = (first + 6) % 7; // weeks start on Monday, like the league
  return (
    <section className="card space-y-1">
      <h2 className="font-bold">This month</h2>
      <ol aria-label="Study calendar" className="grid grid-cols-7 gap-1 text-center text-sm">
        {days.map((d, i) => (
          <li
            key={d.date}
            style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
            className={`rounded-md py-1 ${d.goalMet ? 'bg-primary text-white' : ''}`}
            aria-label={`${d.date}: ${d.goalMet ? 'goal reached' : d.studied ? 'studied' : 'no study'}`}
          >
            {Number(d.date.slice(8))}
            <span aria-hidden="true" className="block leading-none">{d.goalMet ? '●' : d.studied ? '○' : ' '}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-slate-600">● goal reached · ○ studied</p>
    </section>
  );
}

/** Real statistics, streak and badges (D-023). Percentile is an example only. */
export function Report() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    growth.report().then(setData, () => setError('Could not open local storage.'));
  }, []);
  if (!data) return <p>{error || 'Loading…'}</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Report</h1>
      <section className="grid grid-cols-3 gap-2 text-center">
        <p className="card p-2!">
          <b className="block text-2xl" data-testid="words-total">{data.words.total}</b>
          <span className="text-sm">{data.words.total === 1 ? 'word' : 'words'} completed</span>
        </p>
        <p className="card p-2!">
          <b className="block text-2xl" data-testid="streak">{data.streak}</b>
          <span className="text-sm">day streak</span>
        </p>
        <p className="card p-2!">
          <b className="block text-2xl" data-testid="first-try">
            {data.firstTry === null ? '–' : `${Math.round(data.firstTry * 100)}%`}
          </b>
          <span className="text-sm">right first try</span>
        </p>
      </section>
      <p className="text-sm text-slate-600">
        Streak: days in a row with the daily goal reached (best {data.longest}). First try: words answered right before any
        hint, out of {data.answered} words studied in sessions.
      </p>
      <ul aria-label="Completed words by level" className="flex justify-between text-sm">
        {LEVELS.map(([level, label]) => (
          <li key={level}>
            {label}: <b>{data.words.byLevel[level]}</b>
          </li>
        ))}
      </ul>
      <DailyChart days={data.daily} />
      <Calendar days={data.calendar} />

      <h2 className="section-title">Badges · {data.badges.filter((b) => b.earnedAt).length} of {data.badges.length}</h2>
      <ul aria-label="Badges" className="card py-1">
        {data.badges.map((b) => (
          <li key={b.id} className="row justify-start!">
            <PixelIcon icon={ICONS.star} className={`size-[21px] ${b.earnedAt ? 'text-primary' : 'text-hairline'}`} />
            <span className={b.earnedAt ? '' : 'text-slate-500'}>
              <b className="block">{b.name}</b>
              <span className="sr-only">{b.earnedAt ? ', earned' : ', not earned yet'}</span>
              <span className="text-sm">
                {b.rule}
                {b.earnedAt && ` · earned ${localDate(new Date(b.earnedAt))}`}
              </span>
            </span>
          </li>
        ))}
      </ul>

      <section className="card space-y-2">
        <h2 className="font-bold">Vocabulary percentile</h2>
        <SimNotice>Example only: Tiptongue does not measure your rank among learners. This number is not about you.</SimNotice>
        <p className="text-slate-500">Example: “Top 35% of learners at your level”</p>
      </section>
      <p className="text-sm text-slate-600">Study time is not measured, so it is not shown.</p>
    </div>
  );
}
