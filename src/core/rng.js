// Seeded random numbers. Gameplay randomness goes through an rng instance so a seed + an input log replays a fight
// exactly (JK-44). Bench and QA pages also seed Math.random (the old game's pattern), so library code that calls it
// (three's UUIDs, quick prototypes) is deterministic there too.

/** sfc32-style generator from a 32-bit seed; returns an object with float/int helpers. */
export function createRng(seed = 1) {
  let a = 0x9e3779b9;
  let b = 0x243f6a88;
  let c = 0xb7e15162;
  let d = seed >>> 0;
  const next = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 15; i++) next(); // mix the seed in
  return {
    seed: seed >>> 0,
    /** Float in [0, 1). */
    next,
    /** Float in [lo, hi). */
    range: (lo, hi) => lo + (hi - lo) * next(),
    /** Integer in [lo, hi] (inclusive). */
    int: (lo, hi) => lo + Math.floor((hi - lo + 1) * next()),
    /** True with probability p. */
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(arr.length * next())],
    /** A new independent generator derived from this one (per actor / per system streams). */
    fork: () => createRng(Math.floor(next() * 4294967296)),
  };
}

/** Replaces Math.random with a seeded generator (bench and QA pages only). Returns the generator. */
export function seedMathRandom(seed = 1) {
  const r = createRng(seed);
  Math.random = r.next;
  return r;
}

/** The game-wide generator; main.js reseeds it from `?seed=` on bench / QA pages. */
export let rng = createRng(Date.now() & 0x7fffffff);

export function reseed(seed) {
  rng = createRng(seed);
  return rng;
}
