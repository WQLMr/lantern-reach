// rng.js — deterministic randomness and small math helpers shared by every
// Lantern Reach system. A seeded generator keeps ?shot= scenes and sortie
// layouts identical between runs, which the screenshot harness relies on.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  // xorshift32: tiny, fast, good enough for scenery and weather jitter.
  return function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function hash01(n) {
  // Stable pseudo-random value for an integer index (mesa heights, bank
  // colours) without keeping any state around.
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const deg2rad = (deg) => (deg * Math.PI) / 180;
export const rad2deg = (rad) => (rad * 180) / Math.PI;

export function wrapDegrees(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function formatMoney(coins) {
  return `${Math.round(coins).toLocaleString('en-US')} ◉`;
}
