// Rendering for Farlight: the star map, its worlds, the Kestrel, the scan
// pulse and the minimap — all drawn on one canvas, no images.

import { WORLD_W, WORLD_H } from './chart.js';

const VIEW_W = 1280;
const VIEW_H = 720;

/** Camera: follow the ship, clamped to the chart's edges. */
export function cameraFor(ship) {
  const x = Math.min(Math.max(ship.x - VIEW_W / 2, 0), WORLD_W - VIEW_W);
  const y = Math.min(Math.max(ship.y - VIEW_H / 2, 0), WORLD_H - VIEW_H);
  return { x, y };
}

/** Draw one world: glow, shaded disc, surface speckles, ring, label. */
function drawWorld(ctx, w, time, cam) {
  const sx = w.x - cam.x;
  const sy = w.y - cam.y;
  if (sx < -120 || sx > VIEW_W + 120 || sy < -120 || sy > VIEW_H + 120) return;

  // Atmosphere glow.
  const glow = ctx.createRadialGradient(sx, sy, w.r * 0.7, sx, sy, w.r * 1.9);
  glow.addColorStop(0, w.core + '44');
  glow.addColorStop(1, w.core + '00');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, w.r * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Shaded disc, lit from the upper left.
  const disc = ctx.createRadialGradient(sx - w.r * 0.4, sy - w.r * 0.4, w.r * 0.1, sx, sy, w.r);
  disc.addColorStop(0, w.core);
  disc.addColorStop(0.75, w.core);
  disc.addColorStop(1, w.rim);
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sx, sy, w.r, 0, Math.PI * 2);
  ctx.fill();

  // Surface speckles, placed by a cheap hash of the world's id so they never move.
  ctx.fillStyle = w.rim;
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 9; i++) {
    const h = Math.sin(w.x * 12.9898 + i * 78.233) * 43758.5453;
    const f = h - Math.floor(h);
    const a = f * Math.PI * 2;
    const rr = (0.25 + ((i * 37) % 60) / 100) * w.r;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr * 0.7, w.r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Sable's ring.
  if (w.ring) {
    ctx.strokeStyle = '#c9b8f2';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(sx, sy, w.r * 1.7, w.r * 0.42, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // A surveyed world wears a gold ring and a check.
  if (w.surveyed) {
    ctx.strokeStyle = '#ffcf6e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sx, sy, w.r + 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Hidden worlds shimmer faintly until a scan finds them.
  if (w.hidden && !w.revealed) return;

  // Label under the disc.
  ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = w.surveyed ? '#ffcf6e' : '#d7e6f2';
  ctx.fillText(w.name.toUpperCase(), sx, sy + w.r + 18);
  ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#8fa9bd';
  ctx.fillText(w.surveyed ? '✓ SURVEYED' : w.kind, sx, sy + w.r + 34);
}

/** Draw Port Meridian: a small station with docking arms and a beacon. */
function drawPort(ctx, port, time, cam) {
  const sx = port.x - cam.x;
  const sy = port.y - cam.y;
  const pulse = 0.6 + 0.4 * Math.sin(time * 2.4);

  ctx.strokeStyle = '#5fd4e6';
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.arc(sx, sy, port.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx - port.r - 16, sy);
  ctx.lineTo(sx + port.r + 16, sy);
  ctx.moveTo(sx, sy - port.r - 16);
  ctx.lineTo(sx, sy + port.r + 16);
  ctx.stroke();

  ctx.fillStyle = '#12303e';
  ctx.beginPath();
  ctx.arc(sx, sy, port.r - 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 180, 84, ${pulse})`;
  ctx.beginPath();
  ctx.arc(sx, sy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText('PORT MERIDIAN', sx, sy + port.r + 18);
  ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#8fa9bd';
  ctx.fillText('dock · refuel · repair', sx, sy + port.r + 34);
}

/** Draw the Kestrel: a dart hull, cockpit glint, engine flame while burning. */
function drawShip(ctx, ship, time, cam) {
  const sx = ship.x - cam.x;
  const sy = ship.y - cam.y;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.heading);

  if (ship.thrusting) {
    const flick = 14 + Math.sin(time * 42) * 5 + Math.random() * 4;
    const flame = ctx.createLinearGradient(-10, 0, -10 - flick, 0);
    flame.addColorStop(0, '#ffe08a');
    flame.addColorStop(0.5, '#ff9a3d');
    flame.addColorStop(1, 'rgba(255, 90, 40, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-10, -4);
    ctx.lineTo(-10 - flick, 0);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#e8f1f8';
  ctx.strokeStyle = '#5fd4e6';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, -9);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffb454';
  ctx.beginPath();
  ctx.arc(6, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Survey progress ring while the survey runs.
  if (ship.surveyTarget && ship.surveyProgress > 0) {
    ctx.strokeStyle = '#7ddc8f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ship.surveyProgress);
    ctx.stroke();
  }
}

/** Draw the autopilot's dashed course line to its target. */
function drawCourse(ctx, ship, cam) {
  if (!ship.autopilot) return;
  const sx = ship.x - cam.x;
  const sy = ship.y - cam.y;
  const tx = ship.autopilot.x - cam.x;
  const ty = ship.autopilot.y - cam.y;
  ctx.strokeStyle = 'rgba(95, 212, 230, 0.65)';
  ctx.setLineDash([6, 8]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#5fd4e6';
  ctx.beginPath();
  ctx.arc(tx, ty, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('COURSE: ' + ship.autopilot.label, tx + 10, ty - 8);
}

/** Draw the expanding scan pulse and everything it has revealed. */
function drawScan(ctx, pulse, chart, cam) {
  if (pulse) {
    ctx.strokeStyle = `rgba(180, 140, 255, ${Math.max(0, 0.85 - pulse.r / pulse.max)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pulse.x - cam.x, pulse.y - cam.y, pulse.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180, 140, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pulse.x - cam.x, pulse.y - cam.y, pulse.r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const c of chart.caches) {
    if (!c.revealed || c.taken) continue;
    const sx = c.x - cam.x;
    const sy = c.y - cam.y;
    const bob = Math.sin(Date.now() / 500 + c.x) * 3;
    ctx.fillStyle = '#ffb454';
    ctx.strokeStyle = '#7a4a16';
    ctx.lineWidth = 1.5;
    ctx.save();
    ctx.translate(sx, sy + bob);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
    ctx.font = '11px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd9a0';
    ctx.fillText('FUEL CACHE +' + c.amount, sx, sy + bob + 24);
  }
}

/** A small minimap in the corner: the whole chart at a glance. */
function drawMinimap(ctx, chart, ship) {
  const mw = 190;
  const mh = Math.round((mw * WORLD_H) / WORLD_W);
  const mx = VIEW_W - mw - 14;
  const my = VIEW_H - mh - 14;
  const kx = mw / WORLD_W;
  const ky = mh / WORLD_H;

  ctx.fillStyle = 'rgba(8, 18, 30, 0.8)';
  ctx.strokeStyle = 'rgba(140, 190, 220, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(mx, my, mw, mh);
  ctx.fill();
  ctx.stroke();

  for (const w of chart.worlds) {
    if (w.hidden && !w.revealed) continue;
    ctx.fillStyle = w.surveyed ? '#ffcf6e' : w.core;
    ctx.beginPath();
    ctx.arc(mx + w.x * kx, my + w.y * ky, w.surveyed ? 3.5 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#5fd4e6';
  ctx.fillRect(mx + chart.port.x * kx - 3, my + chart.port.y * ky - 3, 6, 6);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mx + ship.x * kx, my + ship.y * ky, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(mx + ship.x * kx, my + ship.y * ky, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw the whole scene for one frame. `state` carries ship, chart, pulse. */
export function drawScene(ctx, state, time) {
  const { ship, chart, pulse } = state;
  const cam = cameraFor(ship);

  // Deep space.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  bg.addColorStop(0, '#050914');
  bg.addColorStop(1, '#0a1226');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Nebula washes, drawn in chart space so they sit still under the camera.
  for (const n of chart.nebulae) {
    const g = ctx.createRadialGradient(n.x - cam.x, n.y - cam.y, 0, n.x - cam.x, n.y - cam.y, n.r);
    g.addColorStop(0, n.color + '55');
    g.addColorStop(1, n.color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(n.x - cam.x - n.r, n.y - cam.y - n.r, n.r * 2, n.r * 2);
  }

  // Stars, twinkling gently.
  for (const s of chart.stars) {
    const sx = s.x - cam.x;
    const sy = s.y - cam.y;
    if (sx < -4 || sx > VIEW_W + 4 || sy < -4 || sy > VIEW_H + 4) continue;
    ctx.globalAlpha = s.alpha * (0.75 + 0.25 * Math.sin(time * 1.6 + s.twinkle));
    ctx.fillStyle = s.tint;
    ctx.fillRect(sx, sy, s.size, s.size);
  }
  ctx.globalAlpha = 1;

  drawPort(ctx, chart.port, time, cam);
  for (const w of chart.worlds) drawWorld(ctx, w, time, cam);
  drawScan(ctx, pulse, chart, cam);
  drawCourse(ctx, ship, cam);
  drawShip(ctx, ship, time, cam);
  drawMinimap(ctx, chart, ship);
}
