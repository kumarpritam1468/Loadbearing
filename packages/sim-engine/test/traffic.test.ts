import { describe, expect, it } from 'vitest';
import type { TrafficProfile } from '@sds/shared';
import { Simulation } from '../src/index.js';

/** Arrivals in each 1 s window of a 100 s run at 200 RPS. */
function arrivals(profile?: TrafficProfile): number[] {
  const counts: number[] = [];
  const sim = new Simulation(
    {
      schemaVersion: 1,
      nodes: [
        { id: 'c', type: 'client', params: { rps: 200, profile } },
        { id: 's', type: 'service', params: { workers: 1000 } },
      ],
      edges: [{ id: 'e', from: 'c', to: 's' }],
    },
    { recordHops: false, onWindow: (w) => counts.push(w.nodes.c!.arrivals) },
  );
  sim.advance(100_000);
  return counts;
}

/** Mean arrivals per second between two times. */
const rate = (counts: number[], from: number, to: number) =>
  counts.slice(from, to).reduce((a, b) => a + b, 0) / (to - from);

const near = (actual: number, expected: number) => {
  expect(actual).toBeGreaterThan(expected * 0.93);
  expect(actual).toBeLessThan(expected * 1.07);
};

describe('traffic profiles', () => {
  it('steady is the default', () => {
    expect(arrivals()).toEqual(arrivals({ type: 'steady' }));
    near(rate(arrivals(), 0, 100), 200);
  });

  it('spike multiplies the rate for a while, then returns', () => {
    const c = arrivals({ type: 'spike', atMs: 30_000, durationMs: 20_000, multiplier: 3 });
    near(rate(c, 0, 30), 200);
    near(rate(c, 30, 50), 600);
    near(rate(c, 50, 100), 200);
  });

  it('step stays up', () => {
    const c = arrivals({ type: 'step', atMs: 40_000, multiplier: 0.5 });
    near(rate(c, 0, 40), 200);
    near(rate(c, 40, 100), 100);
  });

  it('ramp climbs evenly between two times', () => {
    const c = arrivals({ type: 'ramp', startMs: 20_000, endMs: 60_000, multiplier: 3 });
    near(rate(c, 0, 20), 200);
    near(rate(c, 20, 60), 400);
    near(rate(c, 60, 100), 600);
  });

  it('rejects a ramp that ends before it starts', () => {
    expect(() => arrivals({ type: 'ramp', startMs: 5, endMs: 5, multiplier: 2 })).toThrow(/ramp/);
  });
});
