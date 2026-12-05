import type { Hop } from '@sds/sim-engine';
import { HOP_STATUS, HOP_STRIDE, MIN_TRAVEL_MS } from './protocol';

export interface SampleWindow {
  /** Simulated time the tick started at, and how far it advanced. */
  fromMs: number;
  spanMs: number;
  /** Wall-clock length of the tick. */
  wallMs: number;
  /** Most hops to keep. */
  budget: number;
}

/** Keeps `take` of `n` items, evenly spread, without randomness. */
const keeps = (index: number, take: number, n: number) =>
  Math.floor(((index + 1) * take) / n) > Math.floor((index * take) / n);

/**
 * Thin the hops of one tick to the budget and pack them for transfer. Failures and retries are
 * the interesting ones, so they are kept first, but successes always get a quarter of the budget.
 */
export function sampleHops(
  hops: Hop[],
  edgeIndex: ReadonlyMap<string, number>,
  { fromMs, spanMs, wallMs, budget }: SampleWindow,
): Float32Array<ArrayBuffer> {
  let bad = 0;
  for (const hop of hops) if (hop.status !== 'ok') bad++;
  const good = hops.length - bad;
  const takeBad = Math.min(bad, budget - Math.min(good, Math.ceil(budget / 4)));
  const takeGood = Math.min(good, budget - takeBad);

  const out = new Float32Array((takeBad + takeGood) * HOP_STRIDE);
  // Wall ms per simulated ms during this tick.
  const scale = spanMs > 0 ? wallMs / spanMs : 0;
  let seenGood = 0;
  let seenBad = 0;
  let at = 0;
  for (const hop of hops) {
    const keep =
      hop.status === 'ok' ? keeps(seenGood++, takeGood, good) : keeps(seenBad++, takeBad, bad);
    const edge = edgeIndex.get(hop.edgeId);
    if (!keep || edge === undefined) continue;
    out[at] = edge;
    out[at + 1] = (hop.tStart - fromMs) * scale;
    out[at + 2] = Math.min(5000, Math.max(MIN_TRAVEL_MS, (hop.tEnd - hop.tStart) * scale));
    out[at + 3] = HOP_STATUS[hop.status] * 2 + (hop.direction === 'response' ? 1 : 0);
    at += HOP_STRIDE;
  }
  return at === out.length ? out : out.slice(0, at);
}
