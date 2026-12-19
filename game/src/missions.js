// missions.js — the twelve mail sorties of Lantern Reach and the objective
// chain each one builds along the river. A sortie is data: route length,
// ring gates, cargo drops, an optional rescue raft, storm cells and pay.
// buildSortieRoute() turns that data into concrete world objects (ring
// positions, barges, the landing lane) that flight, HUD and minimap share.

import { hash01, clamp } from './rng.js';
import { frontForSortie, placeStormCells } from './stormFronts.js';

// The river meanders; everything (water, walls, rings, lane) hangs off
// this one centreline so the world can never disagree with itself.
export function riverCenterX(z) {
  return Math.sin(z * 0.00042) * 150 + Math.sin(z * 0.00113 + 1.7) * 62;
}

export function riverHalfWidth(z) {
  return 118 + Math.sin(z * 0.00071 + 0.4) * 34;
}

export const SORTIES = [
  { number: 1, name: 'First Light Post', route: 5200, rings: 5, drops: 1, rescue: false, stormCells: 0, pay: 220, brief: 'Five lantern rings and one medicine crate for the Gull Rock barge. A gentle first run.' },
  { number: 2, name: 'Buoy Line', route: 6000, rings: 6, drops: 1, rescue: false, stormCells: 1, pay: 280, brief: 'Thread the buoy line, drop the mail sack, and skirt the first small cell.' },
  { number: 3, name: 'Sister Wren', route: 6600, rings: 6, drops: 2, rescue: true, stormCells: 1, pay: 360, brief: 'A raft flare off the east bank — swing low and take the Wren sisters aboard.' },
  { number: 4, name: 'Amber Gate', route: 7200, rings: 8, drops: 2, rescue: false, stormCells: 1, pay: 440, brief: 'The last calm water on the coast. Eight rings before the front arrives.' },
  { number: 5, name: 'Green Weather', route: 7600, rings: 7, drops: 2, rescue: false, stormCells: 2, pay: 540, brief: 'Glass Squall makes landfall. Crosswind doubles; mind the drift on drops.' },
  { number: 6, name: 'Lantern Debt', route: 8200, rings: 8, drops: 2, rescue: true, stormCells: 2, pay: 640, brief: 'Relight the debt: rings, two crates, and a keeper waiting on a raft.' },
  { number: 7, name: 'Sideways Rain', route: 8800, rings: 9, drops: 3, rescue: false, stormCells: 2, pay: 760, brief: 'Three barges, nine rings, rain like thrown gravel. Keep the nose honest.' },
  { number: 8, name: 'The Narrowing', route: 9400, rings: 9, drops: 2, rescue: true, stormCells: 2, pay: 880, brief: 'The canyon pinches to a throat. Low rings, a rescue, and no room to wander.' },
  { number: 9, name: 'Black Cells', route: 9800, rings: 10, drops: 3, rescue: false, stormCells: 3, pay: 1040, brief: 'The Shattering opens. Three black cells stand on the route like toll gates.' },
  { number: 10, name: 'Glass Rain', route: 10400, rings: 10, drops: 3, rescue: true, stormCells: 3, pay: 1220, brief: 'Glass rain cuts paint and pride. Deliver everything; bring the keeper home.' },
  { number: 11, name: 'Last Lanterns', route: 11000, rings: 12, drops: 3, rescue: false, stormCells: 3, pay: 1420, brief: 'Twelve rings through the worst of it. The coast is watching your light.' },
  { number: 12, name: 'Reach the Reach', route: 11800, rings: 12, drops: 4, rescue: true, stormCells: 3, pay: 1750, brief: 'The final run before the Glass Storm closes the coast. Everything, all at once.' },
];

export function sortieByNumber(number) {
  return SORTIES.find((s) => s.number === number) ?? SORTIES[0];
}

// Objective kinds, in the order a pilot meets them on the route.
export const OBJECTIVE_KINDS = {
  ring: { label: 'Lantern ring', verb: 'Fly through the ring' },
  drop: { label: 'Cargo drop', verb: 'Press SPACE over the barge' },
  rescue: { label: 'Rescue pickup', verb: 'Fly low past the raft flare' },
  escape: { label: 'Storm escape', verb: 'Punch through the cell' },
  landing: { label: 'Water landing', verb: 'Land in the lantern lane' },
};

// Build the concrete route: rings strung along the meander, barges on the
// water, a rescue raft, storm cells from the front, and the landing lane
// at the end. Positions are seeded by sortie number — same run every time.
export function buildSortieRoute(sortie) {
  const front = frontForSortie(sortie.number);
  const route = sortie.route;
  const objectives = [];

  // Rings occupy the middle 78% of the route, alternating height and side
  // so the pilot is always banking toward the next one.
  for (let i = 0; i < sortie.rings; i += 1) {
    const t = 0.1 + (i / Math.max(1, sortie.rings)) * 0.68;
    const z = route * t;
    const sway = Math.sin(i * 1.9 + sortie.number) * 0.62;
    objectives.push({
      kind: 'ring',
      id: `ring-${i}`,
      z,
      x: riverCenterX(z) + sway * riverHalfWidth(z) * 0.72,
      y: 46 + hash01(sortie.number * 31 + i * 7) * 74,
      radius: 26 - Math.min(6, sortie.number * 0.5),
      done: false,
      missed: false,
    });
  }

  // Cargo barges sit on the water between ring groups.
  for (let i = 0; i < sortie.drops; i += 1) {
    const t = 0.22 + ((i + 0.5) / sortie.drops) * 0.56;
    const z = route * t;
    objectives.push({
      kind: 'drop',
      id: `drop-${i}`,
      z,
      x: riverCenterX(z) + (hash01(sortie.number * 43 + i * 11) - 0.5) * 90,
      y: 0,
      radius: 34,
      done: false,
      missed: false,
      score: 0,
    });
  }

  if (sortie.rescue) {
    const z = route * 0.58;
    objectives.push({
      kind: 'rescue',
      id: 'rescue-0',
      z,
      x: riverCenterX(z) + riverHalfWidth(z) * 0.55,
      y: 0,
      radius: 46,
      done: false,
      missed: false,
    });
  }

  // Storm cells double as escape objectives when the route forces the
  // plane through one (fronts II and III).
  const cells = placeStormCells(sortie, route);
  if (sortie.number >= 5) {
    for (const cell of cells) {
      objectives.push({
        kind: 'escape',
        id: `escape-${cell.id}`,
        z: cell.z + cell.radius * 0.8,
        x: riverCenterX(cell.z) + cell.xOffset,
        y: 70,
        radius: cell.radius,
        done: false,
        missed: false,
        cellId: cell.id,
      });
    }
  }

  objectives.sort((a, b) => a.z - b.z);

  // The landing lane: a straight lantern-lit stretch at the route's end.
  const laneZ = route;
  const landing = {
    kind: 'landing',
    id: 'landing',
    z: laneZ,
    x: riverCenterX(laneZ),
    y: 0,
    laneLength: 620,
    laneHalfWidth: 30,
    done: false,
    missed: false,
  };
  objectives.push(landing);

  return { sortie, front, routeLength: route + 900, objectives, cells, landing };
}

// Briefing numbers the fuel planner shows before takeoff: still-air burn
// for the route at cruise, plus a storm detour allowance.
export function estimateRouteFuel(sortie, stats) {
  const cruiseSeconds = sortie.route / 46;
  const burnPerSecond = 0.16 + 0.5 * 0.55 * 0.55;
  const stillAir = cruiseSeconds * burnPerSecond * stats.fuelBurnFactor;
  const detour = stillAir * (0.08 + frontForSortie(sortie.number).turbulence * 0.22);
  return {
    cruiseSeconds,
    stillAir: Math.round(stillAir),
    recommended: Math.round(stillAir + detour),
    tank: stats.fuelCapacity,
  };
}

export function objectiveProgress(objectives) {
  const total = objectives.length;
  const done = objectives.filter((o) => o.done).length;
  const missed = objectives.filter((o) => o.missed).length;
  return { total, done, missed, fraction: total ? clamp(done / total, 0, 1) : 0 };
}
