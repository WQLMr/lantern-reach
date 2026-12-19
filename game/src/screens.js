// screens.js — title, briefing (with the fuel planner) and the refit
// hangar. The world renders behind the title so the first frame is
// already the Shattered Coast; the hangar is where earnings become
// thrust, wing, hull, tanks, radio and cargo gear. Layout helpers are
// exported so click handling in main.js uses the exact same rectangles.

import { formatMoney } from './rng.js';
import { SORTIES, estimateRouteFuel } from './missions.js';
import { STORM_FRONTS, frontForSortie } from './stormFronts.js';
import { REFIT_SLOTS, refitsInSlot, slotState, statsForOwned } from './refits.js';
import { FEATS, careerSummary } from './career.js';

const INK = '#f3e9d2';
const AMBER = '#ffd166';
const TEAL = '#6fd3c9';
const ROSE = '#e88ca0';
const FRONT_COLOURS = ['#f2b879', '#8fb8a8', '#a9bfff'];

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(9, 15, 27, ${alpha})`;
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.42)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

function button(ctx, rect, labelText, pointer, primary = false) {
  const hover = pointer && pointer.x >= rect.x && pointer.x <= rect.x + rect.w
    && pointer.y >= rect.y && pointer.y <= rect.y + rect.h;
  ctx.fillStyle = hover || primary ? 'rgba(255,209,102,0.94)' : 'rgba(20, 34, 54, 0.9)';
  ctx.strokeStyle = 'rgba(255,209,102,0.75)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = hover || primary ? '#1b2740' : '#fff6dd';
  ctx.font = '700 17px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(labelText, rect.x + rect.w / 2, rect.y + rect.h / 2 + 6);
  ctx.textAlign = 'left';
  return hover;
}

export function sortieRowRect(index) {
  return { x: 36, y: 238 + index * 35, w: 372, h: 32 };
}

export function titleButtons(width, height) {
  return [
    { id: 'fly', rect: { x: 36, y: height - 92, w: 252, h: 56 } },
    { id: 'hangar', rect: { x: 304, y: height - 92, w: 212, h: 56 } },
  ];
}

// view: { width, height, career, selectedSortie, pointer, time }
export function drawTitle(ctx, view) {
  const { width, height, career, selectedSortie, pointer } = view;
  // Soft darkening on the left so text sits over the scene, not in it.
  const shade = ctx.createLinearGradient(0, 0, width * 0.62, 0);
  shade.addColorStop(0, 'rgba(8, 12, 22, 0.66)');
  shade.addColorStop(1, 'rgba(8, 12, 22, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = AMBER;
  ctx.font = '600 15px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('✦  THE SHATTERED COAST MAIL RUN  ✦', 40, 58);
  ctx.fillStyle = '#fff6dd';
  ctx.font = '800 76px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('LANTERN', 36, 128);
  ctx.fillText('REACH', 36, 196);
  ctx.fillStyle = 'rgba(243,233,210,0.92)';
  ctx.font = '600 16.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('12 sorties · 3 storm fronts · 18 refits · graded water landings', 40, 226 - 14);
  // (sortie list starts below the subtitle)
  drawSortieList(ctx, view, 226);

  const summary = careerSummary(career);
  const cx = width - 356;
  panel(ctx, cx, height - 252, 320, 216, 0.74);
  ctx.fillStyle = AMBER;
  ctx.font = '700 14px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('PILOT CAREER', cx + 20, height - 222);
  ctx.fillStyle = INK;
  ctx.font = '15.5px "Avenir Next", system-ui, sans-serif';
  const lines = [
    `Coins  ${formatMoney(summary.coins)}`,
    `Sorties completed  ${summary.completed}/12   ·   S landings  ${summary.sGrades}`,
    `Refits fitted  ${summary.refitsOwned}/18   ·   Feats  ${summary.featsEarned}/12`,
    `Flights flown  ${summary.sortiesFlown}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, cx + 20, height - 192 + i * 26));
  ctx.fillStyle = 'rgba(243,233,210,0.72)';
  ctx.font = '13.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('Arrows / WASD bank & pitch', cx + 20, height - 78);
  ctx.fillText('Shift/Ctrl throttle · Space cargo · drag to steer', cx + 20, height - 56);
  void selectedSortie;

  const [fly, hangar] = titleButtons(width, height);
  button(ctx, fly.rect, `✈  Fly sortie ${selectedSortie}`, pointer, true);
  button(ctx, hangar.rect, '⚙  Hangar & refits', pointer);
}

function drawSortieList(ctx, view, topY) {
  const { career, selectedSortie, pointer } = view;
  SORTIES.forEach((sortie, i) => {
    const rect = { x: 36, y: topY + 12 + i * 35, w: 372, h: 32 };
    const unlocked = sortie.number <= career.unlockedSortie;
    const selected = sortie.number === selectedSortie;
    const front = frontForSortie(sortie.number);
    const frontIndex = STORM_FRONTS.indexOf(front);
    const hover = pointer && pointer.x >= rect.x && pointer.x <= rect.x + rect.w
      && pointer.y >= rect.y && pointer.y <= rect.y + rect.h;
    ctx.fillStyle = selected ? 'rgba(255,209,102,0.9)'
      : hover && unlocked ? 'rgba(40, 58, 88, 0.85)' : 'rgba(9, 15, 27, 0.62)';
    ctx.strokeStyle = selected ? AMBER : 'rgba(255,209,102,0.3)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = FRONT_COLOURS[frontIndex];
    ctx.beginPath();
    ctx.arc(rect.x + 18, rect.y + 16, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = selected ? '#1b2740' : unlocked ? '#fff6dd' : 'rgba(243,233,210,0.42)';
    ctx.font = '700 14.5px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(`${sortie.number}. ${sortie.name}`, rect.x + 34, rect.y + 21);
    ctx.font = '13px "Avenir Next", system-ui, sans-serif';
    ctx.textAlign = 'right';
    const grade = career.bestGrades[sortie.number];
    ctx.fillText(unlocked ? (grade ? `best ${grade} · ${formatMoney(sortie.pay)}` : formatMoney(sortie.pay)) : '🔒 locked',
      rect.x + rect.w - 14, rect.y + 21);
    ctx.textAlign = 'left';
  });
}

export function briefingFuelRects(width) {
  const panelW = 640;
  const x = width / 2 - panelW / 2;
  return [0, 1, 2].map((i) => ({ x: x + 36 + i * 196, y: 452, w: 176, h: 86 }));
}

export function briefingButtons(width, height) {
  return [
    { id: 'takeoff', rect: { x: width / 2 - 300, y: height - 118, w: 280, h: 56 } },
    { id: 'back', rect: { x: width / 2 + 20, y: height - 118, w: 280, h: 56 } },
  ];
}

// Fuel planner: three loads. More fuel is safer and heavier — a full tank
// raises the stall speed a touch and burns a little faster, so the light
// load is the connoisseur's gamble on short sorties.
export const FUEL_LOADS = [
  { id: 'light', label: 'Light', fraction: 0.55, note: 'Nimble. Landings float; storms are a gamble.' },
  { id: 'standard', label: 'Standard', fraction: 0.8, note: 'The harbourmaster’s recommendation.' },
  { id: 'full', label: 'Ferry full', fraction: 1, note: 'Heavy: stall +2 kt, burn +6%. Go anywhere.' },
];

export function fuelLoadEffects(load) {
  return {
    stallPenalty: load.fraction >= 1 ? 1.1 : load.fraction >= 0.8 ? 0.4 : 0,
    burnFactor: load.fraction >= 1 ? 1.06 : 1,
  };
}

// view: { width, height, sortie, career, stats, fuelChoice, pointer }
export function drawBriefing(ctx, view) {
  const { width, height, sortie, stats, fuelChoice, pointer } = view;
  const front = frontForSortie(sortie.number);
  const panelW = 640;
  const x = width / 2 - panelW / 2;
  panel(ctx, x, 54, panelW, height - 196, 0.86);

  ctx.fillStyle = AMBER;
  ctx.font = '600 13.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(`SORTIE ${sortie.number} BRIEFING · ${front.name.toUpperCase()}`, x + 36, 102);
  ctx.fillStyle = '#fff6dd';
  ctx.font = '800 40px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(sortie.name, x + 36, 146);
  ctx.fillStyle = 'rgba(243,233,210,0.88)';
  ctx.font = '16px "Avenir Next", system-ui, sans-serif';
  wrapText(ctx, sortie.brief, x + 36, 178, panelW - 72, 23);
  ctx.fillStyle = 'rgba(243,233,210,0.66)';
  ctx.font = 'italic 14px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(front.tagline, x + 36, 232);

  const objectiveLines = [
    `◉  ${sortie.rings} lantern rings in sequence`,
    `▣  ${sortie.drops} cargo drop${sortie.drops > 1 ? 's' : ''} — SPACE over the barge, mind the drift`,
    sortie.rescue ? '✚  1 rescue pickup — fly low past the raft flare' : null,
    sortie.stormCells ? `⛈  ${sortie.stormCells} storm cell${sortie.stormCells > 1 ? 's' : ''} on route — turbulence, lightning, sideways rain` : '☀  No storm cells forecast',
    `🛬  Graded water landing in the lantern lane · contract ${formatMoney(sortie.pay)}`,
  ].filter(Boolean);
  ctx.font = '15.5px "Avenir Next", system-ui, sans-serif';
  objectiveLines.forEach((line, i) => {
    ctx.fillStyle = i === objectiveLines.length - 1 ? TEAL : INK;
    ctx.fillText(line, x + 36, 272 + i * 27);
  });

  // Fuel planner.
  const estimate = estimateRouteFuel(sortie, stats);
  ctx.fillStyle = AMBER;
  ctx.font = '700 15px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('FUEL PLANNER', x + 36, 428);
  ctx.fillStyle = 'rgba(243,233,210,0.7)';
  ctx.font = '13.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(`route burn ≈ ${estimate.stillAir} · with storm detour ≈ ${estimate.recommended} · tank ${estimate.tank}`,
    x + 170, 428);
  const rects = briefingFuelRects(width);
  FUEL_LOADS.forEach((load, i) => {
    const rect = rects[i];
    const amount = Math.round(stats.fuelCapacity * load.fraction);
    const selected = fuelChoice === i;
    const hover = pointer && pointer.x >= rect.x && pointer.x <= rect.x + rect.w
      && pointer.y >= rect.y && pointer.y <= rect.y + rect.h;
    ctx.fillStyle = selected ? 'rgba(255,209,102,0.92)' : hover ? 'rgba(40,58,88,0.9)' : 'rgba(20,34,54,0.85)';
    ctx.strokeStyle = 'rgba(255,209,102,0.65)';
    ctx.lineWidth = selected ? 2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();
    ctx.stroke();
    const ink = selected ? '#1b2740' : '#fff6dd';
    ctx.fillStyle = ink;
    ctx.font = '700 17px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(`${load.label} · ${amount}`, rect.x + 16, rect.y + 30);
    ctx.font = '12.5px "Avenir Next", system-ui, sans-serif';
    ctx.fillStyle = selected ? 'rgba(27,39,64,0.8)' : 'rgba(243,233,210,0.72)';
    wrapText(ctx, load.note, rect.x + 16, rect.y + 52, rect.w - 30, 16);
    if (amount < estimate.recommended) {
      ctx.fillStyle = selected ? '#8a2c1c' : ROSE;
      ctx.font = '700 12px "Avenir Next", system-ui, sans-serif';
      ctx.fillText('⚠ below recommended', rect.x + 16, rect.y + rect.h - 10);
    }
  });

  ctx.fillStyle = 'rgba(243,233,210,0.66)';
  ctx.font = '13.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('Arrows/WASD bank & pitch · Shift/Ctrl or R/F throttle · Space cargo · P pause · M mute', x + 36, 578);
  ctx.fillText('Mouse: hold-drag to steer, wheel for throttle. Enter takes off, Esc goes back.', x + 36, 600);

  const [takeoff, back] = briefingButtons(width, height);
  button(ctx, takeoff.rect, '✈  Take off  (Enter)', pointer, true);
  button(ctx, back.rect, 'Back  (Esc)', pointer);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

// --- Hangar -----------------------------------------------------------
export function hangarCardRect(slotIndex, tierIndex, width) {
  const margin = 36;
  const gap = 14;
  const cardW = (width - margin * 2 - gap * 5) / 6;
  return {
    x: margin + slotIndex * (cardW + gap),
    y: 252 + tierIndex * 104,
    w: cardW,
    h: 94,
  };
}

export function hangarButtons(width, height) {
  return [
    { id: 'fly', rect: { x: width - 520, y: height - 84, w: 240, h: 52 } },
    { id: 'title', rect: { x: width - 264, y: height - 84, w: 228, h: 52 } },
  ];
}

// view: { width, height, career, pointer, message }
export function drawHangar(ctx, view) {
  const { width, height, career, pointer, message } = view;
  // Dim the world behind; the hangar is a lamplit interior in spirit.
  ctx.fillStyle = 'rgba(8, 12, 22, 0.78)';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = AMBER;
  ctx.font = '600 14px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('⚙  REFIT HANGAR — 18 REFITS, 6 SLOTS', 36, 48);
  ctx.fillStyle = '#fff6dd';
  ctx.font = '800 38px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('Make her storm-worthy', 36, 90);
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.font = '800 30px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(formatMoney(career.coins), width - 36, 66);
  ctx.fillStyle = 'rgba(243,233,210,0.65)';
  ctx.font = '13px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('coins in hand', width - 36, 88);
  ctx.textAlign = 'left';

  // Sortie map strip: twelve nodes across the three fronts.
  panel(ctx, 36, 108, width - 72, 104, 0.66);
  ctx.fillStyle = 'rgba(243,233,210,0.7)';
  ctx.font = '600 12px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('THE COAST — 12 SORTIES ACROSS 3 STORM FRONTS', 56, 134);
  STORM_FRONTS.forEach((front, fi) => {
    const fx = 56 + fi * ((width - 112) / 3);
    ctx.fillStyle = FRONT_COLOURS[fi];
    ctx.font = '700 13px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(front.name, fx, 158);
  });
  SORTIES.forEach((sortie, i) => {
    const nx = 76 + i * ((width - 152) / 11);
    const ny = 186;
    const unlocked = sortie.number <= career.unlockedSortie;
    const grade = career.bestGrades[sortie.number];
    if (i > 0) {
      ctx.strokeStyle = 'rgba(243,233,210,0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nx - (width - 152) / 11 + 15, ny);
      ctx.lineTo(nx - 15, ny);
      ctx.stroke();
    }
    ctx.fillStyle = grade ? AMBER : unlocked ? '#2a828c' : 'rgba(243,233,210,0.18)';
    ctx.beginPath();
    ctx.arc(nx, ny, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = grade ? '#1b2740' : '#fff6dd';
    ctx.font = '700 12.5px "Avenir Next", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(grade ?? String(sortie.number), nx, ny + 4.5);
    ctx.textAlign = 'left';
  });

  // Refit grid: 6 slot columns × 3 tiers.
  REFIT_SLOTS.forEach((slot, slotIndex) => {
    const state = slotState(slot.id, career.ownedRefits, career.coins);
    const headRect = hangarCardRect(slotIndex, 0, width);
    ctx.fillStyle = AMBER;
    ctx.font = '700 15px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(`${slot.glyph} ${slot.name}`, headRect.x + 2, 240);
    refitsInSlot(slot.id).forEach((refit, tierIndex) => {
      const rect = hangarCardRect(slotIndex, tierIndex, width);
      const owned = career.ownedRefits.includes(refit.id);
      const isNext = state.next?.id === refit.id;
      const hover = pointer && pointer.x >= rect.x && pointer.x <= rect.x + rect.w
        && pointer.y >= rect.y && pointer.y <= rect.y + rect.h;
      ctx.fillStyle = owned ? 'rgba(42, 110, 92, 0.82)'
        : isNext && hover ? 'rgba(255,209,102,0.92)'
          : isNext ? 'rgba(32, 48, 76, 0.92)' : 'rgba(16, 24, 40, 0.78)';
      ctx.strokeStyle = owned ? '#7ee0a0' : isNext ? AMBER : 'rgba(243,233,210,0.22)';
      ctx.lineWidth = isNext || owned ? 1.6 : 1;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
      ctx.fill();
      ctx.stroke();
      const ink = isNext && hover ? '#1b2740' : '#fff6dd';
      ctx.fillStyle = ink;
      ctx.font = '700 13.5px "Avenir Next", system-ui, sans-serif';
      wrapText(ctx, `${'◆'.repeat(refit.tier)} ${refit.name}`, rect.x + 11, rect.y + 21, rect.w - 20, 16);
      ctx.font = '11.5px "Avenir Next", system-ui, sans-serif';
      ctx.fillStyle = isNext && hover ? 'rgba(27,39,64,0.82)' : 'rgba(243,233,210,0.74)';
      wrapText(ctx, refit.blurb, rect.x + 11, rect.y + 52, rect.w - 20, 14.5);
      ctx.font = '700 13px "Avenir Next", system-ui, sans-serif';
      ctx.fillStyle = owned ? '#7ee0a0' : isNext ? (state.canAfford ? (hover ? '#1b2740' : AMBER) : ROSE) : 'rgba(243,233,210,0.45)';
      ctx.fillText(owned ? '✓ fitted' : isNext ? `Buy · ${formatMoney(refit.cost)}` : `🔒 ${formatMoney(refit.cost)}`,
        rect.x + 11, rect.y + rect.h - 11);
    });
  });

  // Fitted stats + feats + message.
  const stats = statsForOwned(career.ownedRefits);
  ctx.fillStyle = 'rgba(243,233,210,0.85)';
  ctx.font = '14px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(
    `Fitted: thrust ×${stats.thrust.toFixed(2)} · stall ${Math.round(stats.stallSpeed * 1.944)} kt · tank ${stats.fuelCapacity} · radio L${stats.radioLevel} · drop score ×${stats.dropScoreFactor.toFixed(2)}`,
    36, height - 108,
  );
  const featNames = FEATS.map((f) => (career.feats.includes(f.id) ? `★ ${f.name}` : `☆ ${f.name}`));
  ctx.font = '12.5px "Avenir Next", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,209,102,0.85)';
  wrapText(ctx, `Feats: ${featNames.join('   ')}`, 36, height - 84, width - 580, 17);
  if (message) {
    ctx.fillStyle = message.tone === 'bad' ? ROSE : '#7ee0a0';
    ctx.font = '700 15px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(message.text, 36, height - 34);
  }

  const [fly, title] = hangarButtons(width, height);
  button(ctx, fly.rect, '✈  To the briefing', pointer, true);
  button(ctx, title.rect, 'Title  (Esc)', pointer);
}

export function drawPause(ctx, view) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(8, 12, 22, 0.55)';
  ctx.fillRect(0, 0, width, height);
  panel(ctx, width / 2 - 240, height / 2 - 130, 480, 260, 0.88);
  ctx.fillStyle = '#fff6dd';
  ctx.font = '800 36px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('⏸  Holding pattern', width / 2, height / 2 - 58);
  ctx.fillStyle = 'rgba(243,233,210,0.85)';
  ctx.font = '16px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('P resume · Esc abandon sortie · M mute', width / 2, height / 2 - 14);
  ctx.fillText('Arrows/WASD bank & pitch · Shift/Ctrl throttle', width / 2, height / 2 + 22);
  ctx.fillText('Space drop cargo · drag mouse to steer', width / 2, height / 2 + 50);
  ctx.textAlign = 'left';
}
