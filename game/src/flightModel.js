// flightModel.js — how the seaplane flies. Bank turns her, pitch trades
// speed for height, the throttle burns fuel, crosswind shoves her toward
// the rocks, storm cells shake her, and a stall drops the nose whether
// the pilot likes it or not. Objective checks (rings, drops, rescue,
// escape) and falling-cargo physics live here too, so the renderer only
// ever draws state this module produced.

import { clamp, deg2rad, wrapDegrees } from './rng.js';
import { riverCenterX, riverHalfWidth } from './missions.js';
import { crosswindAt, stormInfluenceAt } from './stormFronts.js';
import { damageEffects, applyImpact } from './damageModel.js';

export function createPlane(stats, fuelLoad) {
  return {
    x: riverCenterX(0),
    y: 68, // altitude, metres above the water
    z: 0, // distance along the route, metres
    bank: 0, // degrees, positive = right wing down
    pitch: 2, // degrees, positive = nose up
    heading: 24, // compass degrees, cosmetic + HUD
    speed: 44, // m/s
    throttle: 0.62,
    vx: 0,
    vy: 0,
    fuel: fuelLoad,
    flightTime: 0,
    stalled: false,
    engineOut: false,
    buffet: 0, // camera shake amount, set by turbulence/stall
    windX: 0,
    stormInfluence: 0,
    inStormCell: false,
    spray: 0, // float spray intensity when skimming the water
  };
}

// One physics step. `env` carries the route, front, stats, damage and the
// event sink; returns nothing, mutates plane, pushes events for audio/HUD.
export function stepFlight(plane, input, env, dt) {
  const { stats, damage, front, cells, events } = env;
  const effects = damageEffects(damage);
  plane.flightTime += dt;

  // --- Controls: bank and pitch chase the pilot's axes, with inertia.
  const bankTarget = input.bankAxis * 58;
  const bankRate = 95 * stats.bankRate * effects.bankFactor;
  plane.bank += clamp(bankTarget - plane.bank, -bankRate * dt, bankRate * dt);
  if (input.bankAxis === 0) plane.bank -= plane.bank * Math.min(1, dt * 0.55);

  const pitchTarget = input.pitchAxis * 21 + 2;
  plane.pitch += clamp(pitchTarget - plane.pitch, -52 * dt, 52 * dt);

  plane.throttle = clamp(plane.throttle + input.throttleAxis * dt * 0.55, 0, 1);

  // --- Storm and wind.
  const storm = stormInfluenceAt(cells, plane.x, plane.z, riverCenterX);
  plane.stormInfluence = storm.influence;
  plane.inStormCell = storm.influence > 0.3;
  plane.windX = crosswindAt(front, plane.z, plane.flightTime, plane.inStormCell);

  // Turbulence: jolts scale with cell influence and front violence.
  plane.buffet = 0;
  if (storm.influence > 0.05) {
    const jolt = storm.influence * front.turbulence;
    plane.bank += (Math.random() - 0.5) * 46 * jolt * dt * 3.2;
    plane.pitch += (Math.random() - 0.5) * 20 * jolt * dt * 3.2;
    plane.buffet = jolt;
    // Lightning finds the radio mast now and then; stormproofing helps.
    if (storm.influence > 0.55 && Math.random() < dt * 0.05 * (1 - stats.stormProof)) {
      const hits = applyImpact(damage, 'lightning', 16, stats.damageFactor);
      events.push({ kind: 'lightning', hits });
    }
  }

  // --- Fuel and engine.
  const burn = (0.14 + plane.throttle * plane.throttle * 0.62) * stats.fuelBurnFactor;
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - burn * dt);
    if (plane.fuel === 0 && !plane.engineOut) {
      plane.engineOut = true;
      events.push({ kind: 'fuel-empty' });
    }
  }
  const enginePower = plane.engineOut ? 0 : plane.throttle * effects.thrustFactor;

  // --- Speed: thrust vs drag vs gravity along the flight path.
  const stallSpeed = stats.stallSpeed + effects.stallPenalty;
  const thrustAccel = enginePower * 9.5 * stats.thrust;
  const dragAccel = 0.0016 * plane.speed * plane.speed
    + Math.abs(plane.bank) * 0.012;
  const gravityAccel = Math.sin(deg2rad(plane.pitch)) * 6.4;
  plane.speed += (thrustAccel - dragAccel - gravityAccel) * dt;
  plane.speed = clamp(plane.speed, 9, stats.topSpeed + 14);

  // --- Stall: below stall speed the wing lets go — nose drops, sink
  // builds, controls go mushy, and the buffet warns the pilot.
  plane.stalled = plane.speed < stallSpeed;
  if (plane.stalled) {
    plane.pitch += (-13 - plane.pitch) * Math.min(1, dt * 1.6);
    plane.buffet = Math.max(plane.buffet, 0.55);
  }

  // --- Velocity: forward along the route, lateral from bank + wind,
  // vertical from pitch minus the sink of a slow wing.
  const turnRate = Math.tan(deg2rad(clamp(plane.bank, -62, 62))) * 9.81
    / Math.max(18, plane.speed);
  plane.heading = wrapDegrees(plane.heading + turnRate * dt * 57.3 * 0.32);
  plane.vx = Math.sin(deg2rad(plane.bank)) * plane.speed * 0.62 + plane.windX;
  const liftSink = plane.stalled ? (stallSpeed - plane.speed) * 0.55 : 0;
  plane.vy = Math.sin(deg2rad(plane.pitch)) * plane.speed * 0.82 - liftSink - 0.7;

  plane.x += plane.vx * dt;
  plane.y += plane.vy * dt;
  plane.z += plane.speed * Math.cos(deg2rad(plane.bank)) * dt;

  // Ceiling: the Shattering's cloud deck pushes you back down.
  if (plane.y > 240) {
    plane.y = 240;
    plane.vy = Math.min(plane.vy, 0);
  }

  // Float spray when skimming low over the water.
  plane.spray = plane.y < 9 ? clamp(1 - plane.y / 9, 0, 1) * clamp(plane.speed / 40, 0, 1) : 0;

  stepCanyonCollision(plane, env, dt);
  return plane;
}

// Canyon walls: stray past the bank below mesa height and the rock takes
// paint (and structure) off the plane, shoving her back over the water.
function stepCanyonCollision(plane, env, dt) {
  const center = riverCenterX(plane.z);
  const half = riverHalfWidth(plane.z);
  const offset = plane.x - center;
  const wallHeight = 95 + Math.sin(plane.z * 0.0009) * 30;
  if (Math.abs(offset) > half + 26 && plane.y < wallHeight) {
    const severity = clamp((Math.abs(offset) - half - 26) * 0.5, 2, 26);
    if (plane.flightTime - (env.lastScrapeAt ?? -9) > 0.7) {
      env.lastScrapeAt = plane.flightTime;
      const hits = applyImpact(env.damage, 'scrape', severity, env.stats.damageFactor);
      env.events.push({ kind: 'scrape', hits });
      plane.buffet = Math.max(plane.buffet, 0.8);
      plane.speed = Math.max(20, plane.speed - 4);
    }
    plane.x = center + Math.sign(offset) * (half + 26);
    plane.bank -= Math.sign(offset) * 22 * dt * 4;
  }
}

// --- Objectives -------------------------------------------------------
// Called after each step with the previous z, so crossing a ring plane is
// detected exactly once. Mutates objectives, pushes events, returns the
// newly-current objective (or null when only the landing remains).
export function stepObjectives(plane, route, prevZ, events) {
  for (const objective of route.objectives) {
    if (objective.done || objective.missed) continue;
    if (objective.kind === 'ring' && prevZ < objective.z && plane.z >= objective.z) {
      const dist = Math.hypot(plane.x - objective.x, plane.y - objective.y);
      if (dist <= objective.radius) {
        objective.done = true;
        objective.quality = dist <= objective.radius * 0.45 ? 'centre' : 'edge';
        events.push({ kind: 'ring-hit', objective });
      } else {
        objective.missed = true;
        events.push({ kind: 'ring-miss', objective });
      }
    }
    if (objective.kind === 'rescue' && !objective.done) {
      const near = Math.abs(plane.z - objective.z) < objective.radius
        && Math.abs(plane.x - objective.x) < 52 && plane.y < 30;
      if (near) {
        objective.done = true;
        events.push({ kind: 'rescue-done', objective });
      } else if (plane.z > objective.z + 130) {
        objective.missed = true;
        events.push({ kind: 'rescue-miss', objective });
      }
    }
    if (objective.kind === 'escape' && plane.z >= objective.z) {
      objective.done = true;
      events.push({ kind: 'escape-done', objective });
    }
    if (objective.kind === 'drop' && plane.z > objective.z + 420) {
      objective.missed = true;
      events.push({ kind: 'drop-miss', objective });
    }
  }
  return currentObjective(route);
}

export function currentObjective(route) {
  return route.objectives.find((o) => !o.done && !o.missed) ?? null;
}

// --- Cargo ------------------------------------------------------------
// A dropped crate keeps the plane's velocity, falls under gravity, drifts
// with the wind (less with drogue refits), and guided pods curve a little
// toward their barge. Splash distance scores the drop.
export function dropCargo(plane, target) {
  return {
    x: plane.x,
    y: Math.max(2, plane.y - 3),
    z: plane.z,
    vx: plane.vx * 0.7,
    vy: plane.vy * 0.4,
    vz: plane.speed * 0.94,
    target,
    landed: false,
    score: 0,
  };
}

export function stepCargo(crate, plane, stats, dt) {
  if (crate.landed) return crate;
  crate.vy -= 9.81 * dt;
  crate.vx += (plane.windX * 0.55 * stats.dropDrift - crate.vx * 0.12) * dt;
  if (stats.podSteer > 0 && crate.target) {
    crate.vx += clamp((crate.target.x - crate.x) * 0.08, -3, 3) * stats.podSteer * dt * 4;
  }
  crate.vz -= crate.vz * 0.16 * dt; // air drag on the crate
  crate.x += crate.vx * dt;
  crate.y += crate.vy * dt;
  crate.z += crate.vz * dt;
  if (crate.y <= 0) {
    crate.y = 0;
    crate.landed = true;
    if (crate.target) {
      const dist = Math.hypot(crate.x - crate.target.x, crate.z - crate.target.z);
      crate.distance = dist;
      crate.score = Math.round(clamp(100 - dist * 1.15, 0, 100) * stats.dropScoreFactor);
      crate.score = Math.min(100, crate.score);
    }
  }
  return crate;
}

// Birds and floating debris: cheap deterministic hazards seeded along the
// route. Birds cross the river at ring height; debris waits on the water
// for anyone skimming too low.
export function buildHazards(sortie, routeLength) {
  const hazards = [];
  const birdCount = 3 + Math.floor(sortie.number / 2);
  for (let i = 0; i < birdCount; i += 1) {
    hazards.push({
      kind: 'bird',
      z: routeLength * (0.16 + (i / birdCount) * 0.66),
      phase: i * 1.7 + sortie.number,
      y: 42 + ((i * 37 + sortie.number * 13) % 55),
      hit: false,
    });
  }
  for (let i = 0; i < 6; i += 1) {
    const z = routeLength * (0.12 + i * 0.13);
    hazards.push({
      kind: 'debris',
      z,
      x: riverCenterX(z) + Math.sin(i * 2.3 + sortie.number) * 70,
      y: 0,
      hit: false,
    });
  }
  return hazards;
}

export function birdPosition(hazard, timeSeconds) {
  // Birds sweep across the river and back, flapping as they go.
  const sweep = Math.sin(timeSeconds * 0.22 + hazard.phase);
  return {
    x: riverCenterX(hazard.z) + sweep * (riverHalfWidth(hazard.z) + 30),
    y: hazard.y + Math.sin(timeSeconds * 1.3 + hazard.phase) * 3,
    z: hazard.z + Math.cos(timeSeconds * 0.22 + hazard.phase) * 26,
    flap: Math.sin(timeSeconds * 9 + hazard.phase * 3),
  };
}

export function stepHazards(plane, hazards, env) {
  for (const hazard of hazards) {
    if (hazard.hit) continue;
    if (hazard.kind === 'bird') {
      const pos = birdPosition(hazard, plane.flightTime);
      if (Math.abs(pos.z - plane.z) < 14 && Math.hypot(pos.x - plane.x, pos.y - plane.y) < 15) {
        hazard.hit = true;
        const hits = applyImpact(env.damage, 'bird', 22, env.stats.damageFactor);
        env.events.push({ kind: 'bird-strike', hits });
        plane.buffet = 1;
      }
    } else if (hazard.kind === 'debris') {
      if (Math.abs(hazard.z - plane.z) < 12 && Math.abs(hazard.x - plane.x) < 13 && plane.y < 6) {
        hazard.hit = true;
        const hits = applyImpact(env.damage, 'debris', 26, env.stats.damageFactor);
        env.events.push({ kind: 'debris-hit', hits });
        plane.buffet = 1;
      }
    }
  }
}
