import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Button({ primary, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  const look = primary ? 'bg-slate-900 text-white' : 'border border-slate-400 bg-white';
  return <button type="button" className={`min-h-11 rounded-lg px-3 py-2 disabled:opacity-35 ${look} ${className}`} {...props} />;
}

export function SampleNotice() {
  return (
    <p className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">
      Sample content, not yet reviewed. Development build.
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
