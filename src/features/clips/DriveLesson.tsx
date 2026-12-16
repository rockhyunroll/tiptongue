import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/ui';
import { study } from '../app-study';

type Overview = Awaited<ReturnType<typeof study.overview>>;

const REASONS = {
  goalDone: 'Today’s goal is done.',
  limit: 'You have used today’s 5 free words.',
  nothing: 'You have studied every expression in this lesson. They come back in your reviews.',
  locked: 'This lesson is not available on your plan.',
};

/** The video lesson's card (D-062): on the Lessons screen (D-065), and on the Videos tab in VITE_VIDEOS=1 builds (D-064). */
export function DriveLessonCard() {
  const [data, setData] = useState<Overview | null>(null);
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    study.overview().then(setData, () => setNotice('Could not open local storage.'));
  }, []);

  const today = data?.active.find((s) => s.learningDate === data.date);
  const mine = today?.type === 'videoLesson' ? today : undefined;
  const blocked = !!today && !mine;

  async function start() {
    try {
      const result = await study.start('videoLesson');
      if ('session' in result) navigate(`/study/${result.session.sessionId}`);
      else setNotice(REASONS[result.reason]);
    } catch (error) {
      console.error(error);
      setNotice('Could not start. Try again.');
    }
  }

  return (
    <section className="space-y-2" aria-labelledby="drive-title">
      <h2 id="drive-title" className="section-title">Learn with K-pop videos</h2>
      <Button
        className="min-h-13 w-full"
        disabled={!data || blocked}
        aria-describedby={blocked ? 'drive-blocked' : undefined}
        onClick={() => (mine ? navigate(`/study/${mine.sessionId}`) : void start())}
      >
        <span className="block">Korean on the road · V’s Drive Vlog</span>
        <span className="block text-xs font-semibold text-slate-600">
          {mine ? `Continue (${Object.keys(mine.completed).length}/${mine.target})` : 'Listen to the original, then answer'}
        </span>
      </Button>
      {blocked && (
        <p id="drive-blocked" className="text-center text-xs font-semibold text-slate-700">
          Finish or end your current study session to start this lesson.
        </p>
      )}
      {notice && <p role="status" className="rounded-2xl bg-white px-4 py-2 text-center">{notice}</p>}
    </section>
  );
}
