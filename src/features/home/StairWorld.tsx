import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../components/ui';
import { REGIONS, regionAt } from '../../domain/growth/growth';
import { drawWorld, H, SCALE, W } from './stair-art';

const SECONDS_PER_STAIR = 0.4;
// shortcut: rewards from before Phase 6 were never shown, so the first climb could be hundreds of stairs;
// at most this many are played and the rest are jumped. Revisit if long climbs should play in full.
const MAX_PLAYED = 20;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Announced with aria-live, not role="status": Home keeps one status line for its notices.
/**
 * The stair world on Home (docs/13 4). Climbs from `from` to `to` once, then calls onDone (also on Skip).
 * With reduced motion the result is shown at once. The rest of the screen stays usable meanwhile.
 */
export function StairWorld({ from, to, onDone, topLeft, topRight, children }: {
  from: number;
  to: number;
  onDone: () => void;
  topLeft: ReactNode;
  topRight?: ReactNode;
  /** Floated at the bottom of the world (D-034). */
  children: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [climbing, setClimbing] = useState(from < to && !reducedMotion());
  const done = useRef(onDone);
  done.current = onDone;
  const atRef = useRef(climbing ? Math.max(from, to - MAX_PLAYED) : to);
  const [shown, setShown] = useState(Math.floor(atRef.current));

  useEffect(() => {
    // Nothing to play (or reduced motion): the climb counts as shown right away.
    if (!climbing && from < to) done.current();
  }, []);

  useEffect(() => {
    const g = canvas.current?.getContext('2d');
    if (!g) return;
    let frame = 0;
    let last = performance.now();
    const loop = (time: number) => {
      const dt = Math.max(0, time - last) / 1000; // the first frame's time can be earlier than performance.now()
      last = time;
      if (atRef.current < to && climbing) {
        atRef.current = Math.min(to, atRef.current + dt / SECONDS_PER_STAIR);
        setShown(Math.floor(atRef.current));
        if (atRef.current >= to) {
          setClimbing(false);
          done.current();
        }
      }
      drawWorld(g, atRef.current, time / 1000, climbing && atRef.current < to);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [climbing, to]);

  function skip() {
    atRef.current = to;
    setShown(to);
    setClimbing(false);
    done.current();
  }

  const region = regionAt(shown);
  const next = REGIONS[region + 1];
  const reached = regionAt(from) < regionAt(to) && !climbing;
  return (
    <section aria-label="Stair world" className="relative flex min-h-[32rem] flex-1 flex-col justify-between gap-3 overflow-hidden p-4 pt-[calc(1rem+var(--top-inset))]">
      <canvas
        ref={canvas}
        width={W * SCALE}
        height={H * SCALE}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover [image-rendering:pixelated]"
      />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-start">
        <div className="justify-self-start">{topLeft}</div>
        <div className="text-center">
          <p data-testid="stairs" className="world-title text-3xl">
            {shown}<span className="block text-base"> stairs</span>
          </p>
          {/* Says what the side gauge counts toward (D-071). */}
          {next && <p className="hud mt-1 text-xs">{next.from - shown} to {next.name}</p>}
        </div>
        <div className="justify-self-end">{topRight}</div>
      </div>
      {next && (
        <div className="absolute top-28 right-3 bottom-52 flex w-9 flex-col items-center gap-1 rounded-full bg-white/85 py-2 text-xs font-extrabold text-slate-600">
          <span aria-hidden="true">{next.from}</span>
          <div className="flex w-2.5 flex-1 flex-col justify-end overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="To the next region"
            aria-orientation="vertical" aria-valuemin={REGIONS[region]!.from} aria-valuemax={next.from} aria-valuenow={shown}>
            <div className="w-full bg-[#2fae68]" style={{ height: `${((shown - REGIONS[region]!.from) / (next.from - REGIONS[region]!.from)) * 100}%` }} />
          </div>
          <span aria-hidden="true">{REGIONS[region]!.from}</span>
        </div>
      )}
      <div className="relative flex flex-col items-center gap-2">
        {climbing && <Button onClick={skip}>Skip</Button>}
        {climbing && <p aria-live="polite" className="sr-only">Climbing {to - from} stairs</p>}
        {reached && <p aria-live="polite" className="hud">New region reached: {REGIONS[regionAt(to)]!.name}</p>}
        {children}
      </div>
    </section>
  );
}
