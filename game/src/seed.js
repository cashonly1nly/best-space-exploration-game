// Seeded randomness for Farlight: one small deterministic generator so a
// screenshot seed always charts the same sky (starfield, fuel caches).

/** Turn any short string into a 32-bit seed. */
export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Mulberry32: a tiny, fast seeded PRNG. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick a value in [min, max) from a rng. */
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

/** Pick one item from an array with a rng. */
export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
