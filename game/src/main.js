// main.js — Lantern Reach game state and loop. Screens: title (sortie
// select over the living coast), briefing with the fuel planner, flight,
// the refit hangar, and the flight-recorder debrief. Deterministic
// ?shot= scenes stage composed frames for screenshots without touching
// the saved career.

import { clamp } from './rng.js';
import { SORTIES, sortieByNumber, buildSortieRoute, riverCenterX } from './missions.js';
import { statsForOwned, REFIT_SLOTS, refitsInSlot } from './refits.js';
import { freshDamage, overallHull, damageEffects } from './damageModel.js';
import { gradeTouchdown, approachAdvice } from './landingGrader.js';
import {
  createRecorder, recorderStart, recorderSample, recorderEvent,
} from './flightRecorder.js';
import {
  loadCareer, settleSortie, buyRefit, seededDisplayCareer,
} from './career.js';
import { createInput, pollInput, takeClick, pointInRect } from './input.js';
import { createAudio } from './audio.js';
import {
  createPlane, stepFlight, stepObjectives, currentObjective,
  dropCargo, stepCargo, buildHazards, stepHazards,
} from './flightModel.js';
import { drawWorld } from './renderWorld.js';
import { drawPlane, primePlaneParticles } from './renderPlane.js';
import { drawHud } from './hudGauges.js';
import { computeResult, drawDebrief, debriefButtons } from './debrief.js';
import {
  drawTitle, drawBriefing, drawHangar, drawPause,
  titleButtons, sortieRowRect, briefingFuelRects, briefingButtons,
  hangarCardRect, hangarButtons, FUEL_LOADS, fuelLoadEffects,
} from './screens.js';

const WIDTH = 1280;
const HEIGHT = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shotScene = params.get('shot');

const game = {
  screen: 'title',
  paused: false,
  time: 0,
  career: shotScene ? seededDisplayCareer() : loadCareer(),
  selectedSortie: 1,
  fuelChoice: 1,
  route: null,
  plane: null,
  damage: freshDamage(),
  stats: null,
  crates: [],
  hazards: [],
  recorder: createRecorder(),
  messages: [],
  combo: 0,
  bestCombo: 0,
  comboBonus: 0,
  result: null,
  gradeResult: null,
  newFeats: [],
  hangarMessage: null,
  dropsRemaining: 0,
  approach: null,
  warnTimer: 0,
  shotMode: Boolean(shotScene),
};
game.selectedSortie = clamp(game.career.unlockedSortie, 1, SORTIES.length);

// A display route + plane so title/hangar/briefing always have the coast
// alive behind their panels.
function stageBackdrop(sortieNumber, z, y, bank) {
  const sortie = sortieByNumber(sortieNumber);
  game.route = buildSortieRoute(sortie);
  game.stats = statsForOwned(game.career.ownedRefits);
  game.plane = createPlane(game.stats, game.stats.fuelCapacity * 0.8);
  game.plane.z = z;
  game.plane.x = riverCenterX(z) - 24;
  game.plane.y = y;
  game.plane.bank = bank;
  game.plane.pitch = 3;
  game.plane.speed = 47;
  game.plane.throttle = 0.68;
  game.plane.heading = 36;
  game.hazards = buildHazards(sortie, game.route.routeLength);
  game.crates = [];
  game.damage = freshDamage();
}

function toast(text, tone = 'info') {
  game.messages.push({ text, tone, age: 0 });
  if (game.messages.length > 3) game.messages.shift();
}

// Lantern chain: consecutive objectives without a miss build a combo
// multiplier; each chained success banks bonus coins for the pay slip.
function bumpCombo() {
  game.combo += 1;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  if (game.combo >= 2) {
    const bonus = game.combo * 10;
    game.comboBonus += bonus;
    toast(`✦ Lantern chain ×${game.combo} — combo bonus +${bonus}`, 'good');
  }
}

function breakCombo() {
  if (game.combo >= 3) toast(`Lantern chain broken at ×${game.combo}`, 'bad');
  game.combo = 0;
}

function startSortie(sortieNumber) {
  const sortie = sortieByNumber(sortieNumber);
  const load = FUEL_LOADS[game.fuelChoice];
  const effects = fuelLoadEffects(load);
  game.route = buildSortieRoute(sortie);
  game.stats = statsForOwned(game.career.ownedRefits);
  game.stats.stallSpeed += effects.stallPenalty;
  game.stats.fuelBurnFactor *= effects.burnFactor;
  const fuel = Math.round(game.stats.fuelCapacity * load.fraction);
  game.plane = createPlane(game.stats, fuel);
  game.damage = freshDamage();
  game.crates = [];
  game.hazards = buildHazards(sortie, game.route.routeLength);
  game.dropsRemaining = sortie.drops;
  game.messages = [];
  game.combo = 0;
  game.bestCombo = 0;
  game.comboBonus = 0;
  game.result = null;
  game.gradeResult = null;
  game.newFeats = [];
  game.paused = false;
  recorderStart(game.recorder, 0);
  recorderEvent(game.recorder, game.plane, 'takeoff', 'Takeoff');
  game.screen = 'flight';
  audio.startEngine();
  toast(`Sortie ${sortie.number} — ${sortie.name}. Follow the gold arrow.`, 'info');
}

function finishSortie(gradeResult) {
  const sortie = game.route.sortie;
  game.gradeResult = gradeResult;
  recorderEvent(game.recorder, game.plane, gradeResult.crashed ? 'crash' : 'landing',
    gradeResult.crashed ? 'Crash' : `Landing ${gradeResult.grade}`);
  game.result = computeResult({
    sortie,
    route: game.route,
    gradeResult,
    damage: game.damage,
    recorder: game.recorder,
    plane: game.plane,
    comboBonus: game.comboBonus,
    bestCombo: game.bestCombo,
  });
  game.newFeats = game.shotMode ? [] : settleSortie(game.career, game.result);
  // Park her on the water for the debrief backdrop.
  game.plane.y = Math.max(1.1, Math.min(game.plane.y, 3));
  game.plane.speed = 0;
  game.plane.throttle = 0;
  game.plane.bank *= 0.3;
  game.plane.pitch = 1;
  game.plane.spray = gradeResult.crashed ? 0 : 0.55;
  game.screen = 'debrief';
  if (gradeResult.crashed) audio.crash();
  else audio.splashLanding(gradeResult.grade);
}

function handleFlightEvents(events) {
  for (const event of events) {
    switch (event.kind) {
      case 'ring-hit':
        toast(event.objective.quality === 'centre'
          ? '◉ Ring — dead centre! +40' : '◉ Ring threaded +25', 'good');
        bumpCombo();
        audio.ringChime();
        recorderEvent(game.recorder, game.plane, 'ring', 'Ring');
        break;
      case 'ring-miss':
        toast('Ring missed — the lanterns dim behind you', 'bad');
        breakCombo();
        audio.ringMiss();
        break;
      case 'rescue-done':
        toast('✚ Keeper aboard! She waves at the storm.', 'good');
        bumpCombo();
        audio.rescueCheer();
        recorderEvent(game.recorder, game.plane, 'rescue', 'Rescue');
        break;
      case 'rescue-miss':
        toast('The raft flare fades astern…', 'bad');
        breakCombo();
        break;
      case 'escape-done':
        toast('⛈ Through the cell! +90', 'good');
        bumpCombo();
        audio.thunder();
        recorderEvent(game.recorder, game.plane, 'escape', 'Storm escape');
        break;
      case 'drop-miss':
        toast('Barge astern — that crate stays aboard', 'bad');
        breakCombo();
        break;
      case 'scrape':
        toast('Rock scrape! Hull and wing torn', 'bad');
        breakCombo();
        audio.scrape();
        break;
      case 'bird-strike':
        toast('Bird strike! Engine and radio hit', 'bad');
        audio.birdStrike();
        break;
      case 'debris-hit':
        toast('Floating debris through the floats!', 'bad');
        audio.scrape();
        break;
      case 'lightning':
        toast('⚡ Lightning — radio crackles and dies a little', 'bad');
        audio.thunder();
        break;
      case 'fuel-empty':
        toast('Tanks dry — glide her home, pilot', 'bad');
        audio.warningBeep();
        break;
      default:
        break;
    }
  }
}

function tryDropCargo() {
  if (game.dropsRemaining <= 0) {
    toast('Cargo rack empty', 'bad');
    audio.denied();
    return;
  }
  const target = game.route.objectives.find(
    (o) => o.kind === 'drop' && !o.done && !o.missed,
  ) ?? null;
  game.crates.push({ ...dropCargo(game.plane, target), splashAge: 0, scored: false });
  game.dropsRemaining -= 1;
  audio.cargoRelease();
  recorderEvent(game.recorder, game.plane, 'drop', 'Cargo away');
  toast(target ? '▣ Cargo away — watch the splash' : '▣ Cargo away (no barge targeted)', 'info');
}

function updateFlight(dt) {
  const plane = game.plane;
  const prevZ = plane.z;
  const events = [];
  const env = {
    stats: game.stats,
    damage: game.damage,
    front: game.route.front,
    cells: game.route.cells,
    events,
    lastScrapeAt: game.lastScrapeAt,
  };
  stepFlight(plane, input, env, dt);
  game.lastScrapeAt = env.lastScrapeAt;
  stepObjectives(plane, game.route, prevZ, events);
  stepHazards(plane, game.hazards, env);
  handleFlightEvents(events);

  // Falling crates and their splash scores.
  for (const crate of game.crates) {
    const wasFalling = !crate.landed;
    stepCargo(crate, plane, game.stats, dt);
    if (crate.landed) {
      crate.splashAge += dt;
      if (wasFalling && !crate.scored) {
        crate.scored = true;
        const target = crate.target;
        audio.cargoSplash(crate.score >= 45);
        if (target && !target.done && !target.missed) {
          target.score = crate.score;
          if (crate.score >= 25) {
            target.done = true;
            toast(`▣ Splash! Drop scored ${crate.score}/100`, crate.score >= 70 ? 'good' : 'info');
            if (crate.score >= 50) bumpCombo();
          } else {
            target.missed = true;
            toast(`▣ Wide of the barge — ${crate.score}/100`, 'bad');
            breakCombo();
          }
          recorderEvent(game.recorder, plane, 'splash', `Drop ${crate.score}`);
        }
      }
    }
  }
  game.crates = game.crates.filter((c) => !c.landed || c.splashAge < 2.2);

  recorderSample(game.recorder, dt, plane, overallHull(game.damage), plane.stormInfluence);

  // Approach guidance once the lane is the business at hand.
  const next = currentObjective(game.route);
  const landing = game.route.landing;
  game.approach = (next === landing || plane.z > landing.z - 1600)
    ? approachAdvice(plane, landing) : null;

  // Stall / low-fuel audio warnings, throttled.
  game.warnTimer -= dt;
  if (game.warnTimer <= 0) {
    if (plane.stalled) { audio.stallHorn(); game.warnTimer = 0.9; }
    else if (!plane.engineOut && plane.fuel < game.stats.fuelCapacity * 0.14) {
      audio.warningBeep();
      game.warnTimer = 1.6;
    }
  }

  // Touchdown, bounce, or wreck.
  const effects = damageEffects(game.damage);
  if (effects.destroyed && plane.y <= 26) {
    finishSortie(gradeTouchdown({
      sinkRate: Math.max(8, -plane.vy), speed: plane.speed,
      lateralOffset: plane.x - landing.x, bankDeg: plane.bank, inLane: false,
    }, game.stats.landingTolerance));
    return;
  }
  if (plane.y <= 0.4) {
    const inLane = Math.abs(plane.x - landing.x) <= landing.laneHalfWidth + 14
      && plane.z > landing.z - 560 && plane.z < landing.z + 240;
    const landingPhase = next === landing || plane.z > landing.z - 1600;
    const gentle = -plane.vy < 3.2 && plane.speed > 34 && Math.abs(plane.bank) < 16;
    if (!landingPhase && gentle && !inLane) {
      // A float kiss at speed: bounce back into the air, pay in paint.
      plane.y = 2.4;
      plane.vy = 2.6;
      plane.pitch = Math.max(plane.pitch, 6);
      game.damage.hull = Math.max(0, game.damage.hull - 4 * game.stats.damageFactor);
      toast('Floats kissed the water — climb, pilot!', 'bad');
      audio.cargoSplash(false);
      return;
    }
    finishSortie(gradeTouchdown({
      sinkRate: -plane.vy,
      speed: plane.speed,
      lateralOffset: plane.x - landing.x,
      bankDeg: plane.bank,
      inLane,
    }, game.stats.landingTolerance));
    return;
  }
  if (plane.z > landing.z + 760) {
    // Overshot the whole lane: settle it as an off-lane arrival.
    finishSortie(gradeTouchdown({
      sinkRate: Math.max(1.2, -plane.vy),
      speed: plane.speed,
      lateralOffset: plane.x - landing.x,
      bankDeg: plane.bank,
      inLane: false,
    }, game.stats.landingTolerance));
  }
}

// --- Input routing per screen ----------------------------------------
function handleKeysAndClicks() {
  const pointer = input.pointer;
  if (input.pressed('KeyM')) {
    const muted = audio.toggleMute();
    toast(muted ? 'Sound muted' : 'Sound on', 'info');
  }

  if (game.screen === 'title') {
    if (input.pressed('ArrowUp') || input.pressed('KeyW')) {
      game.selectedSortie = clamp(game.selectedSortie - 1, 1, game.career.unlockedSortie);
      stageBackdrop(game.selectedSortie, 2400, 66, -13);
    }
    if (input.pressed('ArrowDown') || input.pressed('KeyS')) {
      game.selectedSortie = clamp(game.selectedSortie + 1, 1, game.career.unlockedSortie);
      stageBackdrop(game.selectedSortie, 2400, 66, -13);
    }
    if (input.pressed('Enter')) { game.screen = 'briefing'; audio.uiClick(); }
    if (input.pressed('KeyH')) { game.screen = 'hangar'; audio.uiClick(); }
    SORTIES.forEach((sortie, i) => {
      const rect = sortieRowRect(i);
      if (sortie.number <= game.career.unlockedSortie && takeClick(input, rect)) {
        if (game.selectedSortie === sortie.number) game.screen = 'briefing';
        game.selectedSortie = sortie.number;
        stageBackdrop(sortie.number, 2400, 66, -13);
        audio.uiClick();
      }
    });
    const [fly, hangar] = titleButtons(WIDTH, HEIGHT);
    if (takeClick(input, fly.rect)) { game.screen = 'briefing'; audio.startEngine(); audio.uiClick(); }
    if (takeClick(input, hangar.rect)) { game.screen = 'hangar'; audio.uiClick(); }
  } else if (game.screen === 'briefing') {
    if (input.pressed('Digit1')) game.fuelChoice = 0;
    if (input.pressed('Digit2')) game.fuelChoice = 1;
    if (input.pressed('Digit3')) game.fuelChoice = 2;
    if (input.pressed('ArrowLeft')) game.fuelChoice = clamp(game.fuelChoice - 1, 0, 2);
    if (input.pressed('ArrowRight')) game.fuelChoice = clamp(game.fuelChoice + 1, 0, 2);
    if (input.pressed('Enter')) startSortie(game.selectedSortie);
    if (input.pressed('Escape')) game.screen = 'title';
    briefingFuelRects(WIDTH).forEach((rect, i) => {
      if (takeClick(input, rect)) { game.fuelChoice = i; audio.uiClick(); }
    });
    const [takeoff, back] = briefingButtons(WIDTH, HEIGHT);
    if (takeClick(input, takeoff.rect)) startSortie(game.selectedSortie);
    if (takeClick(input, back.rect)) game.screen = 'title';
  } else if (game.screen === 'flight') {
    if (input.pressed('KeyP') || input.pressed('Escape')) {
      if (game.paused && input.held.has('Escape')) {
        game.paused = false;
        game.screen = 'title';
        stageBackdrop(game.selectedSortie, 2400, 66, -13);
      } else {
        game.paused = !game.paused;
      }
    }
    if (!game.paused && input.pressed('Space')) tryDropCargo();
  } else if (game.screen === 'hangar') {
    if (input.pressed('Escape')) game.screen = 'title';
    if (input.pressed('Enter')) game.screen = 'briefing';
    REFIT_SLOTS.forEach((slot, slotIndex) => {
      refitsInSlot(slot.id).forEach((refit, tierIndex) => {
        const rect = hangarCardRect(slotIndex, tierIndex, WIDTH);
        if (takeClick(input, rect) && !game.career.ownedRefits.includes(refit.id)) {
          const outcome = game.shotMode ? { ok: false, reason: 'shot' } : buyRefit(game.career, refit.id);
          if (outcome.ok) {
            game.hangarMessage = { text: `✓ ${refit.name} fitted. She feels it already.`, tone: 'good' };
            game.stats = statsForOwned(game.career.ownedRefits);
            audio.buyClink();
          } else {
            game.hangarMessage = {
              text: outcome.reason === 'coins'
                ? `Not enough coins for ${refit.name} — fly another sortie.`
                : `Fit the earlier ${slot.name.toLowerCase()} tier first.`,
              tone: 'bad',
            };
            audio.denied();
          }
        }
      });
    });
    const [fly, title] = hangarButtons(WIDTH, HEIGHT);
    if (takeClick(input, fly.rect)) game.screen = 'briefing';
    if (takeClick(input, title.rect)) game.screen = 'title';
  } else if (game.screen === 'debrief') {
    const goNext = () => {
      game.selectedSortie = game.result.crashed
        ? game.result.sortieNumber
        : clamp(game.result.sortieNumber + 1, 1, SORTIES.length);
      game.screen = 'briefing';
      stageBackdrop(game.selectedSortie, 2400, 66, -13);
    };
    if (input.pressed('Enter')) goNext();
    if (input.pressed('KeyH')) game.screen = 'hangar';
    if (input.pressed('Escape')) {
      game.screen = 'title';
      stageBackdrop(game.selectedSortie, 2400, 66, -13);
    }
    for (const btn of debriefButtons(WIDTH, HEIGHT, game.result)) {
      if (takeClick(input, btn.rect)) {
        if (btn.id === 'hangar') game.screen = 'hangar';
        else if (btn.id === 'next') goNext();
        else { game.screen = 'title'; stageBackdrop(game.selectedSortie, 2400, 66, -13); }
        audio.uiClick();
      }
    }
  }
  void pointer;
  input.pointer.clicked = null;
}

// --- Rendering ---------------------------------------------------------
function worldView(dt) {
  return {
    width: WIDTH,
    height: HEIGHT,
    plane: game.plane,
    route: game.route,
    front: game.route.front,
    palette: game.route.front.palette,
    time: game.time,
    crates: game.crates,
    hazards: game.hazards,
    nextObjective: currentObjective(game.route),
    dt,
  };
}

function render(dt) {
  const view = worldView(dt);
  const camera = drawWorld(ctx, view);
  drawPlane(ctx, {
    width: WIDTH, height: HEIGHT, plane: game.plane,
    damage: game.damage, time: game.time, dt,
    scale: game.screen === 'title' ? 0.94 : game.screen === 'debrief' ? 0.82 : 1,
    centerX: game.screen === 'debrief' ? WIDTH * 0.19 : undefined,
  });

  if (game.screen === 'flight') {
    drawHud(ctx, {
      width: WIDTH, height: HEIGHT, plane: game.plane, route: game.route,
      damage: game.damage, stats: game.stats, camera,
      nextObjective: view.nextObjective, time: game.time,
      messages: game.messages, approach: game.approach, combo: game.combo,
    });
    if (game.paused) drawPause(ctx, { width: WIDTH, height: HEIGHT });
  } else if (game.screen === 'title') {
    drawTitle(ctx, {
      width: WIDTH, height: HEIGHT, career: game.career,
      selectedSortie: game.selectedSortie, pointer: input.pointer, time: game.time,
    });
  } else if (game.screen === 'briefing') {
    ctx.fillStyle = 'rgba(8, 12, 22, 0.42)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    drawBriefing(ctx, {
      width: WIDTH, height: HEIGHT, sortie: sortieByNumber(game.selectedSortie),
      career: game.career, stats: statsForOwned(game.career.ownedRefits),
      fuelChoice: game.fuelChoice, pointer: input.pointer,
    });
  } else if (game.screen === 'hangar') {
    drawHangar(ctx, {
      width: WIDTH, height: HEIGHT, career: game.career,
      pointer: input.pointer, message: game.hangarMessage,
    });
  } else if (game.screen === 'debrief') {
    // Dim the lane scene a touch; the paperwork owns the right side.
    const shade = ctx.createLinearGradient(WIDTH * 0.3, 0, WIDTH * 0.55, 0);
    shade.addColorStop(0, 'rgba(8,12,22,0)');
    shade.addColorStop(1, 'rgba(8,12,22,0.45)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    drawDebrief(ctx, {
      width: WIDTH, height: HEIGHT, result: game.result,
      gradeResult: game.gradeResult, recorder: game.recorder,
      damage: game.damage, newFeats: game.newFeats, pointer: input.pointer,
    });
  }

  // Warm vignette to seat the frame.
  const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.42, WIDTH / 2, HEIGHT / 2, HEIGHT * 0.95);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(6,8,16,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

// --- Deterministic screenshot scenes -----------------------------------
function syntheticRecorder(plane, stormSpan) {
  recorderStart(game.recorder, 0);
  for (let t = 0; t <= 176; t += 2) {
    const alt = 62 + Math.sin(t * 0.045) * 34 + (t > 150 ? -(t - 150) * 2.1 : 0);
    game.recorder.samples.push({
      t,
      alt: Math.max(1, alt),
      speed: 45 + Math.sin(t * 0.07) * 7 - (t > 150 ? (t - 150) * 0.5 : 0),
      bank: Math.sin(t * 0.11) * 26,
      hull: 100 - Math.max(0, t - 70) * 0.14,
      storm: t > stormSpan[0] && t < stormSpan[1] ? 0.8 : 0.05,
      fuel: 118 - t * 0.32,
    });
  }
  plane.flightTime = 176;
  for (const [t, label] of [[18, 'Ring'], [52, 'Drop 88'], [96, 'Storm escape'], [128, 'Rescue'], [174, 'Landing S']]) {
    game.recorder.events.push({ t, kind: 'mark', label, z: t * 46 });
  }
}

function stageShotScene(scene) {
  game.time = 12.4;
  if (scene === 'flight') {
    game.selectedSortie = 6;
    stageBackdrop(6, 0, 70, -15);
    const rings = game.route.objectives.filter((o) => o.kind === 'ring');
    const targetRing = rings[3];
    // Earlier objectives resolved: mostly gold, one missed, for the pips.
    game.route.objectives.forEach((o) => {
      if (o.z < targetRing.z - 10) {
        if (o.kind === 'ring' && o === rings[1]) o.missed = true;
        else if (o.kind === 'drop') { o.done = true; o.score = 88; }
        else o.done = true;
      }
    });
    const plane = game.plane;
    plane.z = targetRing.z - 315;
    plane.x = targetRing.x - 62;
    plane.y = targetRing.y + 13;
    plane.bank = -16;
    plane.pitch = 3.5;
    plane.speed = 47.5;
    plane.throttle = 0.7;
    plane.heading = 38;
    plane.fuel = 84;
    plane.vx = -7.5;
    plane.vy = 2.4;
    plane.windX = 4.9;
    plane.stormInfluence = 0.22;
    game.damage = { engine: 88, wing: 92, hull: 84, radio: 100 };
    game.stats = statsForOwned(game.career.ownedRefits);
    // A storm cell standing off the starboard bow, rain shaft and all.
    if (game.route.cells.length) {
      game.route.cells[0].z = plane.z + 1850;
      game.route.cells[0].xOffset = 540;
      game.route.cells[0].radius = 340;
    }
    game.crates = [{
      x: plane.x + 30, y: plane.y - 26, z: plane.z + 130,
      vx: 2, vy: -9, vz: 40, target: null, landed: false, score: 0, splashAge: 0,
    }];
    game.combo = 4;
    game.bestCombo = 4;
    game.comboBonus = 90;
    game.messages = [{ text: '✦ Lantern chain ×4 — combo bonus +40', tone: 'good', age: 0.4 }, { text: '◉ Ring — dead centre! +40', tone: 'good', age: 0.9 }];
    syntheticRecorder(plane, [70, 104]);
    primePlaneParticles();
    game.screen = 'flight';
  } else if (scene === 'title') {
    game.selectedSortie = 7;
    stageBackdrop(7, 2650, 64, -14);
    game.plane.heading = 34;
    primePlaneParticles();
    game.screen = 'title';
  } else if (scene === 'hangar') {
    stageBackdrop(7, 2650, 64, -10);
    game.hangarMessage = { text: '✓ Coast Chart Plotter fitted — storm cells now charted.', tone: 'good' };
    game.screen = 'hangar';
  } else if (scene === 'debrief') {
    game.selectedSortie = 6;
    stageBackdrop(6, 0, 2, -4);
    const landing = game.route.landing;
    game.route.objectives.forEach((o) => {
      if (o.kind === 'drop') { o.done = true; o.score = o.id === 'drop-0' ? 88 : 76; }
      else if (o.kind === 'ring' && o.id === 'ring-2') o.missed = true;
      else o.done = true;
    });
    const plane = game.plane;
    plane.z = landing.z - 130;
    plane.x = landing.x + 6;
    plane.y = 1.4;
    plane.bank = -3;
    plane.pitch = 2;
    plane.speed = 0;
    plane.throttle = 0;
    plane.spray = 0.7;
    plane.heading = 41;
    plane.fuel = 47;
    game.damage = { engine: 88, wing: 92, hull: 84, radio: 100 };
    syntheticRecorder(plane, [70, 104]);
    const gradeResult = gradeTouchdown(
      { sinkRate: 0.9, speed: 30.5, lateralOffset: 6, bankDeg: 3, inLane: true },
      game.stats.landingTolerance,
    );
    game.gradeResult = gradeResult;
    game.result = computeResult({
      sortie: game.route.sortie, route: game.route, gradeResult,
      damage: game.damage, recorder: game.recorder, plane,
      comboBonus: game.comboBonus, bestCombo: game.bestCombo,
    });
    game.newFeats = [{ id: 'storm-runner', name: 'Storm Runner', bonus: 200 }];
    primePlaneParticles();
    game.screen = 'debrief';
  } else {
    stageBackdrop(game.selectedSortie, 2400, 66, -13);
  }
}

// --- Boot + loop ---------------------------------------------------------
if (shotScene) stageShotScene(shotScene);
else stageBackdrop(game.selectedSortie, 2400, 66, -13);

// Harmless debug handle for automated checks.
window.__lantern = {
  get state() {
    const next = game.route ? currentObjective(game.route) : null;
    return {
      screen: game.screen,
      paused: game.paused,
      sortie: game.route?.sortie.number ?? null,
      selectedSortie: game.selectedSortie,
      plane: game.plane ? {
        x: Math.round(game.plane.x), y: Math.round(game.plane.y),
        z: Math.round(game.plane.z), speed: Math.round(game.plane.speed * 10) / 10,
        bank: Math.round(game.plane.bank), throttle: Math.round(game.plane.throttle * 100) / 100,
        fuel: Math.round(game.plane.fuel), stalled: game.plane.stalled,
      } : null,
      objective: next ? next.kind : null,
      objectivesDone: game.route ? game.route.objectives.filter((o) => o.done).length : 0,
      hull: overallHull(game.damage),
      coins: game.career.coins,
    };
  },
};

let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.033);
  lastTimestamp = timestamp;
  if (!game.shotMode) {
    game.time += dt;
    pollInput(input);
    handleKeysAndClicks();
    for (const message of game.messages) message.age += dt;
    game.messages = game.messages.filter((m) => m.age < 3.4);
    if (game.screen === 'flight' && !game.paused) updateFlight(dt);
    if (game.screen === 'title' || game.screen === 'hangar' || game.screen === 'briefing') {
      // The coast drifts past behind the panels.
      game.plane.z += dt * 21;
      game.plane.bank = -13 + Math.sin(game.time * 0.4) * 5;
      game.plane.x = riverCenterX(game.plane.z) - 24 + Math.sin(game.time * 0.3) * 14;
      if (game.plane.z > game.route.routeLength - 900) game.plane.z = 900;
    }
    audio.updateEngine(game.plane.throttle, game.plane.speed,
      game.damage.engine, game.screen === 'flight');
    render(game.screen === 'flight' && game.paused ? 0 : dt);
  } else {
    render(0);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('pointerdown', () => audio.startEngine(), { once: true });
window.addEventListener('keydown', () => audio.startEngine(), { once: true });
void pointInRect;
