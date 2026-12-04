// The chart: the hand-placed map of the Farlight sector. Seven worlds are on
// the public chart, an eighth — The Quiet — is not, and three fuel caches
// drift uncharted until a scan pulse finds them. Positions are fixed so the
// sector plays the same every run; only the starfield and the caches are
// seeded, so a screenshot seed always stages the same sky.

import { makeRng, range } from './seed.js';

export const WORLD_W = 2400;
export const WORLD_H = 1600;

// Survey payout in credits. The Quiet pays the most — if you can find it.
const CHARTED = [
  { id: 'orin',   name: 'Orin',   x: 560,  y: 380,  r: 30, value: 60,  core: '#3fc7b0', rim: '#0f5f52', kind: 'teal shallows',  blurb: 'Shallow seas, warm rain, no landing party yet.' },
  { id: 'thessa', name: 'Thessa', x: 1180, y: 300,  r: 46, value: 90,  core: '#e8a54b', rim: '#7a4a16', kind: 'amber desert',   blurb: 'Dune seas under a thin amber sky.' },
  { id: 'lumen',  name: 'Lumen',  x: 1990, y: 170,  r: 40, value: 80,  core: '#f2dd8a', rim: '#8a6d2a', kind: 'pale gold',      blurb: 'A bright world that never quite sets.' },
  { id: 'marrow', name: 'Marrow', x: 1820, y: 520,  r: 38, value: 100, core: '#d95f43', rim: '#6e2413', kind: 'rust canyons',   blurb: 'Canyon rust and old riverbeds, dry for eons.' },
  { id: 'pell',   name: 'Pell',   x: 1480, y: 1120, r: 34, value: 70,  core: '#6fbf6a', rim: '#2c5c2a', kind: 'green wilds',    blurb: 'Forests pole to pole, and something singing.' },
  { id: 'sable',  name: 'Sable',  x: 2120, y: 1240, r: 44, value: 110, core: '#8a6fd0', rim: '#3a2a6e', kind: 'violet rings',   blurb: 'A ringed giant, violet ice and long shadows.', ring: true },
  { id: 'ivo',    name: 'Ivo',    x: 880,  y: 1230, r: 52, value: 95,  core: '#9fd8ef', rim: '#2f6d8f', kind: 'ice fields',     blurb: 'Glaciers over a black ocean that never freezes.' },
];

const HIDDEN_WORLD = {
  id: 'quiet', name: 'The Quiet', x: 420, y: 1420, r: 26, value: 300,
  core: '#c9ccd4', rim: '#4a4d58', kind: 'silent anomaly',
  blurb: 'No signal at all. That is the signal.',
  hidden: true,
};

export const PORT = {
  id: 'port', name: 'Port Meridian', x: 300, y: 800, r: 34,
  blurb: 'Home berth. Fuel, repairs, and a hot meal.',
};

/** Build a fresh chart: worlds, port, caches and stars for one seed. */
export function buildChart(seed) {
  const rng = makeRng(seed);
  const worlds = CHARTED.map((w) => ({ ...w, surveyed: false, revealed: true }));
  const quiet = { ...HIDDEN_WORLD, surveyed: false, revealed: false };
  worlds.push(quiet);

  // Three fuel caches, tucked away from the charted lanes.
  const caches = [];
  const spots = [
    [700, 900], [1650, 850], [1050, 1450], [2050, 850], [350, 500],
  ];
  for (let i = 0; i < 3; i++) {
    const [bx, by] = spots[Math.floor(rng() * spots.length)];
    caches.push({
      id: `cache-${i}`,
      x: bx + range(rng, -90, 90),
      y: by + range(rng, -90, 90),
      amount: 40,
      revealed: false,
      taken: false,
    });
  }

  // A seeded starfield: dim far stars, brighter near ones, a few with colour.
  const stars = [];
  for (let i = 0; i < 260; i++) {
    stars.push({
      x: rng() * WORLD_W,
      y: rng() * WORLD_H,
      size: range(rng, 0.6, 2.2),
      twinkle: range(rng, 0, Math.PI * 2),
      tint: rng() < 0.12 ? '#ffd9a0' : rng() < 0.24 ? '#a8d8ff' : '#ffffff',
      alpha: range(rng, 0.35, 1),
    });
  }

  // Soft nebula washes, fixed in hue, seeded in placement.
  const nebulae = [];
  const hues = ['#173a5e', '#3a1f4d', '#123f3a', '#4d2a1a'];
  for (let i = 0; i < 6; i++) {
    nebulae.push({
      x: range(rng, 200, WORLD_W - 200),
      y: range(rng, 150, WORLD_H - 150),
      r: range(rng, 220, 420),
      color: hues[i % hues.length],
    });
  }

  return { worlds, quiet, caches, stars, nebulae, port: { ...PORT } };
}

/** The world (or the port) nearest to a point, within `maxDist` pixels. */
export function nearestBody(chart, x, y, maxDist) {
  let best = null;
  let bestD = maxDist;
  const bodies = [...chart.worlds.filter((w) => w.revealed), chart.port];
  for (const b of bodies) {
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}
