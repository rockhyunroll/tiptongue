import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';
import { PALETTE, SPRITE } from '../features/home/stair-art';

export function Button({ primary, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" className={`btn ${primary ? 'btn-primary' : 'btn-plain'} ${className}`} {...props} />;
}

/** 7 × 7 pixel icons, the same grid as the tab bar, so every icon on screen is one set (D-068). */
export const ICONS = {
  flame: ['...#...', '...##..', '..###..', '.#####.', '##.####', '##..###', '.#####.'],
  star: ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '##...##'],
  check: ['.......', '......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'],
  close: ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
  next: ['##.....', '.##....', '..##...', '...##..', '..##...', '.##....', '##.....'],
  prev: ['.....##', '....##.', '...##..', '..##...', '...##..', '....##.', '.....##'],
  play: ['#......', '###....', '#####..', '#######', '#####..', '###....', '#......'],
  speaker: ['....#..', '...##..', '####.#.', '####..#', '####.#.', '...##..', '....#..'],
  more: ['.......', '.......', '.......', '#..#..#', '.......', '.......', '.......'],
  mic: ['..###..', '..###..', '#.###.#', '#.###.#', '.#...#.', '..###..', '...#...'],
};

/** Decoration only: the text next to it names the control. Sizes stay whole multiples of 7 px (14, 21) so cells stay crisp. */
export function PixelIcon({ icon, className = 'size-3.5' }: { icon: readonly string[]; className?: string }) {
  return (
    <svg viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true" className={`inline-block shrink-0 fill-current align-[-0.125em] ${className}`}>
      {icon.flatMap((row, y) => [...row].map((c, x) => c === '#' && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />))}
    </svg>
  );
}

/** Back to the parent screen, at the top as in a phone app (D-071). */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} aria-label={`Back to ${label}`} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 font-semibold text-primary">
      <PixelIcon icon={ICONS.prev} /> {label}
    </Link>
  );
}

/** The stair world's traveler, so every screen shows the same character. */
export function Mascot({ className = '' }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${SPRITE[0]!.length} ${SPRITE.length}`} shapeRendering="crispEdges" aria-hidden="true" className={`mx-auto ${className}`}>
      {SPRITE.flatMap((row, y) =>
        [...row].map((c, x) => PALETTE[c] && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={PALETTE[c]} />),
      )}
    </svg>
  );
}

/** Marks a simulated, example or virtual screen (docs/01): it must never pass for a real feature. */
export function SimNotice({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <p data-sim className={small ? 'text-center text-xs text-slate-500' : 'rounded bg-amber-100 px-2 py-1 text-sm text-amber-900'}>
      {children}
    </p>
  );
}

export type Provider = 'google' | 'apple';
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', apple: 'Apple' };

// Logo marks as published in Google's sign-in branding guidelines and Apple's HIG; not redrawn (D-039).
const GOOGLE_G = (
  <svg viewBox="0 0 48 48" aria-hidden="true" className="size-5">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
const APPLE_LOGO = (
  <svg viewBox="0 0 814 1000" aria-hidden="true" className="size-5 fill-current">
    <path d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z" />
  </svg>
);

/** Sign-in button in the provider's own style. Simulated: no request leaves the app (D-030, D-039). */
export function ProviderButton({ provider, onClick }: { provider: Provider; onClick: () => void }) {
  const style = provider === 'google' ? 'border border-[#747775] bg-white text-[#1f1f1f]' : 'bg-black text-white';
  return (
    <button type="button" onClick={onClick} className={`flex min-h-11 w-full items-center justify-center gap-3 rounded-full px-4 font-medium ${style}`}>
      {provider === 'google' ? GOOGLE_G : APPLE_LOGO}
      Continue with {PROVIDER_NAME[provider]}
    </button>
  );
}
