import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { REGIONS, regionAt } from '../../domain/growth/growth';
import { drawWorld, H, W } from './stair-art';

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
export function StairWorld({ from, to, onDone }: { from: number; to: number; onDone: () => void }) {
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
      drawWorld(g, atRef.current, regionAt(Math.floor(atRef.current)), time / 1000);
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
    <section aria-label="Stair world" className="space-y-1">
      {/* Height capped so Start stays on a short phone screen; the sides crop and the traveler stays centred. */}
      <canvas
        ref={canvas}
        width={W}
        height={H}
        aria-hidden="true"
        className="h-[32dvh] w-full rounded-2xl shadow-md object-cover [image-rendering:pixelated]"
      />
      <p className="text-xs text-slate-600">Temporary graphics</p>
      <p className="flex justify-between">
        <b data-testid="stairs">{shown} stairs</b>
        <span>{REGIONS[region]!.name}</span>
      </p>
      {next && (
        <div className="h-2 overflow-hidden rounded bg-slate-200" role="progressbar" aria-label="To the next region"
          aria-valuemin={REGIONS[region]!.from} aria-valuemax={next.from} aria-valuenow={shown}>
          <div className="h-full bg-green-600" style={{ width: `${((shown - REGIONS[region]!.from) / (next.from - REGIONS[region]!.from)) * 100}%` }} />
        </div>
      )}
      <p className="text-sm text-slate-600">{next ? `${next.from - shown} stairs to ${next.name}` : 'The stairs go on.'}</p>
      {climbing && <Button onClick={skip}>Skip</Button>}
      {climbing && <p aria-live="polite" className="sr-only">Climbing {to - from} stairs</p>}
      {reached && <p aria-live="polite">New region reached: {REGIONS[regionAt(to)]!.name}</p>}
    </section>
  );
}
