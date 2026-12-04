/** Returns a number in [0, 1). */
export type Rng = () => number;

/** mulberry32: small, fast, seedable. Not for cryptography. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * An independent stream per component (FNV-1a of seed and name), so changing one box does not
 * shift the random numbers every other box sees. This keeps A/B comparisons fair.
 */
export function streamFor(seed: number, name: string): Rng {
  let h = 0x811c9dc5;
  for (const ch of `${seed}:${name}`) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
  return mulberry32(h >>> 0);
}
