// renderPlane.js — the mail seaplane herself, drawn big in chase view:
// high wing, twin floats, lit cabin windows, a spinning prop disc, nav
// lights, exhaust, float spray and damage smoke. She banks and pitches
// with the flight model, so the cover frame reads as a plane being flown,
// not a sprite pasted over scenery.

import { clamp, deg2rad } from './rng.js';
import { damageEffects } from './damageModel.js';

const particles = [];

export function primePlaneParticles() {
  particles.length = 0;
  // Pre-age a trail of exhaust and spray so a still frame already shows
  // motion (used by the deterministic screenshot scenes).
  for (let i = 0; i < 34; i += 1) {
    particles.push({
      kind: i % 4 === 0 ? 'spray' : 'exhaust',
      x: 24 + (Math.random() - 0.5) * 90,
      y: 40 + i * 5.2,
      vx: (Math.random() - 0.5) * 20,
      vy: 66 + Math.random() * 40,
      age: i * 0.04,
      life: 1.5,
      size: 2.6 + Math.random() * 5,
    });
  }
}

function spawnParticles(plane, damage, dt) {
  const effects = damageEffects(damage);
  if (dt <= 0) return;
  const rate = plane.throttle * 46;
  if (Math.random() < rate * dt) {
    particles.push({
      kind: effects.engineSmoking ? 'smoke' : 'exhaust',
      x: 26 + (Math.random() - 0.5) * 14,
      y: -34,
      vx: 12 + Math.random() * 18,
      vy: 92 + Math.random() * 46,
      age: 0,
      life: effects.engineSmoking ? 2.2 : 1.25,
      size: effects.engineSmoking ? 9 : 5,
    });
  }
  if (plane.spray > 0.05) {
    for (const side of [-1, 1]) {
      if (Math.random() < plane.spray * 3.4) {
        particles.push({
          kind: 'spray',
          x: side * 74 + (Math.random() - 0.5) * 16,
          y: 96,
          vx: side * (30 + Math.random() * 60),
          vy: 60 + Math.random() * 90,
          age: 0,
          life: 0.85,
          size: 3 + Math.random() * 6,
        });
      }
    }
  }
  if (Math.abs(plane.bank) > 34 && plane.speed > 42 && Math.random() < dt * 30) {
    particles.push({
      kind: 'vortex',
      x: Math.sign(plane.bank) * -228,
      y: -16,
      vx: -Math.sign(plane.bank) * 8,
      vy: 130,
      age: 0,
      life: 0.9,
      size: 4,
    });
  }
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.age > p.life) particles.splice(i, 1);
  }
  if (particles.length > 320) particles.splice(0, particles.length - 320);
}

function drawParticles(ctx, time) {
  for (const p of particles) {
    const t = p.age / p.life;
    const alpha = (1 - t) * (p.kind === 'smoke' ? 0.42 : p.kind === 'spray' ? 0.7 : 0.16);
    const size = p.size * (1 + t * 2.1);
    ctx.fillStyle = p.kind === 'smoke'
      ? `rgba(38,36,44,${alpha})`
      : p.kind === 'spray'
        ? `rgba(235,248,250,${alpha})`
        : `rgba(226,232,238,${alpha})`;
    ctx.beginPath();
    ctx.arc(p.x + Math.sin(time * 3 + p.y * 0.05) * 3, p.y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

// view: { width, height, plane, damage, time, dt, scale? }
export function drawPlane(ctx, view) {
  const { width, height, plane, damage, time } = view;
  const effects = damageEffects(damage);
  spawnParticles(plane, damage, view.dt ?? 0);

  const scale = view.scale ?? 1;
  const cx = (view.centerX ?? width / 2) + clamp(plane.vx * -1.1, -46, 46);
  const cy = height * 0.655 - plane.pitch * 1.15 + Math.sin(time * 2.1) * 2.2;
  const buffetX = plane.buffet > 0 ? (Math.random() - 0.5) * plane.buffet * 9 : 0;
  const buffetY = plane.buffet > 0 ? (Math.random() - 0.5) * plane.buffet * 7 : 0;

  ctx.save();
  ctx.translate(cx + buffetX, cy + buffetY);
  ctx.rotate(deg2rad(plane.bank * 0.82));
  ctx.scale(scale, scale * (1 - Math.abs(plane.pitch) * 0.0016));

  drawParticles(ctx, time);

  const cream = '#f2e3c2';
  const creamShade = '#d9bd8f';
  const teal = '#1d6a72';
  const tealDark = '#144e57';
  const orange = '#e07b39';
  const rim = 'rgba(255, 226, 170, 0.9)';

  // --- Floats (drawn first, they hang lowest) with struts.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#4a3a2a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 30, 34);
    ctx.lineTo(side * 76, 88);
    ctx.moveTo(side * 44, 18);
    ctx.lineTo(side * 82, 86);
    ctx.stroke();
    const floatGrad = ctx.createLinearGradient(0, 78, 0, 112);
    floatGrad.addColorStop(0, cream);
    floatGrad.addColorStop(0.55, creamShade);
    floatGrad.addColorStop(1, tealDark);
    ctx.fillStyle = floatGrad;
    ctx.beginPath();
    ctx.moveTo(side * 58, 104);
    ctx.quadraticCurveTo(side * 62, 82, side * 78, 76);
    ctx.lineTo(side * 92, 78);
    ctx.quadraticCurveTo(side * 100, 92, side * 94, 106);
    ctx.quadraticCurveTo(side * 76, 114, side * 58, 104);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = orange;
    ctx.fillRect(side > 0 ? 66 : -94, 90, 28, 5);
  }

  // --- High wing: long tapered span with dihedral and lantern roundels.
  const wingGrad = ctx.createLinearGradient(-238, 0, 238, 0);
  wingGrad.addColorStop(0, tealDark);
  wingGrad.addColorStop(0.32, teal);
  wingGrad.addColorStop(0.52, '#2a828c');
  wingGrad.addColorStop(0.78, teal);
  wingGrad.addColorStop(1, '#2f8b94');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-238, -30);
  ctx.quadraticCurveTo(-120, -46, 0, -44);
  ctx.quadraticCurveTo(120, -46, 238, -30);
  ctx.lineTo(232, -6);
  ctx.quadraticCurveTo(110, -16, 0, -15);
  ctx.quadraticCurveTo(-110, -16, -232, -6);
  ctx.closePath();
  ctx.fill();
  // Sun rim along the leading edge.
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-238, -30);
  ctx.quadraticCurveTo(-120, -46, 0, -44);
  ctx.quadraticCurveTo(120, -46, 238, -30);
  ctx.stroke();
  // Aileron hinge lines + torn fabric when the wing is hurt.
  ctx.strokeStyle = 'rgba(10, 40, 46, 0.55)';
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 118, -34);
    ctx.lineTo(side * 226, -20);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 150, -36);
    ctx.lineTo(side * 150, -14);
    ctx.stroke();
  }
  if (effects.wingTorn) {
    ctx.fillStyle = 'rgba(30, 26, 30, 0.85)';
    ctx.beginPath();
    ctx.moveTo(150, -38);
    ctx.lineTo(196, -30);
    ctx.lineTo(178, -14);
    ctx.lineTo(142, -18);
    ctx.closePath();
    ctx.fill();
  }
  // Lantern roundels on each wing.
  for (const side of [-1, 1]) {
    const rx = side * 168;
    ctx.fillStyle = orange;
    ctx.beginPath();
    ctx.arc(rx, -27, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(rx, -27, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(rx, -27, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nav lights: red port, green starboard, blinking.
  const blink = Math.sin(time * 4.4) > 0.25 ? 1 : 0.25;
  for (const [side, colour] of [[-1, `rgba(255,84,84,${blink})`], [1, `rgba(92,255,160,${blink})`]]) {
    const glow = ctx.createRadialGradient(side * 236, -18, 0, side * 236, -18, 20);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(side * 236, -18, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Fuselage: tapered body running away from the camera to the nose.
  const bodyGrad = ctx.createLinearGradient(-52, 0, 52, 0);
  bodyGrad.addColorStop(0, creamShade);
  bodyGrad.addColorStop(0.42, cream);
  bodyGrad.addColorStop(0.72, '#f8ecd0');
  bodyGrad.addColorStop(1, '#e8cf9f');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-30, 78);
  ctx.quadraticCurveTo(-50, 30, -46, -18);
  ctx.quadraticCurveTo(-42, -58, -24, -78);
  ctx.quadraticCurveTo(0, -90, 24, -78);
  ctx.quadraticCurveTo(42, -58, 46, -18);
  ctx.quadraticCurveTo(50, 30, 30, 78);
  ctx.quadraticCurveTo(0, 92, -30, 78);
  ctx.closePath();
  ctx.fill();
  // Cheatline stripe.
  ctx.fillStyle = orange;
  ctx.beginPath();
  ctx.moveTo(-47, 6);
  ctx.quadraticCurveTo(0, -4, 47, 6);
  ctx.lineTo(48, 20);
  ctx.quadraticCurveTo(0, 10, -48, 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = teal;
  ctx.fillRect(-48, 20, 96, 5);

  // Cabin windows, lit amber from inside.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const wx = side * (30 - i * 3);
      const wy = -34 + i * 17;
      ctx.fillStyle = '#3a2c1c';
      ctx.beginPath();
      ctx.roundRect(wx - 8, wy - 7, 16, 14, 5);
      ctx.fill();
      ctx.fillStyle = '#ffca7a';
      ctx.beginPath();
      ctx.roundRect(wx - 6, wy - 5, 12, 10, 4);
      ctx.fill();
    }
  }
  // Windshield.
  ctx.fillStyle = '#2c3e50';
  ctx.beginPath();
  ctx.moveTo(-26, -62);
  ctx.quadraticCurveTo(0, -76, 26, -62);
  ctx.lineTo(22, -44);
  ctx.quadraticCurveTo(0, -52, -22, -44);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 160, 0.5)';
  ctx.beginPath();
  ctx.moveTo(4, -70);
  ctx.lineTo(24, -62);
  ctx.lineTo(21, -46);
  ctx.lineTo(6, -50);
  ctx.closePath();
  ctx.fill();

  // Engine cowling + spinning prop disc at the nose.
  ctx.fillStyle = tealDark;
  ctx.beginPath();
  ctx.ellipse(0, -82, 27, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = orange;
  ctx.beginPath();
  ctx.ellipse(0, -86, 19, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  const propSpin = plane.engineOut ? 0.12 : 0.55 + plane.throttle * 0.45;
  ctx.fillStyle = `rgba(240, 240, 235, ${0.10 + propSpin * 0.13})`;
  ctx.beginPath();
  ctx.ellipse(0, -92, 66, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(250, 248, 240, ${0.25 + propSpin * 0.4})`;
  ctx.lineWidth = 3;
  const bladeAngle = time * (plane.engineOut ? 2.2 : 46);
  for (let b = 0; b < 2; b += 1) {
    const a = bladeAngle + b * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -58, -92 + Math.sin(a) * 9);
    ctx.lineTo(Math.cos(a) * 58, -92 + Math.sin(a) * -9);
    ctx.stroke();
  }
  ctx.fillStyle = '#f2e3c2';
  ctx.beginPath();
  ctx.arc(0, -92, 6, 0, Math.PI * 2);
  ctx.fill();

  // Cargo pod under the belly + mail sacks.
  ctx.fillStyle = '#8a6238';
  ctx.beginPath();
  ctx.roundRect(-24, 40, 48, 26, 8);
  ctx.fill();
  ctx.fillStyle = '#a8763e';
  ctx.beginPath();
  ctx.roundRect(-24, 40, 48, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 11px "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MAIL', 0, 60);

  // --- Tail: horizontal stabiliser and tall fin toward the camera.
  ctx.fillStyle = teal;
  ctx.beginPath();
  ctx.moveTo(-96, 74);
  ctx.quadraticCurveTo(0, 60, 96, 74);
  ctx.lineTo(90, 92);
  ctx.quadraticCurveTo(0, 80, -90, 92);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-96, 74);
  ctx.quadraticCurveTo(0, 60, 96, 74);
  ctx.stroke();

  const finGrad = ctx.createLinearGradient(-16, 0, 16, 0);
  finGrad.addColorStop(0, orange);
  finGrad.addColorStop(0.6, '#eda15c');
  finGrad.addColorStop(1, '#c95f26');
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(-7, 88);
  ctx.quadraticCurveTo(-13, 30, -6, -2);
  ctx.quadraticCurveTo(0, -12, 7, -2);
  ctx.quadraticCurveTo(13, 34, 8, 88);
  ctx.closePath();
  ctx.fill();
  // Tail lantern emblem.
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(0, 34, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = orange;
  ctx.beginPath();
  ctx.arc(0, 34, 4.4, 0, Math.PI * 2);
  ctx.fill();
  const tailGlow = ctx.createRadialGradient(0, 34, 0, 0, 34, 30);
  tailGlow.addColorStop(0, 'rgba(255,220,150,0.5)');
  tailGlow.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = tailGlow;
  ctx.beginPath();
  ctx.arc(0, 34, 30, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
