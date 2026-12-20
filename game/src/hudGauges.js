// hudGauges.js — lit instruments over the chase view: airspeed and
// altitude tapes, a heading compass, objective banner, coast-chart
// minimap, fuel and throttle, per-system damage pips, the objective
// arrow, wind readout and warning captions. Everything is drawn from
// live flight state; a dead radio really does take its instruments away.

import { clamp, wrapDegrees } from './rng.js';
import { OBJECTIVE_KINDS, riverCenterX } from './missions.js';
import { SYSTEMS, overallHull, damageEffects } from './damageModel.js';

const INK = '#f3e9d2';
const AMBER = '#ffd166';
const TEAL = '#6fd3c9';
const ROSE = '#e88ca0';

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(9, 15, 27, ${alpha})`;
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.4)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, size = 11, colour = 'rgba(243,233,210,0.65)', align = 'left') {
  ctx.fillStyle = colour;
  ctx.font = `600 ${size}px "Avenir Next", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

// Vertical tape (airspeed / altitude): ticks scroll past a fixed window
// with the current value big and boxed in the middle.
function drawTape(ctx, x, y, w, h, value, step, title, unit, dangerBelow = null) {
  panel(ctx, x, y, w, h, 0.58);
  label(ctx, title, x + w / 2, y + 18, 11, 'rgba(243,233,210,0.7)', 'center');
  const midY = y + h / 2 + 8;
  const pxPerUnit = (h - 70) / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 24, w - 6, h - 48, 8);
  ctx.clip();
  const firstTick = Math.floor((value - step * 3.4) / step) * step;
  for (let v = firstTick; v <= value + step * 3.6; v += step) {
    if (v < 0) continue;
    const ty = midY - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow
      ? 'rgba(232,120,110,0.9)' : 'rgba(243,233,210,0.75)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 22 : 14), ty);
    ctx.lineTo(x + w - 6, ty);
    ctx.stroke();
    if (major) label(ctx, String(Math.round(v)), x + 8, ty + 4, 12, INK);
  }
  ctx.restore();
  // Value window.
  const danger = dangerBelow !== null && value < dangerBelow;
  ctx.fillStyle = danger ? 'rgba(120, 26, 22, 0.92)' : 'rgba(20, 34, 54, 0.95)';
  ctx.strokeStyle = danger ? '#ff8a7a' : AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 5, midY - 17, w - 10, 34, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff6dd';
  ctx.font = '700 21px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), x + w / 2, midY + 7);
  ctx.textAlign = 'left';
  label(ctx, unit, x + w / 2, y + h - 9, 10, 'rgba(243,233,210,0.6)', 'center');
}

function drawCompass(ctx, view) {
  const { width, plane } = view;
  const w = 330;
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 52, 0.58);
  const heading = wrapDegrees(plane.heading);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, 34, 8);
  ctx.clip();
  const pxPerDeg = 3.4;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const value = wrapDegrees(Math.round((heading + d) / 5) * 5);
    const offset = ((value - heading + 540) % 360) - 180;
    const tx = width / 2 + offset * pxPerDeg;
    if (tx < x + 6 || tx > x + w - 6) continue;
    const major = value % 45 === 0;
    ctx.strokeStyle = 'rgba(243,233,210,0.8)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + 30);
    ctx.lineTo(tx, y + (major ? 18 : 24));
    ctx.stroke();
    if (names[value]) label(ctx, names[value], tx, y + 16, 12, INK, 'center');
    else if (value % 30 === 0) label(ctx, String(value / 10).padStart(2, '0'), tx, y + 16, 10, 'rgba(243,233,210,0.6)', 'center');
  }
  ctx.restore();
  // Lubber line + digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 6, y + 34);
  ctx.lineTo(width / 2 + 6, y + 34);
  ctx.lineTo(width / 2, y + 43);
  ctx.closePath();
  ctx.fill();
  label(ctx, `HDG ${String(Math.round(heading)).padStart(3, '0')}°`, width / 2, y + 50, 11, AMBER, 'center');
}

function drawObjectiveBanner(ctx, view) {
  const { route, plane, nextObjective } = view;
  const x = 16;
  const y = 14;
  const w = 318;
  panel(ctx, x, y, w, 92, 0.66);
  label(ctx, `SORTIE ${route.sortie.number} · ${route.sortie.name.toUpperCase()}`, x + 14, y + 22, 11, AMBER);
  if (nextObjective) {
    const kind = OBJECTIVE_KINDS[nextObjective.kind];
    ctx.fillStyle = '#fff6dd';
    ctx.font = '700 19px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(kind.verb, x + 14, y + 48);
    const dist = Math.max(0, Math.round(nextObjective.z - plane.z));
    label(ctx, `${kind.label} · ${dist} m ahead`, x + 14, y + 68, 12, TEAL);
  } else {
    ctx.fillStyle = '#fff6dd';
    ctx.font = '700 19px "Avenir Next", system-ui, sans-serif';
    ctx.fillText('Route complete', x + 14, y + 48);
  }
  // Progress pips: gold done, rose missed, hollow remaining.
  let px = x + 14;
  for (const objective of route.objectives) {
    ctx.beginPath();
    ctx.arc(px + 5, y + 82, 5, 0, Math.PI * 2);
    if (objective.done) {
      ctx.fillStyle = AMBER;
      ctx.fill();
    } else if (objective.missed) {
      ctx.fillStyle = ROSE;
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(243,233,210,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    px += 17;
  }
}

// Coast chart: the whole route as a vertical strip — river meander,
// objectives, storm cells (with the plotter refit), landing lane, plane.
function drawMinimap(ctx, view) {
  const { width, route, plane, damage, stats, time } = view;
  const w = 148;
  const h = 252;
  const x = width - w - 16;
  const y = 14;
  panel(ctx, x, y, w, h, 0.62);
  label(ctx, 'COAST CHART', x + w / 2, y + 19, 11, 'rgba(243,233,210,0.7)', 'center');
  const effects = damageEffects(damage);
  if (!effects.radioAlive) {
    ctx.fillStyle = 'rgba(232,140,160,0.16)';
    for (let i = 0; i < 90; i += 1) {
      ctx.fillRect(x + 8 + Math.random() * (w - 16), y + 28 + Math.random() * (h - 44), 3, 2);
    }
    label(ctx, 'RADIO OUT', x + w / 2, y + h / 2, 15, ROSE, 'center');
    return;
  }
  const plotX = x + 14;
  const plotY = y + 30;
  const plotW = w - 28;
  const plotH = h - 48;
  const zToY = (z) => plotY + plotH - clamp(z / route.routeLength, 0, 1) * plotH;
  const xToPx = (wx, z) => plotX + plotW / 2 + clamp((wx - riverCenterX(z)) / 420, -1, 1) * (plotW / 2);

  // River ribbon.
  ctx.strokeStyle = 'rgba(111, 211, 201, 0.65)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 40; i += 1) {
    const z = (i / 40) * route.routeLength;
    const px = xToPx(riverCenterX(z), z);
    const py = zToY(z);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';

  if (stats.radioLevel >= 2) {
    for (const cell of route.cells) {
      ctx.fillStyle = 'rgba(90, 110, 180, 0.4)';
      ctx.beginPath();
      ctx.ellipse(xToPx(riverCenterX(cell.z) + cell.xOffset, cell.z), zToY(cell.z),
        clamp(cell.radius / 1700, 0.06, 0.3) * plotW, Math.max(5, cell.radius / route.routeLength * plotH), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const objective of route.objectives) {
    const px = xToPx(objective.x, objective.z);
    const py = zToY(objective.z);
    ctx.fillStyle = objective.done ? AMBER : objective.missed ? ROSE
      : objective.kind === 'landing' ? '#7ee0a0' : '#fff6dd';
    ctx.beginPath();
    ctx.arc(px, py, objective.kind === 'landing' ? 4.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Plane marker, pulsing.
  const planePx = xToPx(plane.x, plane.z);
  const planePy = zToY(plane.z);
  const pulse = 5 + Math.sin(time * 4) * 1.4;
  ctx.fillStyle = 'rgba(255,209,102,0.3)';
  ctx.beginPath();
  ctx.arc(planePx, planePy, pulse + 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6dd';
  ctx.beginPath();
  ctx.moveTo(planePx, planePy - 7);
  ctx.lineTo(planePx + 5, planePy + 5);
  ctx.lineTo(planePx - 5, planePy + 5);
  ctx.closePath();
  ctx.fill();
  label(ctx, `${Math.max(0, Math.round(route.routeLength - plane.z))} m to lane`, x + w / 2, y + h - 8, 10, 'rgba(243,233,210,0.65)', 'center');
}

function drawFuelAndThrottle(ctx, view) {
  const { height, plane, stats } = view;
  const x = 16;
  const y = height - 118;
  panel(ctx, x, y, 228, 102, 0.62);
  label(ctx, 'FUEL', x + 14, y + 22, 11, 'rgba(243,233,210,0.7)');
  const fuelFrac = clamp(plane.fuel / stats.fuelCapacity, 0, 1);
  ctx.fillStyle = 'rgba(243,233,210,0.14)';
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 30, 200, 14, 7);
  ctx.fill();
  ctx.fillStyle = fuelFrac < 0.18 ? '#ff8a7a' : fuelFrac < 0.35 ? AMBER : TEAL;
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 30, Math.max(6, 200 * fuelFrac), 14, 7);
  ctx.fill();
  label(ctx, `${Math.round(plane.fuel)} / ${stats.fuelCapacity}`, x + 214, y + 22, 11, INK, 'right');

  label(ctx, 'THROTTLE', x + 14, y + 66, 11, 'rgba(243,233,210,0.7)');
  ctx.fillStyle = 'rgba(243,233,210,0.14)';
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 74, 200, 12, 6);
  ctx.fill();
  ctx.fillStyle = plane.engineOut ? ROSE : AMBER;
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 74, Math.max(5, 200 * plane.throttle), 12, 6);
  ctx.fill();
  label(ctx, plane.engineOut ? 'ENGINE OUT' : `${Math.round(plane.throttle * 100)}%`, x + 214, y + 66, 11,
    plane.engineOut ? ROSE : INK, 'right');
}

function drawHullAndSystems(ctx, view) {
  const { width, height, damage } = view;
  const w = 228;
  const x = width - w - 16;
  const y = height - 118;
  panel(ctx, x, y, w, 102, 0.62);
  const hull = overallHull(damage);
  label(ctx, 'HULL', x + 14, y + 22, 11, 'rgba(243,233,210,0.7)');
  label(ctx, `${hull}%`, x + w - 14, y + 22, 12, hull < 35 ? ROSE : INK, 'right');
  ctx.fillStyle = 'rgba(243,233,210,0.14)';
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 30, w - 28, 12, 6);
  ctx.fill();
  ctx.fillStyle = hull < 35 ? '#ff8a7a' : hull < 65 ? AMBER : '#7ee0a0';
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 30, Math.max(5, (w - 28) * hull / 100), 12, 6);
  ctx.fill();

  // Per-system pips.
  SYSTEMS.forEach((system, i) => {
    const sx = x + 14 + i * 52;
    const value = damage[system.id];
    label(ctx, system.short, sx, y + 62, 10, 'rgba(243,233,210,0.65)');
    ctx.fillStyle = 'rgba(243,233,210,0.14)';
    ctx.beginPath();
    ctx.roundRect(sx, y + 68, 44, 9, 4);
    ctx.fill();
    ctx.fillStyle = value < 30 ? '#ff8a7a' : value < 60 ? AMBER : TEAL;
    ctx.beginPath();
    ctx.roundRect(sx, y + 68, Math.max(3, 44 * value / 100), 9, 4);
    ctx.fill();
    label(ctx, String(Math.round(value)), sx, y + 92, 10, 'rgba(243,233,210,0.75)');
  });
}

function drawWindIndicator(ctx, view) {
  const { width, plane, stats } = view;
  const x = width / 2 + 196;
  const y = 14;
  panel(ctx, x, y, 128, 52, 0.58);
  label(ctx, 'CROSSWIND', x + 12, y + 20, 10, 'rgba(243,233,210,0.65)');
  const wind = plane.windX;
  const arrowDir = wind >= 0 ? 1 : -1;
  const ax = x + 34;
  const ay = y + 38;
  ctx.strokeStyle = Math.abs(wind) > 6 ? AMBER : TEAL;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(ax - arrowDir * 16, ay);
  ctx.lineTo(ax + arrowDir * 16, ay);
  ctx.lineTo(ax + arrowDir * 8, ay - 6);
  ctx.moveTo(ax + arrowDir * 16, ay);
  ctx.lineTo(ax + arrowDir * 8, ay + 6);
  ctx.stroke();
  const readout = stats.radioLevel >= 3
    ? `${Math.abs(wind * 1.944).toFixed(0)} kt ${wind >= 0 ? '→ shore' : '← shore'}`
    : (Math.abs(wind) > 6 ? 'strong' : Math.abs(wind) > 3.5 ? 'fresh' : 'light');
  label(ctx, readout, x + 62, y + 42, 12, INK);
}

// Chevron pointing at the next objective, clamped inside the frame, with
// a distance readout once the crystal receiver is fitted.
function drawObjectiveArrow(ctx, view) {
  const { width, height, plane, nextObjective, camera, damage, stats, time } = view;
  if (!nextObjective || !camera) return;
  if (!damageEffects(damage).radioAlive) return;
  const targetY = nextObjective.kind === 'ring' ? nextObjective.y : 14;
  const p = camera.project(nextObjective.x, targetY, nextObjective.z);
  const cx = width / 2;
  const cy = height * 0.46;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const distPx = Math.hypot(dx, dy);
  const distM = Math.max(0, Math.round(nextObjective.z - plane.z));
  if (distPx < 130 && nextObjective.z > plane.z) {
    // On-screen and near centre: a small diamond marker instead.
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 11);
    ctx.lineTo(p.x + 11, p.y);
    ctx.lineTo(p.x, p.y + 11);
    ctx.lineTo(p.x - 11, p.y);
    ctx.closePath();
    ctx.stroke();
    return;
  }
  const angle = Math.atan2(dy, dx);
  const radius = 168 + Math.sin(time * 3.2) * 5;
  const ax = cx + Math.cos(angle) * radius;
  const ay = cy + Math.sin(angle) * radius * 0.72;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.lineTo(-9, -11);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-9, 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (stats.radioLevel >= 1) {
    label(ctx, `${distM} m`, ax, ay + 30, 12, AMBER, 'center');
  }
}

function drawWarnings(ctx, view) {
  const { width, plane, damage, stats } = view;
  const warnings = [];
  if (plane.stalled) warnings.push({ text: '⚠ STALL — nose down, add power', colour: '#ff8a7a', flash: true });
  if (plane.engineOut) warnings.push({ text: 'ENGINE OUT — glide to the lane', colour: ROSE, flash: false });
  else if (plane.fuel < stats.fuelCapacity * 0.16) warnings.push({ text: 'LOW FUEL', colour: AMBER, flash: true });
  if (plane.inStormCell) warnings.push({ text: '⛈ STORM CELL — turbulence', colour: '#a9bfff', flash: false });
  if (plane.y < 16 && Math.abs(plane.x - riverCenterX(plane.z)) > 105) {
    warnings.push({ text: 'TERRAIN — climb or turn to the river', colour: '#ff8a7a', flash: true });
  }
  if (damageEffects(damage).hullCritical) warnings.push({ text: 'HULL CRITICAL — land soon', colour: '#ff8a7a', flash: true });

  warnings.slice(0, 2).forEach((warning, i) => {
    if (warning.flash && Math.sin(view.time * 7) < -0.25) return;
    const w = ctx.measureText(warning.text).width + 90;
    const x = width / 2 - w / 2;
    const y = 80 + i * 40;
    panel(ctx, x, y, w, 32, 0.72);
    label(ctx, warning.text, width / 2, y + 21, 14, warning.colour, 'center');
  });
}

function drawToasts(ctx, view) {
  const { width, height, messages } = view;
  messages.slice(-2).forEach((message, i) => {
    const alpha = clamp(1.6 - message.age * 0.55, 0, 1);
    if (alpha <= 0) return;
    ctx.font = '700 19px "Avenir Next", system-ui, sans-serif';
    const w = ctx.measureText(message.text).width + 44;
    const x = width / 2 - w / 2;
    const y = height - 176 - i * 44;
    panel(ctx, x, y, w, 36, 0.68 * alpha);
    label(ctx, message.text, width / 2, y + 24, 17,
      message.tone === 'bad' ? ROSE : message.tone === 'good' ? '#7ee0a0' : AMBER, 'center');
  });
}

// Lantern-chain combo badge: gold, pulsing, impossible to miss.
function drawComboBadge(ctx, view) {
  const combo = view.combo ?? 0;
  if (combo < 2) return;
  const { width } = view;
  const pulse = 1 + Math.sin(view.time * 6) * 0.04;
  const text = `✦ LANTERN CHAIN ×${combo}`;
  ctx.save();
  ctx.translate(width / 2, 168);
  ctx.scale(pulse, pulse);
  ctx.font = '800 22px "Avenir Next", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 52;
  panel(ctx, -w / 2, -24, w, 44, 0.78);
  ctx.strokeStyle = 'rgba(255,196,86,0.9)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2, -24, w, 44);
  label(ctx, text, 0, 8, 22, '#ffc456', 'center');
  ctx.restore();
}

function drawApproachAdvice(ctx, view) {
  if (!view.approach) return;
  const { width, approach } = view;
  ctx.font = '600 15px "Avenir Next", system-ui, sans-serif';
  const w = ctx.measureText(approach.text).width + 76;
  const x = width / 2 - w / 2;
  const y = 128;
  panel(ctx, x, y, w, 34, 0.7);
  const colour = approach.tone === 'good' ? '#7ee0a0'
    : approach.tone === 'danger' ? '#ff8a7a'
      : approach.tone === 'warn' ? AMBER : TEAL;
  label(ctx, `🛬 ${approach.text}`, width / 2, y + 22, 15, colour, 'center');
}

// Vertical speed readout tucked under the altitude tape.
function drawVerticalSpeed(ctx, view) {
  const { width, plane } = view;
  const x = width - 118;
  const y = 558;
  panel(ctx, x, y, 102, 44, 0.55);
  const fpm = Math.round(plane.vy * 196.85);
  label(ctx, 'V/S', x + 12, y + 19, 10, 'rgba(243,233,210,0.65)');
  label(ctx, `${fpm > 0 ? '+' : ''}${fpm}`, x + 90, y + 20, 14, fpm < -700 ? ROSE : INK, 'right');
  label(ctx, 'ft/min', x + 90, y + 36, 9, 'rgba(243,233,210,0.55)', 'right');
}

export function drawHud(ctx, view) {
  const { width, height, plane, stats } = view;
  const speedKt = plane.speed * 1.944;
  const altFt = plane.y * 3.281;
  drawTape(ctx, 16, 118, 92, 268, speedKt, 10, 'AIRSPEED', 'knots', (stats.stallSpeed + 2) * 1.944);
  drawTape(ctx, width - 108, 282, 92, 268, altFt, 100, 'ALTITUDE', 'feet');
  void height;
  drawCompass(ctx, view);
  drawWindIndicator(ctx, view);
  drawObjectiveBanner(ctx, view);
  drawMinimap(ctx, view);
  drawFuelAndThrottle(ctx, view);
  drawHullAndSystems(ctx, view);
  drawVerticalSpeed(ctx, view);
  drawObjectiveArrow(ctx, view);
  drawApproachAdvice(ctx, view);
  drawWarnings(ctx, view);
  drawComboBadge(ctx, view);
  drawToasts(ctx, view);
}
