// career.js — the pilot's career: coins, unlocked sorties, best grades,
// owned refits and feats, persisted in localStorage. Deterministic
// ?shot= scenes never read this; they seed their own display career so
// screenshots are identical on every machine.

import { SORTIES } from './missions.js';
import { refitById } from './refits.js';

const STORAGE_KEY = 'lantern-reach-career-v1';

// Twelve feats. Each has a check the debrief runs against the finished
// sortie; unlocking one pays a one-time bonus and stamps the hangar wall.
export const FEATS = [
  { id: 'first-flight', name: 'First Light', blurb: 'Complete any sortie.', bonus: 60 },
  { id: 'silk-landing', name: 'Silk on Glass', blurb: 'Land with an S grade.', bonus: 180 },
  { id: 'ring-master', name: 'Ring Master', blurb: 'Fly every ring in one sortie.', bonus: 160 },
  { id: 'dead-drop', name: 'Dead Drop', blurb: 'Score 90+ on a single cargo drop.', bonus: 120 },
  { id: 'storm-runner', name: 'Storm Runner', blurb: 'Spend 20s inside storm cells and land.', bonus: 200 },
  { id: 'dead-stick', name: 'Dead Stick', blurb: 'Land after running the tanks dry.', bonus: 240 },
  { id: 'unmarked', name: 'Unmarked', blurb: 'Finish a sortie at 95+ hull.', bonus: 140 },
  { id: 'rescuer', name: 'Lantern Keeper', blurb: 'Complete a rescue pickup.', bonus: 130 },
  { id: 'front-two', name: 'Into the Squall', blurb: 'Complete a Front II sortie.', bonus: 150 },
  { id: 'front-three', name: 'Into the Shattering', blurb: 'Complete a Front III sortie.', bonus: 260 },
  { id: 'full-route', name: 'The Whole Coast', blurb: 'Complete all 12 sorties.', bonus: 600 },
  { id: 'well-refitted', name: 'Well Refitted', blurb: 'Own 9 or more refits.', bonus: 220 },
];

export function freshCareer() {
  return {
    coins: 350,
    unlockedSortie: 1,
    bestGrades: {}, // sortieNumber -> 'S'|'A'|'B'|'C'
    ownedRefits: [],
    feats: [],
    sortiesFlown: 0,
    totalEarned: 0,
    rescues: 0,
  };
}

export function loadCareer() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshCareer();
    const parsed = JSON.parse(raw);
    return { ...freshCareer(), ...parsed };
  } catch {
    return freshCareer();
  }
}

export function saveCareer(career) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(career));
  } catch {
    // Private-mode storage failure must never break a flight.
  }
}

const GRADE_RANK = { S: 4, A: 3, B: 2, C: 1 };

// Settle a finished sortie into the career: pay, unlock the next sortie,
// remember the best grade, and return any feats newly unlocked.
export function settleSortie(career, result) {
  career.sortiesFlown += 1;
  career.coins = Math.max(0, career.coins + result.netPay);
  career.totalEarned += Math.max(0, result.netPay);
  if (result.rescueDone) career.rescues += 1;
  if (!result.crashed) {
    career.unlockedSortie = Math.max(
      career.unlockedSortie,
      Math.min(SORTIES.length, result.sortieNumber + 1),
    );
    const prev = career.bestGrades[result.sortieNumber];
    if (!prev || GRADE_RANK[result.grade] > GRADE_RANK[prev]) {
      career.bestGrades[result.sortieNumber] = result.grade;
    }
  }
  const newFeats = checkFeats(career, result);
  for (const feat of newFeats) {
    career.feats.push(feat.id);
    career.coins += feat.bonus;
  }
  saveCareer(career);
  return newFeats;
}

function checkFeats(career, result) {
  const has = (id) => career.feats.includes(id);
  const unlocked = [];
  const grant = (id, condition) => {
    if (condition && !has(id)) unlocked.push(FEATS.find((f) => f.id === id));
  };
  grant('first-flight', !result.crashed);
  grant('silk-landing', result.grade === 'S');
  grant('ring-master', result.ringsTotal > 0 && result.ringsHit === result.ringsTotal);
  grant('dead-drop', result.bestDropScore >= 90);
  grant('storm-runner', result.stormSeconds >= 20 && !result.crashed);
  grant('dead-stick', result.ranDry && !result.crashed);
  grant('unmarked', result.hullPercent >= 95 && !result.crashed);
  grant('rescuer', result.rescueDone);
  grant('front-two', result.sortieNumber >= 5 && result.sortieNumber <= 8 && !result.crashed);
  grant('front-three', result.sortieNumber >= 9 && !result.crashed);
  grant('full-route', Object.keys(career.bestGrades).length >= SORTIES.length);
  grant('well-refitted', career.ownedRefits.length >= 9);
  return unlocked.filter(Boolean);
}

// Buy a refit if the career can afford it and the tier order allows it.
export function buyRefit(career, refitId) {
  const refit = refitById(refitId);
  if (!refit || career.ownedRefits.includes(refitId)) return { ok: false, reason: 'owned' };
  if (refit.tier > 1) {
    const prev = `${refit.slot}-${refit.tier - 1}`;
    if (!career.ownedRefits.includes(prev)) return { ok: false, reason: 'tier-locked' };
  }
  if (career.coins < refit.cost) return { ok: false, reason: 'coins' };
  career.coins -= refit.cost;
  career.ownedRefits.push(refitId);
  saveCareer(career);
  return { ok: true, refit };
}

export function careerSummary(career) {
  const grades = Object.values(career.bestGrades);
  return {
    coins: career.coins,
    unlocked: career.unlockedSortie,
    completed: grades.length,
    sGrades: grades.filter((g) => g === 'S').length,
    refitsOwned: career.ownedRefits.length,
    featsEarned: career.feats.length,
    sortiesFlown: career.sortiesFlown,
  };
}

// A rich, fixed career for the hangar screenshot: mid-campaign, several
// refits bolted on, coins in hand. Never touches localStorage.
export function seededDisplayCareer() {
  const career = freshCareer();
  career.coins = 1860;
  career.unlockedSortie = 7;
  career.bestGrades = { 1: 'S', 2: 'A', 3: 'A', 4: 'B', 5: 'A', 6: 'S' };
  career.ownedRefits = ['engine-1', 'engine-2', 'wing-1', 'wing-2', 'hull-1',
    'tanks-1', 'tanks-2', 'radio-1', 'radio-2', 'cargo-1'];
  career.feats = ['first-flight', 'silk-landing', 'ring-master', 'rescuer', 'front-two'];
  career.sortiesFlown = 9;
  career.totalEarned = 5240;
  career.rescues = 2;
  return career;
}
