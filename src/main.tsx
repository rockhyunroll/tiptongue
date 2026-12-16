import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { DemoPanel } from './features/demo/DemoPanel';
import '@fontsource/noto-serif-kr/500.css';
import '@fontsource/noto-serif-kr/700.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './index.css';

// PC phone frame only (index.css): page zoom would shrink the CSS viewport and drop the frame, so Ctrl+wheel and
// Ctrl +/- are ignored there. Phones keep pinch zoom (it does not change the layout, and some people need it).
// shortcut: the browser menu's zoom cannot be blocked by a page; a zoom already saved for the site stays (Ctrl+0 resets it).
const framed = matchMedia('(min-width: 640px) and (min-height: 500px)');
window.addEventListener('wheel', (e) => framed.matches && e.ctrlKey && e.preventDefault(), { passive: false });
window.addEventListener('keydown', (e) => framed.matches && (e.ctrlKey || e.metaKey) && ['+', '=', '-', '_'].includes(e.key) && e.preventDefault());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The demo is served under a sub-path on GitHub Pages (D-038). */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
      <DemoPanel />
    </BrowserRouter>
  </StrictMode>,
);
