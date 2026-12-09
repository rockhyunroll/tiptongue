/** Traveler in a yellow raincoat with a hood, 26×30 (D-047); letters map to PALETTE. Drawn at half size in the world. */
export const SPRITE = [
  '........XXXXXXXXXX........',
  '......XXywwyyyywwyXX......',
  '.....XywwyyyyyyyywwyX.....',
  '....XyyyyyyyyyyyyyyyyX....',
  '...XYyyyyyyyyyyyyyyyyYX...',
  '..XYyyyyyyyyyyyyyyyyyyYX..',
  '..XYyYKKkkkkkkkkkkKKYyYX..',
  '..XYYkkkkkkkkkkkkkkkkYYX..',
  '..XYYkkffkffkkffkffkkYYX..',
  '..XYYkfKKffffffffKKfkYYX..',
  '..XYYffEEeffffffeEEffYYX..',
  '..XYYffeeeffffffeeeffYYX..',
  '..XYYpfiiEffffffEiifpYYX..',
  '..XYYppfffmffffmfffppYYX..',
  '..XYYsfffffmmmmfffffsYYX..',
  '...XXXXffffffffffffXXXX...',
  '.XXXYwwwwwwwDDwwwwwwwYXXX.',
  'XYyyYyyyyyyyttyyyyyyyYyyYX',
  'XYyyYyyyyyXyDDyXyyyyyYyyYX',
  'XYyyYyyyyyyyDDyyyyyyyYyyYX',
  'XYyyYDDDDyyyDDyyyDDDDYyyYX',
  'XYyyYYYYYyXyDDyXyYYYYYyyYX',
  'XDDDYDDDDyyyDDyyyDDDDYDDDX',
  'XfffDDDDDDDDDDDDDDDDDDfffX',
  'XsssXXXXBbbbXXbbbBXXXXsssX',
  '.XXX...XBbbbXXbbbBX...XXX.',
  '.......XBbbbXXbbbBX.......',
  '......XnNnnnXXnnnNnX......',
  '.....XNNNNNNXXNNNNNNX.....',
  '......XXXXXX..XXXXXX......',
];
export const PALETTE: Record<string, string> = { X: '#6b4310', k: '#4a3326', K: '#33231a', f: '#fbd5b0', s: '#eab68c', e: '#1d2330', i: '#5b3f7a', E: '#ffffff', p: '#f29b8a', m: '#b5524c', y: '#ffcb2e', Y: '#e5a91a', D: '#c98a0f', w: '#fff3bd', t: '#fff3bd', b: '#274b6d', B: '#1b3550', n: '#5a3b26', N: '#3b2616', r: '#d94b4b', M: '#7a2c2c' };

// Jump and idle frames derived from SPRITE (D-048). Every pose is FRAME_H rows tall, bottom-aligned, so the feet stay put.
export const FRAME_W = SPRITE[0]!.length;
export const FRAME_H = 33;
export type PoseName = 'idle' | 'bob' | 'blink' | 'crouch' | 'rise' | 'air' | 'fall' | 'land';

const BODY_ROWS = [19, 21]; // plain coat row and pocket row: removed to squash, repeated to stretch
const LEG_ROW = 23; // from the hem down

const HAPPY: Record<number, string> = {
  10: '..XYYfffeeffffffeefffYYX..',
  11: '..XYYfXeffeffffeffeXfYYX..',
  12: '..XYYpffffffffffffffpYYX..',
  14: '..XYYsfffffMMMMfffffsYYX..',
  15: '...XXXXffffrrrrffffXXXX...',
};
const EYE_COLS = [7, 16]; // left column of each 3-wide eye
const closed = (row: string, fill: string) => EYE_COLS.reduce((r, c) => r.slice(0, c) + fill.repeat(3) + r.slice(c + 3), row);
const BLINK: Record<number, string> = { 10: closed(SPRITE[10]!, 'f'), 11: closed(SPRITE[11]!, 'e'), 12: closed(SPRITE[12]!, 'f') };

const patch = (rows: string[], edits: Record<number, string>) => rows.map((r, i) => edits[i] ?? r);
/** Both legs `by` rows higher (columns between the hands), from the hem down; the rows below fall off the sprite. */
const tuck = (rows: string[], by: number) =>
  rows.map((row, r) => (r < LEG_ROW ? row : [...row].map((c, k) => (k >= 4 && k < 22 ? (rows[r + by]?.[k] ?? '.') : c)).join('')));
const resize = (rows: string[], delta: number) => {
  const out = [...rows];
  for (const at of BODY_ROWS.slice(0, Math.abs(delta)).reverse()) delta < 0 ? out.splice(at, 1) : out.splice(at, 0, rows[at]!);
  return out;
};
const frame = (rows: string[]) => [...Array<string>(FRAME_H - rows.length).fill('.'.repeat(FRAME_W)), ...rows];

export const POSES: Record<PoseName, string[]> = {
  idle: frame(SPRITE),
  bob: frame(resize(SPRITE, -1)),
  blink: frame(patch(SPRITE, BLINK)),
  crouch: frame(resize(SPRITE, -2)),
  rise: frame(resize(patch(SPRITE, HAPPY), 2)),
  air: frame(patch(tuck(SPRITE, 2), HAPPY)),
  fall: frame(resize(patch(SPRITE, HAPPY), 1)),
  land: frame(resize(SPRITE, -1)),
};

/** The pose for how far (0–1) a hop between two stairs has gone. */
export function hopPose(frac: number): PoseName {
  return frac < 0.12 ? 'crouch' : frac < 0.3 ? 'rise' : frac < 0.7 ? 'air' : frac < 0.88 ? 'fall' : 'land';
}

/** Idle animation at `t` seconds: a breath every 2.4 s, a blink every 3.5 s (they rarely coincide). */
export function idlePose(t: number): PoseName {
  if (t % 3.5 < 0.15) return 'blink';
  return t % 2.4 < 0.4 ? 'bob' : 'idle';
}
