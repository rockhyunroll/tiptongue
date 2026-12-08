import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { PALETTE, SPRITE } from '../features/home/stair-art';

export function Button({ primary, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" className={`btn ${primary ? 'btn-primary' : 'btn-plain'} ${className}`} {...props} />;
}

/** The stair world's traveler, so every screen shows the same character. */
export function Mascot({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 11" shapeRendering="crispEdges" aria-hidden="true" className={`mx-auto ${className}`}>
      {SPRITE.flatMap((row, y) =>
        [...row].map((c, x) => PALETTE[c] && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={PALETTE[c]} />),
      )}
    </svg>
  );
}

export function SampleNotice() {
  return (
    <p className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">
      Draft content, not yet reviewed. Development build.
    </p>
  );
}

/** Marks a simulated, example or virtual screen (docs/01): it must never pass for a real feature. */
export function SimNotice({ children }: { children: ReactNode }) {
  return (
    <p data-sim className="rounded bg-amber-100 px-2 py-1 text-sm text-amber-900">
      {children}
    </p>
  );
}
