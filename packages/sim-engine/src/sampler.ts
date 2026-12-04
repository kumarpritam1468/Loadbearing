import type { Distribution } from '@sds/shared';
import type { Rng } from './rng.js';

const Z99 = 2.3263478740408408;

export const exponential = (mean: number, rng: Rng) => -Math.log(1 - rng()) * mean;

/** Box–Muller. */
const standardNormal = (rng: Rng) =>
  Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

export function lognormalParams(mean: number, spread: { std?: number; p99?: number }) {
  // From std: σ² = ln(1 + s²/m²). From p99: solve σ²/2 − z·σ + ln(p99/m) = 0 (smaller root).
  const sigma =
    spread.p99 === undefined
      ? Math.sqrt(Math.log(1 + (spread.std! / mean) ** 2))
      : Z99 - Math.sqrt(Z99 ** 2 - 2 * Math.log(spread.p99 / mean));
  return { mu: Math.log(mean) - sigma ** 2 / 2, sigma };
}

/** Build a function that draws one duration (ms) from a distribution. */
export function sampler(d: Distribution, rng: Rng): () => number {
  switch (d.type) {
    case 'constant':
      return () => d.value;
    case 'uniform':
      return () => d.min + rng() * (d.max - d.min);
    case 'exponential':
      return () => exponential(d.mean, rng);
    case 'normal':
      // Truncated at 0 by resampling. mean >= 0, so each draw succeeds at least half the time.
      return () => {
        let x = -1;
        while (x < 0) x = d.mean + d.std * standardNormal(rng);
        return x;
      };
    case 'lognormal': {
      const { mu, sigma } = lognormalParams(d.mean, d);
      return () => Math.exp(mu + sigma * standardNormal(rng));
    }
  }
}
