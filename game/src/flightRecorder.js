// flightRecorder.js — the brass flight recorder bolted behind the seat.
// It samples altitude, speed, bank and hull four times a second for the
// whole sortie; the debrief draws those traces as a chart and mines them
// for feats (closest storm pass, longest glide, smoothest final minute).
// Sampling is capped so a long sortie can never grow without bound.

import { clamp } from './rng.js';

const SAMPLE_INTERVAL = 0.25; // seconds
const MAX_SAMPLES = 2400; // ten minutes of trace

export function createRecorder() {
  return {
    samples: [],
    events: [],
    sinceSample: 0,
    startedAt: 0,
  };
}

export function recorderStart(recorder, timeSeconds) {
  recorder.samples.length = 0;
  recorder.events.length = 0;
  recorder.sinceSample = 0;
  recorder.startedAt = timeSeconds;
}

export function recorderSample(recorder, dt, plane, hullPercent, stormInfluence) {
  recorder.sinceSample += dt;
  if (recorder.sinceSample < SAMPLE_INTERVAL) return;
  recorder.sinceSample = 0;
  if (recorder.samples.length >= MAX_SAMPLES) recorder.samples.shift();
  recorder.samples.push({
    t: plane.flightTime,
    alt: plane.y,
    speed: plane.speed,
    bank: plane.bank,
    hull: hullPercent,
    storm: stormInfluence,
    fuel: plane.fuel,
  });
}

export function recorderEvent(recorder, plane, kind, label) {
  recorder.events.push({ t: plane.flightTime, kind, label, z: plane.z });
}

// Summary statistics the debrief prints beside the chart.
export function recorderStats(recorder) {
  const s = recorder.samples;
  if (!s.length) {
    return { duration: 0, maxAlt: 0, topSpeed: 0, maxBank: 0, stormSeconds: 0, minFuel: 0 };
  }
  let maxAlt = 0;
  let topSpeed = 0;
  let maxBank = 0;
  let stormSeconds = 0;
  let minFuel = Infinity;
  for (const sample of s) {
    maxAlt = Math.max(maxAlt, sample.alt);
    topSpeed = Math.max(topSpeed, sample.speed);
    maxBank = Math.max(maxBank, Math.abs(sample.bank));
    if (sample.storm > 0.35) stormSeconds += SAMPLE_INTERVAL;
    minFuel = Math.min(minFuel, sample.fuel);
  }
  return {
    duration: s[s.length - 1].t,
    maxAlt: Math.round(maxAlt),
    topSpeed: Math.round(topSpeed * 1.944), // knots, for the report
    maxBank: Math.round(maxBank),
    stormSeconds: Math.round(stormSeconds),
    minFuel: Math.max(0, Math.round(minFuel)),
  };
}

// Draw the trace chart into a rect: altitude area, speed line, hull line,
// storm shading, and event ticks along the bottom.
export function drawRecorderChart(ctx, recorder, x, y, w, h) {
  const s = recorder.samples;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 16, 28, 0.72)';
  ctx.strokeStyle = 'rgba(243, 233, 210, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f3e9d2';
  ctx.font = '600 12px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('FLIGHT RECORDER', x + 12, y + 18);
  ctx.fillStyle = 'rgba(243,233,210,0.55)';
  ctx.font = '11px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('altitude · speed · hull', x + 128, y + 18);

  if (s.length < 2) {
    ctx.fillStyle = 'rgba(243,233,210,0.6)';
    ctx.fillText('No trace recorded.', x + 12, y + 44);
    ctx.restore();
    return;
  }

  const plotX = x + 12;
  const plotY = y + 28;
  const plotW = w - 24;
  const plotH = h - 52;
  const tMax = Math.max(1, s[s.length - 1].t);
  const altMax = Math.max(60, ...s.map((p) => p.alt)) * 1.12;
  const speedMax = Math.max(50, ...s.map((p) => p.speed)) * 1.12;
  const px = (t) => plotX + (t / tMax) * plotW;
  const pyAlt = (alt) => plotY + plotH - (alt / altMax) * plotH;

  // Grid lines.
  ctx.strokeStyle = 'rgba(243,233,210,0.12)';
  for (let i = 1; i < 4; i += 1) {
    const gy = plotY + (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
  }

  // Storm shading behind everything.
  ctx.fillStyle = 'rgba(96, 120, 190, 0.34)';
  for (let i = 0; i < s.length; i += 1) {
    if (s[i].storm > 0.3) {
      const sx = px(s[i].t);
      ctx.fillRect(sx, plotY, Math.max(2, plotW / s.length), plotH);
    }
  }

  // Altitude area.
  ctx.beginPath();
  ctx.moveTo(px(s[0].t), pyAlt(s[0].alt));
  for (const p of s) ctx.lineTo(px(p.t), pyAlt(p.alt));
  ctx.lineTo(px(s[s.length - 1].t), plotY + plotH);
  ctx.lineTo(px(s[0].t), plotY + plotH);
  ctx.closePath();
  ctx.fillStyle = 'rgba(247, 200, 115, 0.30)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(px(s[0].t), pyAlt(s[0].alt));
  for (const p of s) ctx.lineTo(px(p.t), pyAlt(p.alt));
  ctx.strokeStyle = '#f7c873';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Speed line (teal) and hull line (rose), each on its own scale.
  const traceLine = (pick, max, colour) => {
    ctx.beginPath();
    s.forEach((p, i) => {
      const lx = px(p.t);
      const ly = plotY + plotH - clamp(pick(p) / max, 0, 1) * plotH;
      if (i === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly);
    });
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  };
  traceLine((p) => p.speed, speedMax, '#6fd3c9');
  traceLine((p) => p.hull, 100, '#e88ca0');

  // Event ticks.
  ctx.fillStyle = '#ffd9a0';
  for (const ev of recorder.events) {
    const ex = px(clamp(ev.t, 0, tMax));
    ctx.beginPath();
    ctx.moveTo(ex, plotY + plotH);
    ctx.lineTo(ex - 3, plotY + plotH + 7);
    ctx.lineTo(ex + 3, plotY + plotH + 7);
    ctx.closePath();
    ctx.fill();
  }

  // Legend.
  ctx.font = '11px "Avenir Next", system-ui, sans-serif';
  const legend = [['#f7c873', 'alt'], ['#6fd3c9', 'speed'], ['#e88ca0', 'hull'], ['rgba(120,145,220,0.9)', 'storm']];
  let lx = plotX;
  for (const [colour, label] of legend) {
    ctx.fillStyle = colour;
    ctx.fillRect(lx, y + h - 16, 14, 3);
    ctx.fillStyle = 'rgba(243,233,210,0.75)';
    ctx.fillText(label, lx + 18, y + h - 12);
    lx += 18 + ctx.measureText(label).width + 16;
  }
  ctx.restore();
}
