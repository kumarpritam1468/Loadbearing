/** The engine against closed-form queueing results. Long runs, fixed seeds. */
import { describe, expect, it } from 'vitest';
import { chain, exp, run } from './helpers.js';

const SERVICE_MS = 10;
const MU = 1000 / SERVICE_MS; // per worker, per second
const RHOS = [0.5, 0.8, 0.9];

/** Mean time in an M/M/c system, in ms, using the Erlang B recursion to reach Erlang C. */
function theoryW(lambda: number, c: number): number {
  const a = lambda / MU;
  let b = 1;
  for (let k = 1; k <= c; k++) b = (a * b) / (k + a * b);
  const rho = a / c;
  const pWait = b / (1 - rho + rho * b);
  return (pWait / (c * MU - lambda)) * 1000 + SERVICE_MS;
}

const simulate = (lambda: number, workers: number) =>
  run(
    chain(
      [
        { id: 'c', type: 'client', params: { rps: lambda, timeoutMs: 3_600_000 } },
        {
          id: 's',
          type: 'service',
          params: { workers, maxQueue: 1_000_000, serviceTime: exp(SERVICE_MS) },
        },
      ],
      { warmupMs: 20_000 },
    ),
    4000,
  ).getSummary();

const error = (actual: number, expected: number) => Math.abs(actual - expected) / expected;

describe.each([1, 4])('M/M/%i', (c) => {
  it.each(RHOS)('matches theory at utilisation %f', (rho) => {
    const lambda = rho * c * MU;
    const { global, nodes } = simulate(lambda, c);
    const W = theoryW(lambda, c);
    const little = (global.throughput * global.mean) / 1000;
    console.log(
      `M/M/${c} ρ=${rho} theory=${W.toFixed(2)}ms sim=${global.mean.toFixed(2)}ms ` +
        `err=${(error(global.mean, W) * 100).toFixed(1)}% util=${nodes.s!.utilisation.toFixed(3)} ` +
        `L=${nodes.s!.avgInFlight.toFixed(3)} λW=${little.toFixed(3)}`,
    );
    expect(error(global.mean, W)).toBeLessThan(0.05);
    expect(error(nodes.s!.utilisation, rho)).toBeLessThan(0.02);
    // Little's law: time-averaged number in system = throughput × mean time.
    expect(error(nodes.s!.avgInFlight, little)).toBeLessThan(0.01);
  });
});

it('sanity-checks the theory helper against the M/M/1 formula', () => {
  expect(theoryW(80, 1)).toBeCloseTo(1000 / (MU - 80), 9);
});

it('cache: backend load is (1 − h)·λ', () => {
  const { nodes } = run(
    chain([
      { id: 'c', type: 'client', params: { rps: 2000 } },
      { id: 'k', type: 'cache', params: { hitRatio: 0.9 } },
      { id: 'db', type: 'database', params: { connections: 100 } },
    ]),
    200,
  ).getSummary();
  expect(error(nodes.db!.throughput, 200)).toBeLessThan(0.02);
});
