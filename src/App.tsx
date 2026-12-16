import type { ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import { ClipList, ClipPage } from './features/clips/Clips';
import { Courses } from './features/courses/Courses';
import { LessonPage } from './features/clips/Lessons';
import { Home } from './features/home/Home';
import { Report } from './features/report/Report';
import { Settings } from './features/profile/Settings';
import { Sources } from './features/profile/Sources';
import { Account, Character, Checkout, Plans } from './features/profile/Simulated';
import { ExportData, ResetData } from './features/profile/YourData';
import { ChooseLevel, DailyGoal, InputTrial, Welcome } from './features/onboarding/Onboarding';
import { StudyPage } from './features/study/Study';
import { SavedWords, WordDetail, Words, WordsPreview } from './features/words/Words';

// Video experiments (D-049–D-057) are left out of the submission build (D-058). VITE_VIDEOS=1 builds them in;
// the build drops the code and data it does not reach when the flag is off.
const VIDEOS = import.meta.env.VITE_VIDEOS === '1';

const videos = { path: '/clips', label: 'Videos', icon: ['.......', '#######', '##.####', '##..###', '##.####', '#######', '.......'] };

// League is gone from the app (D-066); its stored weeks stay in the database untouched. K-culture lessons take
// the second place and Home sits in the middle. A VITE_VIDEOS=1 build adds the Videos tab at the end.
const tabs = [
  { path: '/words', label: 'Words', icon: ['.......', '###.###', '#..#..#', '#..#..#', '#..#..#', '###.###', '...#...'] },
  { path: '/courses', label: 'K-culture', icon: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'] },
  { path: '/', label: 'Home', icon: ['...#...', '..###..', '.#####.', '#######', '.##.##.', '.##.##.', '.##.##.'] },
  { path: '/report', label: 'Report', icon: ['.....##', '.....##', '...#.##', '...#.##', '##.#.##', '##.#.##', '##.#.##'] },
  { path: '/profile', label: 'Profile', icon: ['..###..', '..###..', '..###..', '.......', '.#####.', '#######', '#######'] },
  ...(VIDEOS ? [videos] : []),
];

function Placeholder({ title }: { title: string }) {
  return (
    <>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2">This screen is not built yet.</p>
    </>
  );
}

const screens: Record<string, ReactNode> = {
  '/': <Home />,
  '/courses': <Courses />,
  ...(VIDEOS && { '/clips': <ClipList /> }),
  '/words': <Words />,
  '/report': <Report />,
  '/profile': <Settings />,
};

export function App() {
  // No bottom menu while studying or during setup.
  const path = useLocation().pathname;
  if (path.startsWith('/study/') || path.startsWith('/welcome')) {
    return (
      <Routes>
        <Route path="/study/:sessionId" element={<StudyPage />} />
        <Route path="/welcome" element={<Welcome />} />
        <Route path="/welcome/level" element={<ChooseLevel />} />
        <Route path="/welcome/input" element={<InputTrial />} />
        <Route path="/welcome/goal" element={<DailyGoal />} />
      </Routes>
    );
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex flex-1 flex-col p-4">
        <Routes>
          {tabs.map((t) => (
            <Route key={t.path} path={t.path} element={screens[t.path] ?? <Placeholder title={t.label} />} />
          ))}
          {VIDEOS && <Route path="/clips/:clipId" element={<ClipPage />} />}
          {VIDEOS && <Route path="/lessons/:videoId" element={<LessonPage />} />}
          <Route path="/words/saved" element={<SavedWords />} />
          <Route path="/words/mistakes" element={<WordsPreview kind="mistakes" />} />
          <Route path="/words/topics" element={<WordsPreview kind="topics" />} />
          <Route path="/profile/account" element={<Account />} />
          <Route path="/profile/plans" element={<Plans />} />
          <Route path="/profile/checkout" element={<Checkout />} />
          <Route path="/profile/character" element={<Character />} />
          <Route path="/profile/export" element={<ExportData />} />
          <Route path="/profile/reset" element={<ResetData />} />
          <Route path="/profile/sources" element={<Sources />} />
          <Route path="/words/:wordId" element={<WordDetail />} />
          <Route path="*" element={<Placeholder title="Not found" />} />
        </Routes>
      </main>
      <nav aria-label="Main" className="sticky bottom-0 grid auto-cols-fr grid-flow-col gap-1 border-t border-hairline bg-white/80 backdrop-blur-xl p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
        {tabs.map((t) => (
          <NavLink
            key={t.path}
            to={t.path}
            end={t.path === '/'}
            className={({ isActive }) => `rounded-xl py-1.5 text-center text-xs ${isActive || (VIDEOS && t.path === '/clips' && path.startsWith('/lessons/')) ? 'font-bold text-primary' : 'text-ink-muted'}`}
          >
            <svg viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true" className="mx-auto my-1 size-5 fill-current">
              {t.icon.flatMap((row, y) => [...row].map((c, x) => c === '#' && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />))}
            </svg>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
