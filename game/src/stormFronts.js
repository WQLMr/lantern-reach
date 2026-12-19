// stormFronts.js — the three storm fronts of the Shattered Coast and the
// weather each one throws at a mail run. A front owns the palette, the
// crosswind, the turbulence and how many storm cells a sortie must thread.
// Sorties reference a front by id; the flight model and renderer read the
// same numbers, so what you see (rain, lightning, dark cells) is exactly
// what pushes the plane around.

import { hash01, clamp } from './rng.js';

export const STORM_FRONTS = [
  {
    id: 'amber-reach',
    name: 'Front I — Amber Reach',
    tagline: 'Golden water, honest wind. Learn the coast before it turns.',
    sorties: [1, 2, 3, 4],
    crosswind: 2.2, // m/s of steady lateral push
    gust: 1.6, // extra sinusoidal gust amplitude, m/s
    turbulence: 0.25, // 0..1 multiplier on in-cell jolts
    stormCells: 1,
    cellRadius: 260,
    rain: 0.15,
    palette: {
      skyTop: '#2e4a7a', skyMid: '#7d86b8', skyLow: '#f2b879', horizon: '#ffd9a0',
      sun: '#fff3c4', waterDeep: '#175263', waterShine: '#f7c873',
      mesaFar: '#8a6a8e', mesaNear: '#6e4a5e', cliffLit: '#c47b52', cliffShade: '#7a4a44',
      sand: '#e0aa6e', cloud: '#f6e3c8', cloudShade: '#b98aa0',
    },
  },
  {
    id: 'glass-squall',
    name: 'Front II — Glass Squall',
    tagline: 'The light goes green-grey and the rain arrives sideways.',
    sorties: [5, 6, 7, 8],
    crosswind: 4.6,
    gust: 3.4,
    turbulence: 0.55,
    stormCells: 2,
    cellRadius: 330,
    rain: 0.55,
    palette: {
      skyTop: '#22354f', skyMid: '#4d6a7d', skyLow: '#c9a06b', horizon: '#e8c48d',
      sun: '#ffe9b8', waterDeep: '#123f4a', waterShine: '#e9b96a',
      mesaFar: '#5d5a78', mesaNear: '#4c3f55', cliffLit: '#a86648', cliffShade: '#5f3d3c',
      sand: '#c99a63', cloud: '#d8cdb4', cloudShade: '#6d6a80',
    },
  },
  {
    id: 'the-shattering',
    name: 'Front III — The Shattering',
    tagline: 'Glass rain, black cells, and the last lanterns on the coast.',
    sorties: [9, 10, 11, 12],
    crosswind: 7.2,
    gust: 5.6,
    turbulence: 0.9,
    stormCells: 3,
    cellRadius: 410,
    rain: 0.9,
    palette: {
      skyTop: '#141e33', skyMid: '#33455e', skyLow: '#8a6a58', horizon: '#c99a6b',
      sun: '#f4d9a0', waterDeep: '#0d2f3a', waterShine: '#d9a45c',
      mesaFar: '#3e3c55', mesaNear: '#332b40', cliffLit: '#8a563e', cliffShade: '#46302f',
      sand: '#a87f52', cloud: '#a89a90', cloudShade: '#3c3a4c',
    },
  },
];

export function frontForSortie(sortieNumber) {
  return STORM_FRONTS.find((f) => f.sorties.includes(sortieNumber)) ?? STORM_FRONTS[0];
}

// Crosswind at a point in the run: steady push plus a slow gust wave plus
// a sharp extra shove inside a storm cell. Signed: positive blows the
// plane toward +x (starboard shore).
export function crosswindAt(front, z, timeSeconds, inCell) {
  const gustWave = Math.sin(z * 0.0016 + timeSeconds * 0.35) * front.gust;
  const cellShove = inCell ? front.gust * 1.8 * Math.sin(timeSeconds * 1.7) : 0;
  return front.crosswind + gustWave + cellShove;
}

// Place this sortie's storm cells along the route. Deterministic from the
// sortie number so the briefing, the minimap and the flight agree.
export function placeStormCells(sortie, routeLength) {
  const front = frontForSortie(sortie.number);
  const cells = [];
  const count = sortie.stormCells ?? front.stormCells;
  for (let i = 0; i < count; i += 1) {
    const t = (i + 1) / (count + 1);
    const jitter = (hash01(sortie.number * 131 + i * 17) - 0.5) * 0.12;
    cells.push({
      id: i,
      z: routeLength * clamp(t + jitter, 0.12, 0.92),
      xOffset: (hash01(sortie.number * 57 + i * 29) - 0.5) * 420,
      radius: front.cellRadius * (0.85 + hash01(sortie.number * 91 + i) * 0.4),
      strength: 0.6 + front.turbulence * 0.6,
      lightningPhase: hash01(sortie.number * 7 + i * 13) * 10,
    });
  }
  return cells;
}

// Is the plane inside (or near) a cell right now? Returns the strongest
// cell influence 0..1 so turbulence and rain can fade in at the edges.
export function stormInfluenceAt(cells, planeX, planeZ, riverCenterX) {
  let strongest = 0;
  let cell = null;
  for (const c of cells) {
    const dx = planeX - (riverCenterX(c.z) + c.xOffset);
    const dz = planeZ - c.z;
    const dist = Math.hypot(dx, dz);
    const influence = clamp(1 - dist / c.radius, 0, 1) * c.strength;
    if (influence > strongest) {
      strongest = influence;
      cell = c;
    }
  }
  return { influence: strongest, cell };
}
