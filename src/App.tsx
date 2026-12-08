import type { ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import { Home } from './features/home/Home';
import { League } from './features/league/League';
import { Report } from './features/report/Report';
import { Settings } from './features/profile/Settings';
import { Sources } from './features/profile/Sources';
import { Account, Character, Checkout, Plans } from './features/profile/Simulated';
import { ExportData, ResetData } from './features/profile/YourData';
import { ChooseLevel, DailyGoal, InputTrial, LevelCheck, Welcome } from './features/onboarding/Onboarding';
import { StudyPage } from './features/study/Study';
import { SavedWords, WordDetail, Words, WordsPreview } from './features/words/Words';

const tabs = [
  { path: '/', label: 'Home' },
  { path: '/words', label: 'Words' },
  { path: '/league', label: 'League' },
  { path: '/report', label: 'Report' },
  { path: '/profile', label: 'Profile' },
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
  '/words': <Words />,
  '/league': <League />,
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
        <Route path="/welcome/check" element={<LevelCheck />} />
        <Route path="/welcome/input" element={<InputTrial />} />
        <Route path="/welcome/goal" element={<DailyGoal />} />
      </Routes>
    );
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex-1 p-4">
        <Routes>
          {tabs.map((t) => (
            <Route key={t.path} path={t.path} element={screens[t.path] ?? <Placeholder title={t.label} />} />
          ))}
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
      <nav aria-label="Main" className="grid grid-cols-5 border-t">
        {tabs.map((t) => (
          <NavLink
            key={t.path}
            to={t.path}
            end={t.path === '/'}
            className={({ isActive }) => `py-3 text-center text-sm ${isActive ? 'font-bold underline' : ''}`}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
