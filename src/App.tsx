import type { ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import { Home } from './features/home/Home';
import { Settings } from './features/profile/Settings';
import { StudyPage } from './features/study/Study';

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

const screens: Record<string, ReactNode> = { '/': <Home />, '/profile': <Settings /> };

export function App() {
  // No bottom menu while studying.
  if (useLocation().pathname.startsWith('/study/')) {
    return (
      <Routes>
        <Route path="/study/:sessionId" element={<StudyPage />} />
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
          <Route path="*" element={<Placeholder title="Not found" />} />
        </Routes>
      </main>
      <nav aria-label="Main" className="grid grid-cols-5 border-t">
        {tabs.map((t) => (
          <NavLink
            key={t.path}
            to={t.path}
            end
            className={({ isActive }) => `py-3 text-center text-sm ${isActive ? 'font-bold underline' : ''}`}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
