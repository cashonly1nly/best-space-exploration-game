// Kestrel's flight model: thrust, drift, autopilot course-plotting and the
// bumps that cost hull. Fuel is spent on every burn; drifting is free.

import { WORLD_W, WORLD_H } from './chart.js';

export const THRUST = 150;        // px / s^2 of acceleration while burning
export const MAX_SPEED = 280;     // px / s, the ship's safe cruise
export const DRAG = 0.10;         // gentle drag per second, so drift settles
export const FUEL_BURN = 7;       // fuel per second of thrust
export const BUMP_SPEED = 90;     // faster than this into a world: hull damage

/** A fresh Kestrel, berthed at Port Meridian. */
export function makeShip(port) {
  return {
    x: port.x + 70,
    y: port.y,
    vx: 0,
    vy: 0,
    heading: 0,
    fuel: 100,
    hull: 100,
    thrusting: false,
    autopilot: null, // { x, y, label } or null
  };
}

function clampSpeed(ship) {
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > MAX_SPEED) {
    ship.vx = (ship.vx / speed) * MAX_SPEED;
    ship.vy = (ship.vy / speed) * MAX_SPEED;
  }
}

/**
 * One physics step. `keys` is the held-key set (up/down/left/right booleans);
 * manual thrust cancels the autopilot. Returns events: { bumped, outOfFuel }.
 */
export function stepShip(ship, keys, dt, bodies) {
  const events = { bumped: 0, outOfFuel: false };
  let ax = 0;
  let ay = 0;
  if (keys.up) ay -= 1;
  if (keys.down) ay += 1;
  if (keys.left) ax -= 1;
  if (keys.right) ax += 1;

  if (ax !== 0 || ay !== 0) {
    // Hands on the stick: the plotted course is forgotten.
    ship.autopilot = null;
  } else if (ship.autopilot) {
    const dx = ship.autopilot.x - ship.x;
    const dy = ship.autopilot.y - ship.y;
    const dist = Math.hypot(dx, dy);
    const speed = Math.hypot(ship.vx, ship.vy);
    if (dist < 70 && speed < 45) {
      ship.autopilot = null; // arrived: coast the last of the way in
    } else if (dist > 26) {
      // Steer toward the target, easing off as we close so we do not overshoot.
      const want = Math.min(MAX_SPEED * 0.85, dist * 0.9);
      const tx = (dx / dist) * want;
      const ty = (dy / dist) * want;
      ax = (tx - ship.vx) / 40;
      ay = (ty - ship.vy) / 40;
      const mag = Math.hypot(ax, ay);
      if (mag > 1) {
        ax /= mag;
        ay /= mag;
      }
    }
  }

  const burning = (ax !== 0 || ay !== 0) && ship.fuel > 0;
  if (burning) {
    ship.fuel = Math.max(0, ship.fuel - FUEL_BURN * dt);
    if (ship.fuel === 0) events.outOfFuel = true;
    ship.vx += ax * THRUST * dt;
    ship.vy += ay * THRUST * dt;
    ship.heading = Math.atan2(ship.vy, ship.vx);
  }
  ship.thrusting = burning;

  // Drag settles a drift; without it the ship would coast forever.
  const drag = Math.max(0, 1 - DRAG * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  clampSpeed(ship);

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The chart has edges: bounce softly off them rather than leaving the map.
  if (ship.x < 20) { ship.x = 20; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > WORLD_W - 20) { ship.x = WORLD_W - 20; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < 20) { ship.y = 20; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > WORLD_H - 20) { ship.y = WORLD_H - 20; ship.vy = -Math.abs(ship.vy) * 0.5; }

  // Bumping a world or the port at speed costs hull and bounces the ship off.
  for (const b of bodies) {
    const dx = ship.x - b.x;
    const dy = ship.y - b.y;
    const d = Math.hypot(dx, dy);
    const edge = b.r + 14;
    if (d < edge && d > 0.01) {
      const nx = dx / d;
      const ny = dy / d;
      const into = ship.vx * nx + ship.vy * ny;
      ship.x = b.x + nx * edge;
      ship.y = b.y + ny * edge;
      if (into < 0) {
        const speed = Math.hypot(ship.vx, ship.vy);
        ship.vx -= 1.6 * into * nx;
        ship.vy -= 1.6 * into * ny;
        if (speed > BUMP_SPEED) {
          const hurt = Math.round((speed - BUMP_SPEED) / 6);
          ship.hull = Math.max(0, ship.hull - hurt);
          events.bumped = hurt;
        }
      }
    }
  }

  return events;
}

/** Current speed in px/s, for the survey "slow down first" rule. */
export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}
