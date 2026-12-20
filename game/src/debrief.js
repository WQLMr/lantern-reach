// debrief.js — settling a sortie. computeResult() turns objectives,
// landing grade, storm time and damage into an itemised pay slip;
// drawDebrief() presents it beside the flight-recorder chart with the
// grade stamped large, the damage report, and any feats just earned.
// The crash variant uses the same slip — the river still sends a bill.

import { clamp, formatMoney, formatClock } from './rng.js';
import { GRADE_WORDS } from './landingGrader.js';
import { repairBill, damageSummaryWord, overallHull } from './damageModel.js';
import { drawRecorderChart, recorderStats } from './flightRecorder.js';
import { objectiveProgress } from './missions.js';

export function computeResult({ sortie, route, gradeResult, damage, recorder, plane, comboBonus = 0, bestCombo = 0 }) {
  const progress = objectiveProgress(route.objectives);
  const rings = route.objectives.filter((o) => o.kind === 'ring');
  const ringsHit = rings.filter((o) => o.done).length;
  const centreRings = rings.filter((o) => o.done && o.quality === 'centre').length;
  const drops = route.objectives.filter((o) => o.kind === 'drop');
  const dropScores = drops.map((o) => o.score ?? 0);
  const bestDropScore = dropScores.length ? Math.max(...dropScores) : 0;
  const rescueDone = route.objectives.some((o) => o.kind === 'rescue' && o.done);
  const escapes = route.objectives.filter((o) => o.kind === 'escape' && o.done).length;
  const stats = recorderStats(recorder);
  const crashed = gradeResult.crashed;

  const lines = [];
  const completion = crashed ? progress.fraction * 0.4 : 0.35 + progress.fraction * 0.65;
  lines.push({ label: `Mail contract — ${sortie.name}`, amount: Math.round(sortie.pay * completion) });
  if (ringsHit) lines.push({ label: `Lantern rings ${ringsHit}/${rings.length}${centreRings ? ` (${centreRings} dead centre)` : ''}`, amount: ringsHit * 25 + centreRings * 15 });
  const dropPay = Math.round(dropScores.reduce((a, b) => a + b, 0) * 1.1);
  if (dropPay) lines.push({ label: `Cargo delivered (best ${bestDropScore}/100)`, amount: dropPay });
  if (rescueDone) lines.push({ label: 'Rescue pickup — keeper brought home', amount: 180 });
  if (escapes) lines.push({ label: `Storm cells punched through ×${escapes}`, amount: escapes * 90 });
  if (stats.stormSeconds >= 8) lines.push({ label: `Storm time ${stats.stormSeconds}s`, amount: Math.round(stats.stormSeconds * 2.2) });
  if (comboBonus) lines.push({ label: `Lantern chain combo (best ×${bestCombo})`, amount: comboBonus });
  if (!crashed && gradeResult.bonus) lines.push({ label: `Landing grade ${gradeResult.grade}`, amount: gradeResult.bonus });

  const gross = lines.reduce((sum, l) => sum + l.amount, 0);
  const repairs = repairBill(damage);
  const netPay = Math.max(crashed ? -Math.round(repairs.total * 0.6) : 0, gross - repairs.total);

  return {
    sortieNumber: sortie.number,
    sortieName: sortie.name,
    grade: gradeResult.grade,
    gradeScore: gradeResult.score,
    crashed,
    lines,
    gross,
    repairs,
    netPay,
    ringsHit,
    ringsTotal: rings.length,
    bestDropScore,
    rescueDone,
    stormSeconds: stats.stormSeconds,
    hullPercent: overallHull(damage),
    ranDry: plane.engineOut,
    duration: stats.duration,
    recorderStats: stats,
    progress,
    bestCombo,
    comboBonus,
  };
}

export function debriefButtons(width, height, result) {
  const y = height - 84;
  return [
    { id: 'hangar', label: '⚙  Hangar & refits', rect: { x: width * 0.4, y, w: 218, h: 52 } },
    {
      id: 'next',
      label: result.crashed ? '↻  Fly it again' : '✈  Next sortie',
      rect: { x: width * 0.4 + 234, y, w: 218, h: 52 },
    },
    { id: 'title', label: 'Title', rect: { x: width * 0.4 + 468, y, w: 128, h: 52 } },
  ];
}

function panel(ctx, x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(9, 15, 27, ${alpha})`;
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

// view: { width, height, result, gradeResult, recorder, damage, newFeats,
//         pointer } — the world backdrop is drawn by the caller so the
// landing lane stays visible beside the paperwork.
export function drawDebrief(ctx, view) {
  const { width, height, result, gradeResult, recorder, damage, newFeats, pointer } = view;
  const panelX = width * 0.375;
  const panelW = width - panelX - 28;
  panel(ctx, panelX, 26, panelW, height - 132, 0.84);

  const x = panelX + 30;
  let y = 74;
  ctx.fillStyle = 'rgba(243,233,210,0.65)';
  ctx.font = '600 13px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(`SORTIE ${result.sortieNumber} DEBRIEF · ${result.sortieName.toUpperCase()}`, x, y);

  // Grade stamp.
  const gradeColour = result.crashed ? '#ff8a7a'
    : result.grade === 'S' ? '#ffd166' : result.grade === 'A' ? '#7ee0a0' : '#f3e9d2';
  ctx.save();
  ctx.translate(panelX + panelW - 104, 116);
  ctx.rotate(-0.1);
  ctx.strokeStyle = gradeColour;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.roundRect(-52, -46, 104, 92, 12);
  ctx.stroke();
  ctx.fillStyle = gradeColour;
  ctx.font = '800 58px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(result.crashed ? '✕' : result.grade, 0, 14);
  ctx.font = '700 12px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(result.crashed ? 'CRASHED' : `LANDING ${result.gradeScore}/100`, 0, 36);
  ctx.restore();
  ctx.textAlign = 'left';

  y += 42;
  ctx.fillStyle = '#fff6dd';
  ctx.font = '700 27px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(result.crashed ? 'The river collects its toll' : 'Mail delivered. Lanterns lit.', x, y);
  y += 28;
  ctx.fillStyle = 'rgba(243,233,210,0.8)';
  ctx.font = '15px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(GRADE_WORDS[result.grade] ?? '', x, y);
  y += 24;
  ctx.fillStyle = 'rgba(243,233,210,0.62)';
  ctx.font = '13.5px "Avenir Next", system-ui, sans-serif';
  for (const reason of (gradeResult.reasons ?? []).slice(0, 2)) {
    ctx.fillText(reason, x, y);
    y += 20;
  }

  // Pay slip.
  y += 8;
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(panelX + panelW - 30, y);
  ctx.stroke();
  y += 28;
  ctx.font = '15px "Avenir Next", system-ui, sans-serif';
  for (const line of result.lines) {
    ctx.fillStyle = 'rgba(243,233,210,0.88)';
    ctx.fillText(line.label, x, y);
    ctx.fillStyle = '#7ee0a0';
    ctx.textAlign = 'right';
    ctx.fillText(`+${formatMoney(line.amount)}`, panelX + panelW - 30, y);
    ctx.textAlign = 'left';
    y += 24;
  }
  for (const repair of result.repairs.lines) {
    ctx.fillStyle = 'rgba(243,233,210,0.72)';
    ctx.fillText(`Repair ${repair.name.toLowerCase()} (−${repair.missing} pts)`, x, y);
    ctx.fillStyle = '#e88ca0';
    ctx.textAlign = 'right';
    ctx.fillText(`−${formatMoney(repair.cost)}`, panelX + panelW - 30, y);
    ctx.textAlign = 'left';
    y += 24;
  }
  y += 4;
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(panelX + panelW - 30, y);
  ctx.stroke();
  y += 32;
  ctx.fillStyle = '#fff6dd';
  ctx.font = '700 20px "Avenir Next", system-ui, sans-serif';
  ctx.fillText('Net pay', x, y);
  ctx.fillStyle = result.netPay >= 0 ? '#ffd166' : '#ff8a7a';
  ctx.textAlign = 'right';
  ctx.fillText(`${result.netPay >= 0 ? '+' : '−'}${formatMoney(Math.abs(result.netPay))}`, panelX + panelW - 30, y);
  ctx.textAlign = 'left';
  y += 30;
  ctx.fillStyle = 'rgba(243,233,210,0.66)';
  ctx.font = '13.5px "Avenir Next", system-ui, sans-serif';
  const rs = result.recorderStats;
  ctx.fillText(
    `Flight ${formatClock(rs.duration)} · top ${rs.topSpeed} kt · max bank ${rs.maxBank}° · hull ${damageSummaryWord(damage).toLowerCase()} (${result.hullPercent}%)`,
    x, y,
  );

  // New feats banner sits between the pay slip and the chart.
  if (newFeats?.length) {
    const featText = newFeats.map((f) => `★ ${f.name} +${formatMoney(f.bonus)}`).join('   ');
    ctx.fillStyle = '#ffd166';
    ctx.font = '700 15px "Avenir Next", system-ui, sans-serif';
    ctx.fillText(`Feat unlocked: ${featText}`, x, y + 26);
    y += 30;
  }

  // Recorder chart along the bottom of the panel.
  const chartH = 142;
  const chartY = height - 132 - chartH - 16;
  drawRecorderChart(ctx, recorder, x, Math.max(y + 14, chartY), panelW - 60, chartH);

  // Buttons.
  for (const button of debriefButtons(width, height, result)) {
    const hover = pointer && pointer.x >= button.rect.x && pointer.x <= button.rect.x + button.rect.w
      && pointer.y >= button.rect.y && pointer.y <= button.rect.y + button.rect.h;
    ctx.fillStyle = hover ? 'rgba(255,209,102,0.92)' : 'rgba(20, 34, 54, 0.9)';
    ctx.strokeStyle = 'rgba(255,209,102,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(button.rect.x, button.rect.y, button.rect.w, button.rect.h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hover ? '#1b2740' : '#fff6dd';
    ctx.font = '700 17px "Avenir Next", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(button.label, button.rect.x + button.rect.w / 2, button.rect.y + 33);
    ctx.textAlign = 'left';
  }
  void clamp;
}
