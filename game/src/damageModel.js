// damageModel.js — per-system damage. The plane is four systems (engine,
// wing, hull, radio), each 0..100. Hits land on specific systems and each
// wounded system changes how the plane flies or what the HUD can show:
// a hurt engine loses thrust, a torn wing banks sluggishly and stalls
// sooner, a holed hull leaks into the floats on landing, a dead radio
// takes the objective arrow and minimap with it.

import { clamp } from './rng.js';

export const SYSTEMS = [
  { id: 'engine', name: 'Engine', short: 'ENG' },
  { id: 'wing', name: 'Wing', short: 'WING' },
  { id: 'hull', name: 'Hull', short: 'HULL' },
  { id: 'radio', name: 'Radio', short: 'RADIO' },
];

export function freshDamage() {
  return { engine: 100, wing: 100, hull: 100, radio: 100 };
}

// Apply a hit. `factor` is the refit damage reduction (1 = stock hull).
// Returns the amount actually taken, for the debrief report.
export function applyDamage(damage, system, amount, factor = 1) {
  const before = damage[system];
  damage[system] = clamp(before - amount * factor, 0, 100);
  return before - damage[system];
}

// A canyon scrape or hard arrival spreads across hull and wing; a bird
// strike finds the engine or the radio mast; lightning hunts the radio.
export function applyImpact(damage, kind, severity, factor = 1) {
  const hits = [];
  const spread = {
    scrape: [['hull', 0.7], ['wing', 0.45]],
    bird: [['engine', 0.6], ['radio', 0.5]],
    lightning: [['radio', 0.8], ['engine', 0.35]],
    debris: [['hull', 0.8], ['engine', 0.3]],
    hardLanding: [['hull', 0.9], ['wing', 0.35]],
  }[kind] ?? [['hull', 1]];
  for (const [system, share] of spread) {
    const taken = applyDamage(damage, system, severity * share, factor);
    if (taken > 0.5) hits.push({ system, amount: Math.round(taken) });
  }
  return hits;
}

export function overallHull(damage) {
  return Math.round((damage.hull * 0.45 + damage.engine * 0.25
    + damage.wing * 0.2 + damage.radio * 0.1));
}

// How wounded systems bend the flight model and the instruments.
export function damageEffects(damage) {
  return {
    thrustFactor: 0.45 + 0.55 * (damage.engine / 100),
    bankFactor: 0.5 + 0.5 * (damage.wing / 100),
    stallPenalty: (1 - damage.wing / 100) * 4, // m/s added to stall speed
    radioAlive: damage.radio > 12,
    radioFlicker: damage.radio <= 45 && damage.radio > 12,
    engineSmoking: damage.engine < 55,
    wingTorn: damage.wing < 50,
    hullCritical: damage.hull <= 15,
    destroyed: damage.hull <= 0 || (damage.engine <= 0 && damage.wing <= 20),
  };
}

// Repair bill at the hangar: each system costs per point restored, the
// engine dearest. Paid out of sortie earnings in the debrief.
export function repairBill(damage) {
  const rate = { engine: 2.4, wing: 1.7, hull: 1.4, radio: 1.1 };
  const lines = SYSTEMS.map((s) => ({
    system: s.id,
    name: s.name,
    missing: Math.round(100 - damage[s.id]),
    cost: Math.round((100 - damage[s.id]) * rate[s.id]),
  })).filter((line) => line.missing > 0);
  return { lines, total: lines.reduce((sum, l) => sum + l.cost, 0) };
}

export function damageSummaryWord(damage) {
  const hull = overallHull(damage);
  if (hull >= 95) return 'Unmarked';
  if (hull >= 80) return 'Scuffed';
  if (hull >= 60) return 'Battered';
  if (hull >= 40) return 'Limping';
  if (hull >= 20) return 'Barely flying';
  return 'Wreck';
}
