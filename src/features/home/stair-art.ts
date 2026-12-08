// Temporary graphics drawn in code (D-021: cloud garden, zigzag, close-up). Replace this file with the final
// pixel art in the design phase; the screen only calls drawWorld().

export const W = 164;
export const H = 180;
const ZOOM = 3;
const STEP_X = 9;
const STEP_Y = 6;

/** Original traveler in a yellow raincoat, 8×11; letters map to PALETTE. */
export const SPRITE = ['..hhhh..', '.hhhhhh.', '..ffff..', '..fefe..', '..ffff..', '.aaaaaa.', 'aabbbbaa', 'f.bbbb.f', '..bbbb..', '..c..c..', '.cc..cc.'];
export const PALETTE: Record<string, string> = { h: '#065f46', f: '#fcd9b6', e: '#1e293b', a: '#facc15', b: '#facc15', c: '#065f46' };

/** Sky colours per region; regions 2–5 have no scenery yet (D-021), only another sky. */
const SKIES = [
  ['#a5f3fc', '#ecfccb'],
  ['#fbcfe8', '#bae6fd'],
  ['#c7d2fe', '#fef3c7'],
  ['#fed7aa', '#fde68a'],
  ['#1e3a8a', '#7dd3fc'],
];

/**
 * The stair path: it turns left or right after 1–6 stairs, from a fixed-seed sequence, so it never repeats a
 * pattern yet stair n is always in the same place. Grown on demand: the stairs never end.
 */
const path: number[] = [];
const rand = seeded(20261203);
let dir = 1;
let left = 0;
function xOf(i: number) {
  while (path.length <= i) {
    const x = path.at(-1) ?? 74;
    if (path.length) {
      if (--left <= 0 || x + dir * STEP_X < 10 || x + dir * STEP_X > 140) {
        dir = -dir;
        left = 1 + Math.floor(rand() * 6);
      }
      path.push(x + dir * STEP_X);
    } else {
      left = 1 + Math.floor(rand() * 6);
      path.push(x);
    }
  }
  return path[i]!;
}

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const stairX = xOf;

const px = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => g.fillRect(Math.round(x), Math.round(y), w, h);

function step(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#86efac';
  px(g, x, y - 1, 10, 1);
  g.fillStyle = '#a8a29e';
  px(g, x, y, 10, 3);
  g.fillStyle = '#78716c';
  px(g, x, y + 3, 10, 1);
  g.fillStyle = '#fff';
  px(g, x - 2, y + 4, 14, 2);
}

/** The world with the traveler at stair `at` (a fraction while moving between two stairs), `t` seconds in. */
export function drawWorld(g: CanvasRenderingContext2D, at: number, region: number, t: number) {
  const [top, bottom] = SKIES[region] ?? SKIES[0]!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, top!);
  sky.addColorStop(1, bottom!);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  for (const [x, y] of [[0, 150], [90, 120], [40, 70]] as const) {
    px(g, x + Math.sin(t + y) * 3, y, 40, 6);
    px(g, x + 8 + Math.sin(t + y) * 3, y - 5, 22, 5);
  }

  const base = Math.floor(at);
  const frac = at - base;
  const x0 = xOf(base);
  const tx = x0 + (xOf(base + 1) - x0) * frac;
  const ty = -(base + frac) * STEP_Y - Math.sin(frac * Math.PI) * 4; // a small hop between stairs
  const vw = W / ZOOM;
  const vh = H / ZOOM;
  const camX = tx - vw / 2 + 4;
  const camY = ty - vh * 0.72; // the traveler stays low on screen
  g.save();
  g.scale(ZOOM, ZOOM);
  for (let i = Math.max(0, base - 8); i <= base + 16; i++) step(g, xOf(i) - camX, -i * STEP_Y - camY);
  SPRITE.forEach((row, r) =>
    [...row].forEach((c, k) => {
      if (!PALETTE[c]) return;
      g.fillStyle = PALETTE[c]!;
      px(g, tx - camX + 1 + k, ty - camY - 11 + r, 1, 1);
    }),
  );
  g.restore();
}
