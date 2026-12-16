import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, ICONS, PixelIcon } from '../../components/ui';
import type { Vocabulary } from '../../data/content-schema';
import type { Session } from '../../data/types';
import { study } from '../app-study';
import { DriveLessonCard } from '../clips/DriveLesson';

type Overview = Awaited<ReturnType<typeof study.overview>>;
type Library = Awaited<ReturnType<typeof study.library>>;

const REASONS = {
  goalDone: 'Today’s goal is done.',
  limit: 'You have used today’s 5 free words.',
  nothing: 'You have studied this expression. It comes back in your reviews.',
  locked: 'This lesson is not available on your plan.',
};

const COURSES: { type: Session['type']; course: Vocabulary['course']; title: string; blurb: string }[] = [
  { type: 'fanLesson', course: 'kpop-fan', title: 'K-pop Fan Korean', blurb: 'Words fans use in fan communities.' },
  { type: 'mzLesson', course: 'mz', title: 'MZ Korean', blurb: 'Everyday slang young Koreans use with friends.' },
];

/** The three lesson areas (D-065): one expression per mini lesson, plus the video lesson. */
export function Courses() {
  const [data, setData] = useState<{ overview: Overview; library: Library } | null>(null);
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    Promise.all([study.overview(), study.library()]).then(
      ([overview, library]) => setData({ overview, library }),
      () => setNotice('Could not open local storage.'),
    );
  }, []);

  async function start(type: Session['type'], wordId: string) {
    try {
      const result = await study.start(type, 0, wordId);
      if ('session' in result) navigate(`/study/${result.session.sessionId}`);
      else setNotice(REASONS[result.reason]);
    } catch (error) {
      console.error(error);
      setNotice('Could not save. Nothing was started.');
    }
  }

  if (!data) return <p>{notice || 'Loading…'}</p>;
  const { overview, library } = data;
  const today = overview.active.find((s) => s.learningDate === overview.date);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Learning from K-culture</h1>
      {/* The video lesson sits below twenty expressions: one tap reaches each area. */}
      <nav aria-label="Lesson areas" className="grid grid-cols-3 gap-2">
        {[['kpop-fan-title', 'K-pop Fan'], ['mz-title', 'MZ Korean'], ['drive-title', 'K-pop videos']].map(([id, label]) => (
          <Button key={id} className="min-h-11 px-1 text-sm" onClick={() => document.getElementById(id!)?.scrollIntoView({ block: 'start' })}>
            {label}
          </Button>
        ))}
      </nav>
      {today && (
        <p id="lesson-blocked" className="text-sm font-semibold text-slate-700">
          One session at a time: finish or end your current study session to start another lesson.
        </p>
      )}
      {notice && <p role="status" className="rounded-2xl bg-white px-4 py-2 text-center">{notice}</p>}
      {COURSES.map(({ type, course, title, blurb }) => (
        <section key={course} className="space-y-2" aria-labelledby={`${course}-title`}>
          <h2 id={`${course}-title`} className="section-title">{title}</h2>
          <p className="text-sm text-slate-600">{blurb} Each lesson is one expression in three sentences.</p>
          <ol className="space-y-2">
            {study.content.vocabulary
              .filter((v) => v.course === course)
              .map((v, i) => {
                const open = today?.type === type && today.wordIds.includes(v.wordId) ? today : undefined;
                const studied = !!library.states.get(v.wordId)?.completedAt;
                return (
                  <li key={v.wordId}>
                    <Button
                      className="flex min-h-13 w-full items-center gap-3 rounded-2xl! text-left"
                      disabled={!!today && !open}
                      aria-describedby={today && !open ? 'lesson-blocked' : undefined}
                      onClick={() => (open ? navigate(`/study/${open.sessionId}`) : void start(type, v.wordId))}
                    >
                      <span className="w-6 shrink-0 text-center text-sm text-slate-500">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{v.lemma}</span>
                        <span className="block text-xs font-semibold text-slate-600">{v.meaningsEn[0]}</span>
                      </span>
                      {open ? (
                        <span className="text-xs font-bold text-primary">Continue</span>
                      ) : (
                        studied && <span className="text-xs font-bold text-slate-500">Studied <PixelIcon icon={ICONS.check} className="size-3" /></span>
                      )}
                    </Button>
                  </li>
                );
              })}
          </ol>
        </section>
      ))}
      <DriveLessonCard />
    </div>
  );
}
