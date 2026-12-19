// refits.js — the hangar catalogue: 18 refits in 6 slots, three tiers each.
// Every refit is a real stat change the flight model reads (thrust, stall
// speed, hull toughness, tank size, radio aids, cargo handling), never a
// cosmetic label. Tiers must be bought in order; the highest owned tier in
// a slot is the one bolted to the plane.

export const REFIT_SLOTS = [
  { id: 'engine', name: 'Engine', glyph: '✦' },
  { id: 'wing', name: 'Wing', glyph: '⌒' },
  { id: 'hull', name: 'Hull & Floats', glyph: '⬔' },
  { id: 'tanks', name: 'Fuel Tanks', glyph: '⛽' },
  { id: 'radio', name: 'Radio & Charts', glyph: '◎' },
  { id: 'cargo', name: 'Cargo Gear', glyph: '▣' },
];

export const REFITS = [
  // Engine — thrust and top speed; tier 3 also shrugs off storm damage.
  { id: 'engine-1', slot: 'engine', tier: 1, name: 'Rebuilt Carburettor', cost: 240, blurb: '+8% thrust, cleaner climb.', mods: { thrust: 1.08 } },
  { id: 'engine-2', slot: 'engine', tier: 2, name: 'Stormproof Magnetos', cost: 620, blurb: '+16% thrust; lightning rarely bites.', mods: { thrust: 1.16, stormProof: 0.5 } },
  { id: 'engine-3', slot: 'engine', tier: 3, name: 'Lanternheart Radial', cost: 1400, blurb: '+26% thrust, +6 kt top speed.', mods: { thrust: 1.26, topSpeed: 3.2, stormProof: 0.7 } },
  // Wing — slower stall, crisper bank.
  { id: 'wing-1', slot: 'wing', tier: 1, name: 'Canvas Re-cover', cost: 220, blurb: 'Stall 2 kt slower, bank bites sooner.', mods: { stallSpeed: -1.1, bankRate: 1.12 } },
  { id: 'wing-2', slot: 'wing', tier: 2, name: 'Slotted Flaps', cost: 580, blurb: 'Stall 4 kt slower; gentle landings.', mods: { stallSpeed: -2.2, bankRate: 1.2, landingTolerance: 0.25 } },
  { id: 'wing-3', slot: 'wing', tier: 3, name: 'Gullwing Spar', cost: 1320, blurb: 'Stall 6 kt slower, turns like a gull.', mods: { stallSpeed: -3.4, bankRate: 1.34, landingTolerance: 0.4 } },
  // Hull — damage resistance and touchdown forgiveness.
  { id: 'hull-1', slot: 'hull', tier: 1, name: 'Coppered Floats', cost: 260, blurb: 'Hull takes 20% less damage.', mods: { damageFactor: 0.8 } },
  { id: 'hull-2', slot: 'hull', tier: 2, name: 'Sprung Step Floats', cost: 660, blurb: '35% less damage, softer touchdowns.', mods: { damageFactor: 0.65, landingTolerance: 0.3 } },
  { id: 'hull-3', slot: 'hull', tier: 3, name: 'Ironwood Keel', cost: 1500, blurb: 'Half damage; the river forgives you.', mods: { damageFactor: 0.5, landingTolerance: 0.55 } },
  // Tanks — capacity and burn.
  { id: 'tanks-1', slot: 'tanks', tier: 1, name: 'Wing Bladders', cost: 200, blurb: '+35 fuel capacity.', mods: { fuelCapacity: 35 } },
  { id: 'tanks-2', slot: 'tanks', tier: 2, name: 'Float Tanks', cost: 540, blurb: '+75 capacity, 8% thriftier burn.', mods: { fuelCapacity: 75, fuelBurnFactor: 0.92 } },
  { id: 'tanks-3', slot: 'tanks', tier: 3, name: 'Ferry Tanks', cost: 1240, blurb: '+130 capacity, 15% thriftier burn.', mods: { fuelCapacity: 130, fuelBurnFactor: 0.85 } },
  // Radio — navigation aids the HUD actually uses.
  { id: 'radio-1', slot: 'radio', tier: 1, name: 'Crystal Receiver', cost: 180, blurb: 'Objective arrow gains a distance readout.', mods: { radioLevel: 1 } },
  { id: 'radio-2', slot: 'radio', tier: 2, name: 'Coast Chart Plotter', cost: 500, blurb: 'Minimap shows storm cells and barges.', mods: { radioLevel: 2 } },
  { id: 'radio-3', slot: 'radio', tier: 3, name: 'Storm Listener', cost: 1180, blurb: 'Early cell warning + wind readout.', mods: { radioLevel: 3 } },
  // Cargo — drop scoring and crate handling.
  { id: 'cargo-1', slot: 'cargo', tier: 1, name: 'Quick-Release Rack', cost: 190, blurb: 'Crates fall truer: +15% drop score.', mods: { dropScoreFactor: 1.15 } },
  { id: 'cargo-2', slot: 'cargo', tier: 2, name: 'Drogue Crates', cost: 520, blurb: '+35% drop score, less wind drift.', mods: { dropScoreFactor: 1.35, dropDrift: 0.6 } },
  { id: 'cargo-3', slot: 'cargo', tier: 3, name: 'Lantern-Guided Pods', cost: 1260, blurb: '+60% drop score, pods steer to the barge.', mods: { dropScoreFactor: 1.6, dropDrift: 0.35, podSteer: 0.5 } },
];

export function refitById(id) {
  return REFITS.find((r) => r.id === id) ?? null;
}

export function refitsInSlot(slotId) {
  return REFITS.filter((r) => r.slot === slotId).sort((a, b) => a.tier - b.tier);
}

// The plane as it leaves the hangar with nothing bought.
export function baseStats() {
  return {
    thrust: 1,
    topSpeed: 72, // m/s
    stallSpeed: 25, // m/s
    bankRate: 1,
    damageFactor: 1,
    landingTolerance: 0,
    fuelCapacity: 120,
    fuelBurnFactor: 1,
    radioLevel: 0,
    dropScoreFactor: 1,
    dropDrift: 1,
    podSteer: 0,
    stormProof: 0,
  };
}

// Fold the highest owned tier of every slot into one stat block.
export function statsForOwned(ownedIds) {
  const stats = baseStats();
  for (const slot of REFIT_SLOTS) {
    const owned = refitsInSlot(slot.id).filter((r) => ownedIds.includes(r.id));
    if (!owned.length) continue;
    const best = owned[owned.length - 1];
    for (const [key, value] of Object.entries(best.mods)) {
      if (key === 'thrust' || key === 'bankRate' || key === 'damageFactor'
        || key === 'fuelBurnFactor' || key === 'dropScoreFactor' || key === 'dropDrift') {
        stats[key] *= value;
      } else if (key === 'radioLevel' || key === 'stormProof' || key === 'podSteer') {
        stats[key] = Math.max(stats[key], value);
      } else {
        stats[key] += value;
      }
    }
  }
  return stats;
}

// What the hangar needs to render one slot: owned tiers, the next buyable
// tier (or null when maxed), and whether the pilot can afford it.
export function slotState(slotId, ownedIds, coins) {
  const tiers = refitsInSlot(slotId);
  const owned = tiers.filter((r) => ownedIds.includes(r.id));
  const next = tiers.find((r) => !ownedIds.includes(r.id)) ?? null;
  return {
    slot: REFIT_SLOTS.find((s) => s.id === slotId),
    tiers,
    ownedTier: owned.length ? owned[owned.length - 1].tier : 0,
    next,
    canAfford: next ? coins >= next.cost : false,
    maxed: next === null,
  };
}

export function totalRefitCount() {
  return REFITS.length;
}
