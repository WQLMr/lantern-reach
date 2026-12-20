// renderWorld.js — the Shattered Coast in pseudo-3D. A chase camera sits
// behind and above the seaplane; the river, canyon walls, lantern buoys,
// ring gates, barges, storm cells and the landing lane are all projected
// from the same world coordinates the flight model uses, painted far to
// near with distance fog. No images: every mesa, cloud and glint of sun
// on water is drawn from the front's palette.

import { clamp, hash01, deg2rad } from './rng.js';
import { riverCenterX, riverHalfWidth } from './missions.js';
import { birdPosition } from './flightModel.js';

const colourCache = new Map();
function rgb(hex) {
  if (!colourCache.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    colourCache.set(hex, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }
  return colourCache.get(hex);
}

// Mix a colour toward the horizon haze by distance — the fog that sells
// depth more than any geometry does.
export function fogged(hex, hazeHex, dz, alpha = 1) {
  const t = clamp(dz / 2600, 0, 0.82);
  const a = rgb(hex);
  const b = rgb(hazeHex);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgba(${r},${g},${bl},${alpha})`;
}

// Chase camera: behind the plane, slightly above, rolled a little against
// the bank so a turn leans the whole world.
export function createCamera(plane, width, height) {
  const camX = plane.x * 0.64 + riverCenterX(plane.z) * 0.2;
  const camY = plane.y + 8;
  const camZ = plane.z - 48;
  const focal = height * 1.08;
  const roll = deg2rad(-plane.bank * 0.34);
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const cx = width / 2;
  const cy = height * 0.52;
  return {
    camX, camY, camZ, focal, width, height,
    project(x, y, z) {
      const dz = Math.max(4, z - camZ);
      const scale = focal / dz;
      const sx = cx + (x - camX) * scale;
      const sy = height * 0.5 - (y - camY) * scale;
      const dx = sx - cx;
      const dy = sy - cy;
      return {
        x: cx + dx * cosR - dy * sinR,
        y: cy + dx * sinR + dy * cosR,
        scale,
        dz,
      };
    },
  };
}

function quad(ctx, p1, p2, p3, p4, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.lineTo(p4.x, p4.y);
  ctx.closePath();
  ctx.fill();
}

export function wallHeightAt(z) {
  return 95 + Math.sin(z * 0.0009) * 30;
}

function drawSky(ctx, view) {
  const { width, height, palette, plane, time } = view;
  const grad = ctx.createLinearGradient(0, 0, 0, height * 0.62);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.45, palette.skyMid);
  grad.addColorStop(0.78, palette.skyLow);
  grad.addColorStop(1, palette.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Low sun, drifting against the bank so turns feel physical.
  const sunX = width * 0.71 - plane.bank * 2.4 - (plane.x - riverCenterX(plane.z)) * 0.22;
  const sunY = height * 0.335 - (plane.y - 68) * 0.35;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 340);
  glow.addColorStop(0, 'rgba(255,243,196,0.95)');
  glow.addColorStop(0.12, 'rgba(255,217,160,0.55)');
  glow.addColorStop(1, 'rgba(255,217,160,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 340, sunY - 340, 680, 680);
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 27, 0, Math.PI * 2);
  ctx.fill();
  view.sunX = sunX;
  void time;
}

// Two silhouette mesa ridges on the horizon, parallaxed by travel.
function drawMesaRidges(ctx, view) {
  const { width, height, palette, plane } = view;
  const layers = [
    { base: height * 0.525, amp: 74, colour: palette.mesaFar, shift: plane.z * 0.006 + plane.x * 0.05, seed: 41 },
    { base: height * 0.555, amp: 52, colour: palette.mesaNear, shift: plane.z * 0.014 + plane.x * 0.11, seed: 97 },
  ];
  for (const layer of layers) {
    ctx.fillStyle = layer.colour;
    ctx.beginPath();
    ctx.moveTo(-40, height * 0.62);
    const step = 86;
    for (let sx = -40; sx <= width + step; sx += step) {
      const idx = Math.floor((sx + layer.shift) / step);
      const peak = hash01(idx * 3 + layer.seed);
      const flatTop = peak > 0.45 ? layer.amp * (0.55 + peak * 0.6) : layer.amp * peak * 0.5;
      ctx.lineTo(sx, layer.base - flatTop);
      ctx.lineTo(sx + step * 0.55, layer.base - flatTop);
    }
    ctx.lineTo(width + 40, height * 0.62);
    ctx.closePath();
    ctx.fill();
  }
}

function drawClouds(ctx, view, camera) {
  const { palette, plane, time } = view;
  const baseIndex = Math.floor(plane.z / 430) - 1;
  for (let i = baseIndex; i < baseIndex + 9; i += 1) {
    const z = i * 430 + hash01(i * 13) * 220;
    if (z < plane.z + 120) continue;
    const x = riverCenterX(z) + (hash01(i * 29) - 0.5) * 980;
    const y = 148 + hash01(i * 7) * 86;
    const p = camera.project(x, y, z);
    const w = clamp(190 * p.scale, 30, 420);
    const h = w * 0.26;
    const alpha = clamp(1.15 - p.dz / 2600, 0.25, 0.92);
    for (let puff = 0; puff < 5; puff += 1) {
      const px = p.x + (puff - 2) * w * 0.24;
      const py = p.y + Math.sin(puff * 1.8 + i) * h * 0.22 - (puff === 2 ? h * 0.3 : 0);
      const pr = w * (0.2 + hash01(i * 31 + puff) * 0.13);
      const grad = ctx.createRadialGradient(px, py - pr * 0.3, pr * 0.15, px, py, pr);
      grad.addColorStop(0, fogged(palette.cloud, palette.horizon, p.dz, alpha));
      grad.addColorStop(1, fogged(palette.cloudShade, palette.horizon, p.dz, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    void time;
  }
}

// River, banks and canyon walls as painted segments, far to near.
function drawRiverSegments(ctx, view, camera) {
  const { palette, plane, time } = view;
  const boundaries = [];
  let z = plane.z - 70;
  while (z < plane.z + 2850) {
    boundaries.push(z);
    const ahead = z - plane.z;
    z += ahead < 500 ? 42 : ahead < 1300 ? 84 : 170;
  }
  boundaries.push(z);

  for (let i = boundaries.length - 2; i >= 0; i -= 1) {
    const z0 = boundaries[i];
    const z1 = boundaries[i + 1];
    const dz = Math.max(0, z0 - plane.z);
    const c0 = riverCenterX(z0);
    const c1 = riverCenterX(z1);
    const w0 = riverHalfWidth(z0);
    const w1 = riverHalfWidth(z1);
    const seg = Math.floor(z0 / 84);

    // Canyon walls (both sides), three strata bands each.
    for (const side of [-1, 1]) {
      const h0 = wallHeightAt(z0) * (0.9 + hash01(seg * 5 + (side > 0 ? 1 : 2)) * 0.35);
      const h1 = wallHeightAt(z1) * (0.9 + hash01((seg + 1) * 5 + (side > 0 ? 1 : 2)) * 0.35);
      const lit = side < 0; // sun side
      // Strata shade by height band (dark base, lit rim), with only a
      // whisper of per-segment variation so walls read as rock, not tiles.
      const bandColours = lit
        ? [palette.cliffShade, palette.cliffLit, palette.sand]
        : [palette.mesaNear, palette.cliffShade, palette.cliffLit];
      for (let band = 0; band < 3; band += 1) {
        const t0 = band / 3;
        const t1 = (band + 1) / 3;
        const colour = bandColours[band];
        quad(ctx,
          camera.project(c0 + side * (w0 + 44 + t0 * 190), 3 + h0 * t0, z0),
          camera.project(c1 + side * (w1 + 44 + t0 * 190), 3 + h1 * t0, z1),
          camera.project(c1 + side * (w1 + 44 + t1 * 190), 3 + h1 * t1, z1),
          camera.project(c0 + side * (w0 + 44 + t1 * 190), 3 + h0 * t1, z0),
          fogged(colour, palette.horizon, dz));
      }
      // Plateau lip running off to the horizon.
      quad(ctx,
        camera.project(c0 + side * (w0 + 234), 3 + h0, z0),
        camera.project(c1 + side * (w1 + 234), 3 + h1, z1),
        camera.project(c1 + side * (w1 + 760), 3 + h1 + 26, z1),
        camera.project(c0 + side * (w0 + 760), 3 + h0 + 26, z0),
        fogged(palette.mesaNear, palette.horizon, dz));
      // Sandy bank between water and wall.
      quad(ctx,
        camera.project(c0 + side * w0, 0, z0),
        camera.project(c1 + side * w1, 0, z1),
        camera.project(c1 + side * (w1 + 44), 3, z1),
        camera.project(c0 + side * (w0 + 44), 3, z0),
        fogged(palette.sand, palette.horizon, dz));
    }

    // Water.
    quad(ctx,
      camera.project(c0 - w0, 0, z0),
      camera.project(c1 - w1, 0, z1),
      camera.project(c1 + w1, 0, z1),
      camera.project(c0 + w0, 0, z0),
      fogged(palette.waterDeep, palette.horizon, dz));

    // Sun glint path: a shimmering lane of light down the river.
    const shimmer = 0.16 + 0.13 * Math.sin(time * 2.2 + seg * 1.7);
    const glintHalf = w0 * 0.22;
    const glintOffset = w0 * 0.28;
    quad(ctx,
      camera.project(c0 + glintOffset - glintHalf, 0.15, z0),
      camera.project(c1 + glintOffset - glintHalf, 0.15, z1),
      camera.project(c1 + glintOffset + glintHalf, 0.15, z1),
      camera.project(c0 + glintOffset + glintHalf, 0.15, z0),
      fogged(palette.waterShine, palette.horizon, dz, clamp(shimmer, 0.04, 0.3)));
  }
}

// Lantern buoys marking the safe channel, bobbing on the swell.
function drawBuoys(ctx, view, camera) {
  const { plane, time } = view;
  const baseIndex = Math.floor(plane.z / 170) - 1;
  for (let i = baseIndex; i < baseIndex + 17; i += 1) {
    const z = i * 170;
    if (z < plane.z - 40) continue;
    const side = i % 2 === 0 ? -1 : 1;
    const bob = Math.sin(time * 1.6 + i * 2.1) * 0.7;
    const x = riverCenterX(z) + side * (riverHalfWidth(z) - 16);
    // Twin lantern lane: a mirrored buoy on the far bank, so the safe
    // channel reads as a glowing corridor all the way to the horizon.
    const mx = riverCenterX(z) - side * (riverHalfWidth(z) - 16);
    const mp = camera.project(mx, 1.6 - bob, z);
    const msize = clamp(3.4 * mp.scale, 1.5, 15);
    const mglow = ctx.createRadialGradient(mp.x, mp.y - msize * 0.9, 0, mp.x, mp.y - msize * 0.9, msize * 3.1);
    mglow.addColorStop(0, 'rgba(255, 214, 140, 0.9)');
    mglow.addColorStop(0.4, 'rgba(255, 176, 92, 0.4)');
    mglow.addColorStop(1, 'rgba(255, 176, 92, 0)');
    ctx.fillStyle = mglow;
    ctx.beginPath();
    ctx.arc(mp.x, mp.y - msize * 0.9, msize * 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b8';
    ctx.beginPath();
    ctx.arc(mp.x, mp.y - msize * 0.9, Math.max(1.2, msize * 0.34), 0, Math.PI * 2);
    ctx.fill();
    const p = camera.project(x, 1.6 + bob, z);
    const size = clamp(3.4 * p.scale, 1.5, 15);
    // Reflection streak.
    ctx.fillStyle = 'rgba(255, 190, 105, 0.35)';
    ctx.fillRect(p.x - size * 0.22, p.y, size * 0.44, size * 2.6);
    // Hull and lantern glow.
    ctx.fillStyle = '#4a3226';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, size * 0.85, size * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    const glow = ctx.createRadialGradient(p.x, p.y - size * 0.9, 0, p.x, p.y - size * 0.9, size * 3.1);
    glow.addColorStop(0, 'rgba(255, 214, 140, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 176, 92, 0.45)');
    glow.addColorStop(1, 'rgba(255, 176, 92, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y - size * 0.9, size * 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b8';
    ctx.beginPath();
    ctx.arc(p.x, p.y - size * 0.9, Math.max(1.2, size * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRings(ctx, view, camera) {
  const { route, plane, time, nextObjective } = view;
  const rings = route.objectives
    .filter((o) => o.kind === 'ring' && o.z > plane.z - 70 && o.z < plane.z + 2400)
    .sort((a, b) => b.z - a.z);
  for (const ring of rings) {
    const p = camera.project(ring.x, ring.y, ring.z);
    const r = Math.max(3, ring.radius * p.scale);
    const isNext = nextObjective === ring;
    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    let colour = 'rgba(255, 217, 160, 0.75)';
    if (ring.done) colour = 'rgba(126, 224, 160, 0.65)';
    if (ring.missed) colour = 'rgba(232, 120, 110, 0.5)';
    if (isNext) colour = '#ffd166';

    if (isNext) {
      // Light beam so the target reads from a kilometre out.
      const beam = ctx.createLinearGradient(p.x, p.y - r * 2.6, p.x, p.y + r * 1.4);
      beam.addColorStop(0, 'rgba(255,209,102,0)');
      beam.addColorStop(0.55, 'rgba(255,209,102,0.20)');
      beam.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(p.x - r * 0.16, p.y - r * 2.6, r * 0.32, r * 4);
    }

    if (isNext) {
      const halo = ctx.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r * 1.7);
      halo.addColorStop(0, 'rgba(255,209,102,0.20)');
      halo.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp(r * (isNext ? 0.13 : 0.09), 1.6, 11);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * pulse, r * 0.94 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 246, 220, 0.55)';
    ctx.lineWidth = clamp(r * 0.03, 0.8, 3);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.9 * pulse, r * 0.85 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Lanterns studded around the hoop.
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + time * 0.25;
      const lx = p.x + Math.cos(a) * r * pulse;
      const ly = p.y + Math.sin(a) * r * 0.94 * pulse;
      ctx.fillStyle = isNext ? '#fff3c4' : 'rgba(255,233,184,0.8)';
      ctx.beginPath();
      ctx.arc(lx, ly, clamp(r * 0.055, 1, 5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBarge(ctx, view, camera, objective, isNext) {
  const { time } = view;
  const p = camera.project(objective.x, 0, objective.z);
  const s = p.scale;
  const w = clamp(30 * s, 6, 190);
  const h = w * 0.22;
  // Target rings painted on the water around the barge.
  for (const [frac, alpha] of [[1.5, 0.35], [1.05, 0.5], [0.62, 0.75]]) {
    ctx.strokeStyle = isNext ? `rgba(255,209,102,${alpha})` : `rgba(243,233,210,${alpha * 0.7})`;
    ctx.lineWidth = clamp(1.6 * s, 1, 5);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, objective.radius * s * frac, objective.radius * s * frac * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Hull, crates, mast and flag.
  ctx.fillStyle = '#5a3d2a';
  ctx.beginPath();
  ctx.moveTo(p.x - w / 2, p.y);
  ctx.lineTo(p.x + w / 2, p.y);
  ctx.lineTo(p.x + w * 0.38, p.y - h);
  ctx.lineTo(p.x - w * 0.38, p.y - h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(p.x - w * 0.3, p.y - h * 1.7, w * 0.24, h * 0.75);
  ctx.fillRect(p.x - w * 0.02, p.y - h * 1.55, w * 0.2, h * 0.6);
  ctx.fillStyle = '#c47b52';
  ctx.fillRect(p.x + w * 0.2, p.y - h * 1.45, w * 0.16, h * 0.5);
  ctx.strokeStyle = '#3a2a1e';
  ctx.lineWidth = clamp(1.4 * s, 1, 4);
  ctx.beginPath();
  ctx.moveTo(p.x + w * 0.34, p.y - h);
  ctx.lineTo(p.x + w * 0.34, p.y - h * 3.1);
  ctx.stroke();
  const wave = Math.sin(time * 5 + objective.z) * w * 0.03;
  ctx.fillStyle = isNext ? '#ffd166' : '#e88ca0';
  ctx.beginPath();
  ctx.moveTo(p.x + w * 0.34, p.y - h * 3.1);
  ctx.lineTo(p.x + w * 0.62, p.y - h * 2.85 + wave);
  ctx.lineTo(p.x + w * 0.34, p.y - h * 2.55);
  ctx.closePath();
  ctx.fill();
}

function drawRescueRaft(ctx, view, camera, objective, isNext) {
  const { time } = view;
  const p = camera.project(objective.x, 0, objective.z);
  const s = p.scale;
  const w = clamp(20 * s, 5, 130);
  ctx.fillStyle = '#6e4a2f';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w / 2, w * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Keeper figure with a raised flare.
  ctx.strokeStyle = '#2c2118';
  ctx.lineWidth = clamp(2 * s, 1, 5);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - w * 0.08);
  ctx.lineTo(p.x, p.y - w * 0.42);
  ctx.moveTo(p.x, p.y - w * 0.36);
  ctx.lineTo(p.x + w * 0.2, p.y - w * 0.62);
  ctx.stroke();
  const flarePulse = 0.75 + Math.sin(time * 6) * 0.25;
  const glow = ctx.createRadialGradient(p.x + w * 0.2, p.y - w * 0.66, 0, p.x + w * 0.2, p.y - w * 0.66, w * 0.85);
  glow.addColorStop(0, `rgba(255,120,90,${0.9 * flarePulse})`);
  glow.addColorStop(1, 'rgba(255,120,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x + w * 0.2, p.y - w * 0.66, w * 0.85, 0, Math.PI * 2);
  ctx.fill();
  if (isNext) {
    ctx.strokeStyle = 'rgba(255,150,110,0.8)';
    ctx.lineWidth = clamp(1.6 * s, 1, 4);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, objective.radius * s, objective.radius * s * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawStormCells(ctx, view, camera) {
  const { route, plane, time, palette } = view;
  const cells = [...route.cells].sort((a, b) => b.z - a.z);
  for (const cell of cells) {
    if (cell.z < plane.z - cell.radius || cell.z > plane.z + 3200) continue;
    const cx = riverCenterX(cell.z) + cell.xOffset;
    const base = camera.project(cx, 0, cell.z);
    const top = camera.project(cx, 205, cell.z);
    const widthPx = clamp(cell.radius * 1.5 * base.scale, 40, 900);

    // Rain shaft under the cell.
    const shaft = ctx.createLinearGradient(0, top.y, 0, base.y);
    shaft.addColorStop(0, 'rgba(70, 90, 130, 0.34)');
    shaft.addColorStop(1, 'rgba(70, 90, 130, 0.10)');
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(base.x - widthPx * 0.42, base.y);
    ctx.lineTo(top.x - widthPx * 0.3, top.y + widthPx * 0.1);
    ctx.lineTo(top.x + widthPx * 0.3, top.y + widthPx * 0.1);
    ctx.lineTo(base.x + widthPx * 0.42, base.y);
    ctx.closePath();
    ctx.fill();
    // Rain streaks inside the shaft.
    ctx.strokeStyle = 'rgba(190, 210, 240, 0.30)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 26; i += 1) {
      const rx = base.x + (hash01(cell.id * 71 + i * 7) - 0.5) * widthPx * 0.78;
      const fall = ((time * 260 + i * 47) % Math.max(30, base.y - top.y));
      const ry = top.y + widthPx * 0.12 + fall;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 15);
    }
    ctx.stroke();

    // Towering dark cloud puffs.
    for (let puff = 0; puff < 13; puff += 1) {
      const t = puff / 12;
      const px = top.x + (hash01(cell.id * 37 + puff * 11) - 0.5) * widthPx * 0.66;
      const py = top.y + t * widthPx * 0.3 - widthPx * 0.05;
      const pr = widthPx * (0.13 + hash01(cell.id * 53 + puff) * 0.11);
      const grad = ctx.createRadialGradient(px, py - pr * 0.4, pr * 0.08, px, py, pr);
      grad.addColorStop(0, fogged('#3d445c', palette.horizon, base.dz * 0.4, 0.97));
      grad.addColorStop(0.65, fogged('#1d2436', palette.horizon, base.dz * 0.4, 0.96));
      grad.addColorStop(1, 'rgba(29,36,54,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lightning: brief forked bolt on a hashed schedule.
    const strikeWindow = Math.floor(time * 1.4 + cell.lightningPhase);
    if (hash01(strikeWindow * 3 + cell.id * 101) > 0.72) {
      const bx = top.x + (hash01(strikeWindow) - 0.5) * widthPx * 0.4;
      ctx.strokeStyle = 'rgba(255, 246, 200, 0.95)';
      ctx.lineWidth = clamp(widthPx * 0.008, 1.2, 3.4);
      ctx.beginPath();
      let lx = bx;
      let ly = top.y + widthPx * 0.16;
      ctx.moveTo(lx, ly);
      const segments = 6;
      for (let i = 1; i <= segments; i += 1) {
        lx += (hash01(strikeWindow * 7 + i) - 0.5) * widthPx * 0.09;
        ly += (base.y - top.y) / segments;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
      const flash = ctx.createRadialGradient(bx, top.y + widthPx * 0.2, 0, bx, top.y + widthPx * 0.2, widthPx * 0.55);
      flash.addColorStop(0, 'rgba(255,246,200,0.35)');
      flash.addColorStop(1, 'rgba(255,246,200,0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(bx, top.y + widthPx * 0.2, widthPx * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// The lantern landing lane at the end of the route.
function drawLandingLane(ctx, view, camera) {
  const { route, plane, time, nextObjective } = view;
  const landing = route.landing;
  if (landing.z < plane.z - 300 || landing.z > plane.z + 3000) return;
  const laneStart = landing.z - 520;
  const laneEnd = landing.z + 190;
  const active = nextObjective === landing;

  // Lane surface stripes.
  for (let z = laneStart; z < laneEnd; z += 52) {
    const segIndex = Math.floor(z / 52);
    const colour = segIndex % 2 === 0
      ? (active ? 'rgba(255,209,102,0.30)' : 'rgba(243,233,210,0.16)')
      : 'rgba(23,82,99,0.25)';
    quad(ctx,
      camera.project(landing.x - landing.laneHalfWidth, 0.2, z),
      camera.project(landing.x - landing.laneHalfWidth, 0.2, z + 52),
      camera.project(landing.x + landing.laneHalfWidth, 0.2, z + 52),
      camera.project(landing.x + landing.laneHalfWidth, 0.2, z),
      colour);
  }
  // Touchdown chevrons.
  for (let i = 0; i < 3; i += 1) {
    const z = landing.z - 90 + i * 46;
    const p = camera.project(landing.x, 0.3, z);
    const w = landing.laneHalfWidth * 0.8 * p.scale;
    ctx.strokeStyle = active ? '#ffd166' : 'rgba(243,233,210,0.7)';
    ctx.lineWidth = clamp(2.4 * p.scale, 1, 6);
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y + w * 0.16);
    ctx.lineTo(p.x, p.y - w * 0.1);
    ctx.lineTo(p.x + w, p.y + w * 0.16);
    ctx.stroke();
  }
  // Edge lanterns, chasing toward the touchdown point when active.
  for (let z = laneStart; z <= laneEnd; z += 65) {
    for (const side of [-1, 1]) {
      const p = camera.project(landing.x + side * (landing.laneHalfWidth + 5), 2.2, z);
      const chase = active ? 0.55 + 0.45 * Math.sin(time * 5 - z * 0.02) : 0.8;
      const size = clamp(2.6 * p.scale, 1.2, 11);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size * 3);
      glow.addColorStop(0, `rgba(255,220,150,${0.95 * chase})`);
      glow.addColorStop(1, 'rgba(255,190,105,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, size * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBirdsAndDebris(ctx, view, camera) {
  const { hazards, plane, time } = view;
  for (const hazard of hazards) {
    if (hazard.hit) continue;
    if (hazard.kind === 'bird') {
      if (hazard.z < plane.z - 60 || hazard.z > plane.z + 1500) continue;
      for (let b = 0; b < 3; b += 1) {
        const pos = birdPosition(hazard, time);
        const p = camera.project(pos.x + (b - 1) * 9, pos.y + Math.abs(b - 1) * -2.5, pos.z + Math.abs(b - 1) * 7);
        const size = clamp(2.6 * p.scale, 1.4, 17);
        const flap = Math.sin(time * 9 + hazard.phase * 3 + b) * size * 0.55;
        ctx.strokeStyle = 'rgba(30, 32, 48, 0.9)';
        ctx.lineWidth = clamp(size * 0.16, 1, 3);
        ctx.beginPath();
        ctx.moveTo(p.x - size, p.y - flap);
        ctx.quadraticCurveTo(p.x - size * 0.4, p.y + size * 0.18, p.x, p.y);
        ctx.quadraticCurveTo(p.x + size * 0.4, p.y + size * 0.18, p.x + size, p.y - flap);
        ctx.stroke();
      }
    } else {
      if (hazard.z < plane.z - 40 || hazard.z > plane.z + 1200) continue;
      const p = camera.project(hazard.x, 0.8 + Math.sin(time * 1.8 + hazard.z) * 0.3, hazard.z);
      const size = clamp(3.2 * p.scale, 1.5, 20);
      ctx.fillStyle = '#7a5636';
      ctx.fillRect(p.x - size / 2, p.y - size * 0.4, size, size * 0.55);
      ctx.strokeStyle = 'rgba(40,26,16,0.8)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - size / 2, p.y - size * 0.4, size, size * 0.55);
    }
  }
}

function drawCrates(ctx, view, camera) {
  const { crates, time } = view;
  for (const crate of crates) {
    const p = camera.project(crate.x, crate.y, crate.z);
    const size = clamp(2.4 * p.scale, 2, 26);
    if (!crate.landed) {
      // Drogue canopy above the falling crate.
      ctx.fillStyle = '#e88ca0';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - size * 1.5, size * 1.15, size * 0.5, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(243,233,210,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x - size * 1.05, p.y - size * 1.5);
      ctx.lineTo(p.x, p.y - size * 0.4);
      ctx.moveTo(p.x + size * 1.05, p.y - size * 1.5);
      ctx.lineTo(p.x, p.y - size * 0.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#a8763e';
    ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size * 0.8);
    ctx.strokeStyle = '#5a3d2a';
    ctx.strokeRect(p.x - size / 2, p.y - size / 2, size, size * 0.8);
    if (crate.landed && crate.splashAge < 1.6) {
      const r = size * (1 + crate.splashAge * 3.2);
      ctx.strokeStyle = `rgba(220,240,245,${0.7 - crate.splashAge * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + size * 0.3, r, r * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    void time;
  }
}

// Screen-space rain when the plane is in or near a cell.
function drawRain(ctx, view) {
  const { width, height, plane, front, time } = view;
  const intensity = clamp(plane.stormInfluence * 1.15, 0, 1) * (0.35 + front.rain);
  if (intensity < 0.04) return;
  const count = Math.floor(150 * intensity);
  ctx.strokeStyle = 'rgba(200, 218, 245, 0.4)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const rx = hash01(i * 19) * width;
    const ry = ((hash01(i * 23) * height + time * 780) % height);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 7 - plane.bank * 0.12, ry + 21);
  }
  ctx.stroke();
}

// Full world render. view: { width, height, plane, route, front, palette,
// time, crates, hazards, nextObjective }
export function drawWorld(ctx, view) {
  const camera = createCamera(view.plane, view.width, view.height);
  view.camera = camera;
  drawSky(ctx, view);
  drawMesaRidges(ctx, view);
  drawClouds(ctx, view, camera);
  drawRiverSegments(ctx, view, camera);
  drawLandingLane(ctx, view, camera);
  drawBuoys(ctx, view, camera);

  // Barges and rafts, far to near.
  const surface = view.route.objectives
    .filter((o) => (o.kind === 'drop' || o.kind === 'rescue')
      && o.z > view.plane.z - 80 && o.z < view.plane.z + 2400)
    .sort((a, b) => b.z - a.z);
  for (const objective of surface) {
    if (objective.kind === 'drop') drawBarge(ctx, view, camera, objective, view.nextObjective === objective);
    else drawRescueRaft(ctx, view, camera, objective, view.nextObjective === objective);
  }

  drawBirdsAndDebris(ctx, view, camera);
  // Storm cells are background weather; ring gates must always read
  // through them, so rings paint after the cells.
  drawStormCells(ctx, view, camera);
  drawRings(ctx, view, camera);
  drawCrates(ctx, view, camera);
  drawRain(ctx, view);
  return camera;
}
