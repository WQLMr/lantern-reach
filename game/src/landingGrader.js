// landingGrader.js — graded water landings. Touchdown is judged on four
// things a seaplane pilot actually feels: sink rate at contact, airspeed,
// alignment with the lantern lane, and bank. The grade (S/A/B/C, or a
// crash) drives the pay bonus, the damage bill and the debrief headline.
// Refit landing tolerance widens every band a little.

import { clamp } from './rng.js';

export const GRADE_BONUS = { S: 320, A: 200, B: 110, C: 40, CRASH: 0 };
export const GRADE_WORDS = {
  S: 'Silk on glass — the harbourmaster applauds.',
  A: 'A clean arrival. The floats barely sigh.',
  B: 'Firm, honest, and dry. It counts.',
  C: 'A bouncing argument with the river. You won, barely.',
  CRASH: 'The river collects its toll.',
};

// touchdown: { sinkRate (m/s, positive down), speed (m/s), lateralOffset
// (m from lane centre), bankDeg, inLane } — tolerance from refits (0..~1).
export function gradeTouchdown(touchdown, tolerance = 0) {
  const widen = 1 + tolerance;
  const sink = Math.abs(touchdown.sinkRate);
  const speed = touchdown.speed;
  const offset = Math.abs(touchdown.lateralOffset);
  const bank = Math.abs(touchdown.bankDeg);

  // Beyond these, no grade saves you: the floats dig in or the wing dips.
  const fatal = sink > 7.5 * widen || speed > 58 * widen || bank > 34 * widen
    || (offset > 90 && sink > 4.5);
  if (fatal) {
    return {
      grade: 'CRASH', score: 0, bonus: 0, crashed: true,
      reasons: crashReasons(touchdown),
      ...touchdown,
    };
  }

  // Each factor scores 0..1; sink rate matters most, then alignment.
  const sinkScore = clamp(1 - (sink - 0.6) / (4.6 * widen), 0, 1);
  const speedScore = clamp(1 - Math.abs(speed - 31) / (24 * widen), 0, 1);
  const alignScore = clamp(1 - offset / (46 * widen), 0, 1);
  const bankScore = clamp(1 - bank / (22 * widen), 0, 1);
  let score = sinkScore * 0.42 + alignScore * 0.26 + speedScore * 0.2 + bankScore * 0.12;
  if (!touchdown.inLane) score *= 0.72; // landed on open water, off the lane

  const grade = score >= 0.86 ? 'S' : score >= 0.68 ? 'A' : score >= 0.46 ? 'B' : 'C';
  return {
    grade,
    score: Math.round(score * 100),
    bonus: GRADE_BONUS[grade],
    crashed: false,
    factors: {
      sink: Math.round(sinkScore * 100),
      speed: Math.round(speedScore * 100),
      alignment: Math.round(alignScore * 100),
      bank: Math.round(bankScore * 100),
    },
    reasons: gradeNotes(touchdown, grade),
    ...touchdown,
  };
}

function crashReasons(t) {
  const reasons = [];
  if (Math.abs(t.sinkRate) > 7.5) reasons.push(`Sink rate ${Math.abs(t.sinkRate).toFixed(1)} m/s — the floats dug in.`);
  if (t.speed > 58) reasons.push(`Touched at ${Math.round(t.speed * 1.944)} kt — far too fast for water.`);
  if (Math.abs(t.bankDeg) > 34) reasons.push(`Banked ${Math.round(Math.abs(t.bankDeg))}° — a wingtip caught the river.`);
  if (Math.abs(t.lateralOffset) > 90) reasons.push('Came down on the rocks beside the lane.');
  if (!reasons.length) reasons.push('The arrival exceeded what wood and canvas allow.');
  return reasons;
}

function gradeNotes(t, grade) {
  const notes = [];
  notes.push(`Sink ${Math.abs(t.sinkRate).toFixed(1)} m/s · ${Math.round(t.speed * 1.944)} kt · ${Math.round(Math.abs(t.lateralOffset))} m off centre · bank ${Math.round(Math.abs(t.bankDeg))}°`);
  if (!t.inLane) notes.push('Outside the lantern lane — harbour fee waived, pride dented.');
  if (grade === 'S') notes.push('The recorder trace is one smooth line. Frame it.');
  if (grade === 'C') notes.push('The mechanic has been notified. He sighed audibly.');
  return notes;
}

// Live approach guidance for the HUD: are we high/fast/off-line, and what
// should the pilot do about it in one short phrase?
export function approachAdvice(plane, landing) {
  const dist = landing.z - plane.z;
  const offset = plane.x - landing.x;
  const idealAlt = clamp(dist * 0.055, 0, 90);
  const altError = plane.y - idealAlt;
  if (dist > 1400) return { text: 'Line up on the lantern lane', tone: 'info' };
  if (Math.abs(offset) > 42) return { text: offset > 0 ? 'Drift left — lane is port side' : 'Drift right — lane is starboard', tone: 'warn' };
  if (altError > 26) return { text: 'High — ease the nose down', tone: 'warn' };
  if (altError < -14 && dist > 260) return { text: 'Low — add power, climb a touch', tone: 'warn' };
  if (plane.speed > 46) return { text: 'Fast — throttle back for touchdown', tone: 'warn' };
  if (plane.speed < 27) return { text: 'Slow — watch the stall', tone: 'danger' };
  if (dist < 320) return { text: 'Flare gently… hold her off the water', tone: 'good' };
  return { text: 'On glidepath. Steady.', tone: 'good' };
}
