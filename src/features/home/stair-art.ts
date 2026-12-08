// Stair world graphics drawn in code (D-021, D-045): five regions from Korean tales, rising from day into night
// and a golden dawn. Background layers scroll at different speeds while climbing (parallax). The screen only
// calls drawWorld().

import { regionAt } from '../../domain/growth/growth';

export const W = 164;
export const H = 300;
/** The canvas is SCALE times W×H: positions snap to a quarter pixel, so shapes stay blocky but motion is smooth. */
export const SCALE = 4;
const ZOOM = 2;
const STEP_X = 16;
const STEP_Y = 11;
const BASE = 165; // the traveler's screen row, in W×H units

/** Original traveler in a yellow raincoat, 12×15; letters map to PALETTE. */
export const SPRITE = ['....hhhh....', '..hhhhhhhh..', '.hhhhhhhhhh.', '...kkkkkk...', '..kffffffk..', '..ffeffeff..', '..fpffffpf..', '...ffffff...', '..yyyyyyyy..', '.yyyywwyyyy.', 'ffyyyyyyyyff', '..yyyyyyyy..', '..yyyyyyyy..', '...bb..bb...', '..bbb..bbb..'];
export const PALETTE: Record<string, string> = { h: '#1f6f5c', k: '#4a3326', f: '#fbd5b0', e: '#1d2330', p: '#f29b8a', y: '#ffcb2e', w: '#fff3bd', b: '#274b6d' };
/** Legs while walking: the last two sprite rows, one foot raised in turn. */
const LEGS = { idle: SPRITE.slice(13), a: ['..bbb..bb...', '.......bbb..'], b: ['...bb..bbb..', '..bbb.......'] };

// Per region (REGIONS order): sky top/bottom, cloud tint and stair material. The sky blends between region centres.
const SKY = [['#74c9ee', '#e4f6fb'], ['#6a7fc1', '#ffd9b0'], ['#1c1f4d', '#8a5a9c'], ['#070b24', '#26356b'], ['#ffcf6b', '#fff4d6']] as const;
const CLOUD = ['#ffffff', '#ffe6d5', '#c9b3e6', '#4d5d9a', '#fff3c4'];
const CENTER = [15, 65, 150, 275, 400];
const STAIR = [
  { top: '#59c36a', face: '#b9825a', edge: '#8d5d3d' },
  { top: '#aab3b8', face: '#7a848a', edge: '#555d62' },
  { top: '#e0aa6e', face: '#b27a42', edge: '#7a4a24' },
  { top: '#8ff0cf', face: '#43b394', edge: '#2a7d66' },
  { top: '#fff0a0', face: '#e8b035', edge: '#b07a12' },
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

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixRgb = (a: string, b: string, t: number) => rgb(a).map((v, i) => v + (rgb(b)[i]! - v) * t);
const css = (c: number[]) => `rgb(${c.map(Math.round).join()})`;
/** The two neighbouring region colours around `at` and how far between them. */
function blend(list: readonly string[], at: number): [string, string, number] {
  const i = CENTER.findLastIndex((c) => at >= c);
  if (i < 0) return [list[0]!, list[0]!, 0];
  if (i >= list.length - 1) return [list.at(-1)!, list.at(-1)!, 0];
  return [list[i]!, list[i + 1]!, clamp((at - CENTER[i]!) / (CENTER[i + 1]! - CENTER[i]!), 0, 1)];
}

const R = seeded(7);
const stars = Array.from({ length: 90 }, () => ({ x: R() * W, y: R() * H, f: 0.03 + R() * 0.07, p: R() * 6 }));
const clouds = Array.from({ length: 70 }, () => ({ alt: R() * 440, x: R() * (W + 40) - 30, f: 0.45 + R() * 0.6, s: 0.55 + R() * 0.8 }));
const wisps = Array.from({ length: 14 }, () => ({ alt: R() * 440, x: R() * W, f: 1.35 + R() * 0.4, s: 1.4 + R() * 0.8 }));
function ridge(seed: number, amp: number, step: number) {
  const r = seeded(seed);
  const pts: [number, number][] = [];
  for (let x = -8; x <= W + 8; x += step) pts.push([x, amp * (0.35 + r() * 0.65)]);
  return pts;
}
const RIDGES = [
  { alt: 78, f: 0.2, col: '#8f9fd0', pts: ridge(3, 44, 14) },
  { alt: 68, f: 0.3, col: '#6d7fba', pts: ridge(5, 38, 12) },
  { alt: 58, f: 0.45, col: '#4a5a96', pts: ridge(9, 30, 10) },
];
const SHOOT = Array.from({ length: 4 }, (_, i) => ({ x: R() * W, y: R() * 160, p: i * 1.7 }));

let g: CanvasRenderingContext2D;
const px = (x: number, y: number, w: number, h: number) => g.fillRect(Math.round(x * SCALE) / SCALE, Math.round(y * SCALE) / SCALE, w, h);
/** Screen row of something at stair height `alt` in a layer that moves `f` times as fast as the stairs. */
const sy = (alt: number, at: number, f: number) => BASE - (alt - at) * STEP_Y * ZOOM * f;

function step(x: number, y: number, st: (typeof STAIR)[number]) {
  g.fillStyle = st.face;
  px(x, y + 1, 14, 3);
  g.fillStyle = st.top;
  px(x - 1, y - 1, 16, 2);
  px(x + 2, y + 1, 1, 1);
  g.fillStyle = st.edge;
  px(x, y + 4, 14, 1);
}
function cloud(x: number, y: number, s: number, col: string, a: number) {
  g.globalAlpha = a;
  g.fillStyle = col;
  px(x, y, 40 * s, 6 * s);
  px(x + 8 * s, y - 5 * s, 22 * s, 5 * s);
  g.globalAlpha = 1;
}
function disc(cx: number, cy: number, r: number, col: string) {
  g.fillStyle = col;
  for (let yy = -r; yy <= r; yy++) {
    const w = Math.floor(Math.sqrt(r * r - yy * yy));
    px(cx - w, cy + yy, w * 2, 1);
  }
}

/** Region 2: mountain ridges with snow caps, pines and a tiger. */
function ridges(at: number) {
  for (const L of RIDGES) {
    const y = sy(L.alt, at, L.f);
    if (y < -80 || y - 60 > H) continue;
    g.fillStyle = L.col;
    g.beginPath();
    g.moveTo(-10, H + 400);
    for (const [x, h] of L.pts) g.lineTo(x, y - h);
    g.lineTo(W + 10, H + 400);
    g.closePath();
    g.fill();
    const peak = Math.max(...L.pts.map((p) => p[1]));
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (const [x, h] of L.pts) if (h > peak * 0.82) px(x - 1, y - h, 3, 2);
  }
  const y = sy(58, at, 0.45);
  const top = RIDGES[2]!.pts;
  g.fillStyle = '#243062';
  for (const k of [2, 6, 10, 13]) {
    const [x, h] = top[k]!;
    px(x - 1, y - h - 5, 2, 5);
    px(x - 3, y - h - 8, 6, 3);
    px(x - 2, y - h - 11, 4, 3);
  }
  const [x, h] = top[8]!;
  const ty = y - h;
  g.fillStyle = '#e9a23b';
  px(x - 6, ty - 6, 12, 4);
  px(x + 4, ty - 9, 4, 4);
  px(x - 7, ty - 3, 2, 3);
  px(x + 4, ty - 3, 2, 3);
  px(x - 9, ty - 7, 3, 1);
  g.fillStyle = '#2b1a0c';
  px(x - 3, ty - 6, 1, 4);
  px(x + 1, ty - 6, 1, 4);
}

/** Region 3: the moon with the rabbit pounding rice cakes and the osmanthus tree. */
function moon(at: number) {
  const cy = sy(140, at, 0.12);
  if (cy < -50 || cy > H + 50) return;
  disc(106, cy, 38, 'rgba(255,244,200,.18)');
  disc(106, cy, 32, '#fff4c8');
  disc(103, cy - 4, 4, '#f0e3ad');
  disc(116, cy + 12, 5, '#f0e3ad');
  g.fillStyle = '#d8c98c';
  px(98, cy - 18, 3, 9);
  px(104, cy - 19, 3, 10);
  px(96, cy - 9, 12, 9);
  px(94, cy - 4, 5, 4);
  px(110, cy - 4, 6, 8);
  px(100, cy + 1, 3, 2);
  g.fillStyle = '#9a8a58';
  px(110, cy + 4, 12, 7);
  px(108, cy - 2, 2, 7);
  g.fillStyle = '#b9a574';
  px(77, cy + 12, 2, 16);
  disc(78, cy + 6, 8, '#c5b383');
  disc(72, cy + 10, 5, '#c5b383');
}

/** Region 4: the magpie bridge across the Milky Way, the herd boy and the weaver at its ends. */
function bridge(at: number) {
  const by = sy(245, at, 0.35);
  if (by < -60 || by > H + 60) return;
  g.fillStyle = 'rgba(160,190,255,.15)';
  px(0, by - 36, W, 8);
  for (let x = 0; x <= W; x += 2) {
    const k = (x - 82) / 90;
    const y = by + 36 * k * k - 28;
    g.fillStyle = '#dff0ff';
    px(x, y, 2, 3);
    g.fillStyle = 'rgba(223,240,255,.55)';
    if (x % 8 === 0) px(x, y - 8, 1, 8);
  }
  g.fillStyle = '#ff7a8a';
  px(8, by - 14, 3, 6);
  g.fillStyle = '#7aa8ff';
  px(W - 12, by - 14, 3, 6);
}

/** Region 5: palace halls with dancheong eaves and lanterns. */
function palace(at: number, t: number) {
  const py = sy(365, at, 0.4);
  if (py < -90 || py > H + 80) return;
  const roof = (cx: number, y: number, w: number, h: number) => {
    for (let r = 0; r < h; r++) {
      const ww = w - r * (w / h) * 0.85;
      g.fillStyle = r < 2 ? '#ffd45a' : '#2b3a55';
      px(cx - ww / 2, y + r * 2, ww, 2);
    }
    g.fillStyle = '#2b3a55';
    px(cx - w / 2 - 3, y + h * 2 - 3, 4, 2);
    px(cx + w / 2 - 1, y + h * 2 - 3, 4, 2);
    g.fillStyle = '#2fa38a';
    px(cx - w / 2 + 2, y + h * 2, w - 4, 3);
    g.fillStyle = '#c8432f';
    for (let k = 0; k < 5; k++) px(cx - w / 2 + 6 + k * ((w - 14) / 4), y + h * 2 + 3, 3, 14);
  };
  g.fillStyle = 'rgba(255,230,150,.35)';
  px(0, py + 20, W, 60);
  roof(82, py - 24, 86, 10);
  roof(26, py - 6, 40, 6);
  roof(138, py - 6, 40, 6);
  g.fillStyle = '#d9b36a';
  px(8, py + 22, 148, 3);
  [[40, 4], [82, 8], [124, 4]].forEach(([x, k], i) => {
    g.fillStyle = `rgba(255,120,80,${0.7 + 0.3 * Math.sin(t * 3 + i)})`;
    px(x!, py + 26 + k!, 4, 5);
  });
}

/** The traveler: legs take turns while hopping, a small crouch at take-off and landing, facing the way it goes. */
function traveler(tx: number, ty: number, at: number, moving: boolean, face: number) {
  const base = Math.floor(at);
  const frac = at - base;
  const airborne = moving && frac > 0.12 && frac < 0.88;
  const legs = airborne ? (base % 2 ? LEGS.a : LEGS.b) : LEGS.idle;
  const dy = moving && !airborne ? 1 : 0;
  [...SPRITE.slice(0, 13), ...legs].forEach((row, r) =>
    [...row].forEach((c, k) => {
      if (!PALETTE[c]) return;
      g.fillStyle = PALETTE[c]!;
      px(tx + 1 + (face > 0 ? k : 11 - k), ty - 16 + r + dy, 1, 1);
    }),
  );
}

let face = 1;

/**
 * The world with the traveler at stair `at` (a fraction while moving between two stairs), `t` seconds in.
 * `moving` is true while a climb plays. The context must belong to a canvas of W×H times SCALE.
 */
export function drawWorld(ctx: CanvasRenderingContext2D, at: number, t: number, moving: boolean) {
  g = ctx;
  g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  const [ta, tb, tt] = blend(SKY.map((s) => s[0]), at);
  const [ba, bb, bt] = blend(SKY.map((s) => s[1]), at);
  const top = mixRgb(ta, tb, tt);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, css(top));
  sky.addColorStop(1, css(mixRgb(ba, bb, bt)));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // Stars come out as the sky darkens.
  const night = clamp(1 - (0.3 * top[0]! + 0.59 * top[1]! + 0.11 * top[2]!) / 110, 0, 1);
  if (night > 0) {
    g.fillStyle = '#fff6c9';
    for (const s of stars) {
      const y = (((s.y + at * STEP_Y * ZOOM * s.f) % H) + H) % H;
      g.globalAlpha = night * (0.55 + 0.45 * Math.sin(t * 2 + s.p));
      px(s.x, y, 1, 1);
    }
    g.globalAlpha = 1;
  }
  ridges(at);
  moon(at);
  bridge(at);
  palace(at, t);
  const [ca, cb, ct] = blend(CLOUD, at);
  const tint = css(mixRgb(ca, cb, ct));
  for (const c of clouds) {
    const y = sy(c.alt, at, c.f);
    if (y > -20 && y < H + 10) cloud(c.x + Math.sin(t * 0.5 + c.alt) * 3, y, c.s, tint, night > 0.6 ? 0.35 : 0.95);
  }
  // Shooting stars around the Milky Way.
  const m = clamp((at - 170) / 40, 0, 1) * clamp((420 - at) / 60, 0, 1);
  if (m > 0) {
    g.fillStyle = '#fff';
    for (const s of SHOOT) {
      const k = ((t + s.p) % 4) / 4;
      if (k > 0.25) continue;
      const q = k / 0.25;
      g.globalAlpha = m * (1 - q);
      for (let i = 0; i < 8; i++) px(s.x - q * 70 + i * 3, s.y + q * 40 - i * 1.6, 3, 1);
    }
    g.globalAlpha = 1;
  }

  // Stairs and traveler, close up.
  const base = Math.floor(at);
  const frac = at - base;
  const x0 = xOf(base);
  const tx = x0 + (xOf(base + 1) - x0) * frac;
  const ty = -(base + frac) * STEP_Y - Math.sin(frac * Math.PI) * 5; // a hop between stairs
  const camX = tx - W / ZOOM / 2 + 7;
  const camY = ty - (H / ZOOM) * 0.55; // above the floating buttons
  if (moving) face = Math.sign(xOf(base + 1) - x0) || face;
  g.save();
  g.scale(ZOOM, ZOOM);
  for (let i = Math.max(0, base - 10); i <= base + 18; i++) {
    const x = xOf(i) - camX;
    const y = -i * STEP_Y - camY;
    const region = regionAt(i);
    if (region === 4) {
      g.fillStyle = 'rgba(255,230,120,.25)';
      px(x - 3, y - 3, 20, 10);
    }
    step(x, y, STAIR[region]!);
  }
  traveler(tx - camX, ty - camY, at, moving, face);
  g.restore();
  // Foreground wisps: the fastest layer, in front of the stairs.
  for (const w of wisps) {
    const y = sy(w.alt, at, w.f);
    if (y > -20 && y < H + 10) cloud(w.x + Math.sin(t * 0.7 + w.alt) * 4, y, w.s, tint, 0.28);
  }
}
