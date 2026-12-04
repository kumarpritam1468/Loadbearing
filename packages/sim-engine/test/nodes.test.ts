import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Simulation } from '../src/index.js';
import { Histogram } from '../src/histogram.js';
import { mulberry32 } from '../src/rng.js';
import { chain, constant, diagram, exp, run } from './helpers.js';

const client = (rps: number, extra = {}) =>
  ({ id: 'c', type: 'client', params: { rps, ...extra } }) as const;
const service = (id: string, params = {}) =>
  ({ id, type: 'service', params: { serviceTime: constant(10), ...params } }) as const;
const db = (params = {}) =>
  ({
    id: 'db',
    type: 'database',
    params: { readLatency: constant(5), writeLatency: constant(5), ...params },
  }) as const;

describe('request lifecycle', () => {
  const d = diagram(
    [client(1), service('s', { workers: 100 }), db()],
    [
      ['c', 's', 2],
      ['s', 'db', 1],
    ],
  );

  it('adds latency on the way there and back', () => {
    // 2 + 10 + (1 + 5 + 1) + 2 = 21 ms
    const g = run(d, 60).getSummary().global;
    expect(g.mean).toBeCloseTo(21, 9);
    expect(g.errorRate).toBe(0);
  });

  it('emits request and response hops', () => {
    const sim = new Simulation(d);
    sim.advance(10_000);
    const hops = sim.drainHops();
    expect(hops.filter((h) => h.edgeId === 'c-s' && h.direction === 'request')[0]).toMatchObject({
      status: 'ok',
    });
    expect(hops.every((h) => h.tEnd - h.tStart === (h.edgeId === 'c-s' ? 2 : 1))).toBe(true);
    expect(sim.drainHops()).toHaveLength(0);
  });

  it('is deterministic for a seed', () => {
    const json = JSON.parse(
      readFileSync(new URL('../../shared/fixtures/url-shortener.json', import.meta.url), 'utf8'),
    );
    const once = (seed: number) => run(json, 6, seed).getSummary();
    expect(once(5)).toEqual(once(5));
    expect(once(5)).not.toEqual(once(6));
  });
});

describe('service', () => {
  it('rejects once workers and queue are full', () => {
    const g = run(
      chain([client(1000), service('s', { workers: 1, maxQueue: 5 })]),
      20,
    ).getSummary();
    expect(g.nodes.s!.utilisation).toBeGreaterThan(0.99);
    expect(g.nodes.s!.throughput - g.nodes.s!.rejections / 20).toBeCloseTo(100, -1);
    expect(g.nodes.s!.avgQueue).toBeLessThanOrEqual(5);
    expect(g.global.errorRate).toBeGreaterThan(0.85);
  });

  it('holds its worker while waiting downstream', () => {
    const slow = db({ readLatency: constant(90), writeLatency: constant(90), connections: 1000 });
    const s = run(chain([client(50), service('s', { workers: 10 }), slow]), 30).getSummary();
    // 50 rps × (10 + 90) ms = 5 workers busy, although own work is only 0.5 of one.
    expect(s.nodes.s!.utilisation).toBeCloseTo(0.5, 1);
  });
});

describe('database', () => {
  it('mixes read and write latency by read ratio', () => {
    const d = db({
      connections: 1000,
      readRatio: 0.75,
      readLatency: constant(4),
      writeLatency: constant(20),
    });
    expect(run(chain([client(200), d]), 60).getSummary().global.mean).toBeCloseTo(8, 0);
  });

  it('is limited by its connection pool', () => {
    const s = run(chain([client(500), db({ connections: 1, maxWaiting: 10 })]), 20).getSummary();
    expect(s.global.goodput).toBeCloseTo(200, -1); // 1 / 5 ms
    expect(s.nodes.db!.rejections).toBeGreaterThan(0);
  });
});

describe('load balancer', () => {
  const build = (policy: string) =>
    diagram(
      [
        client(150),
        { id: 'lb', type: 'loadBalancer', params: { policy: policy as 'random', overheadMs: 0 } },
        service('fast', { workers: 4, serviceTime: exp(10), maxQueue: 1000 }),
        service('slow', { workers: 4, serviceTime: exp(50), maxQueue: 1000 }),
      ],
      [
        ['c', 'lb'],
        ['lb', 'fast'],
        ['lb', 'slow'],
      ],
    );

  it('round-robin splits evenly', () => {
    const s = run(build('round-robin'), 30).getSummary();
    expect(Math.abs(s.nodes.fast!.arrivals - s.nodes.slow!.arrivals)).toBeLessThanOrEqual(2);
  });

  it.each(['least-connections', 'power-of-two'])('%s sends less to the slow server', (policy) => {
    const s = run(build(policy), 30).getSummary();
    expect(s.nodes.fast!.arrivals).toBeGreaterThan(s.nodes.slow!.arrivals * 1.5);
    expect(s.global.mean).toBeLessThan(run(build('round-robin'), 30).getSummary().global.mean);
  });

  it('fails requests when it has no outputs', () => {
    const s = run(chain([client(10), { id: 'lb', type: 'loadBalancer' }]), 10).getSummary();
    expect(s.global.errorRate).toBe(1);
  });
});

describe('cache', () => {
  const build = (params: object) =>
    chain([client(1000), { id: 'k', type: 'cache', params }, db({ connections: 100 })]);

  it('sends only misses downstream', () => {
    const s = run(build({ hitRatio: 0.8 }), 30).getSummary();
    expect(s.nodes.db!.arrivals / 30).toBeCloseTo(200, -1);
    // hit 1 ms, miss 1 + 5 ms
    expect(s.global.mean).toBeCloseTo(0.8 * 1 + 0.2 * 6, 1);
  });

  it('rejects above its ops limit', () => {
    const s = run(build({ hitRatio: 1, capacity: 400 }), 10).getSummary();
    expect(s.global.goodput).toBeCloseTo(400, -1);
    expect(s.nodes.k!.utilisation).toBe(1);
  });
});

describe('queue', () => {
  const build = (params: object) =>
    chain([
      client(100),
      { id: 'q', type: 'queue', params: { serviceTime: constant(100), ...params } },
      db({ connections: 100 }),
    ]);

  it('acks fast while consumers work in the background', () => {
    const s = run(build({ consumers: 20 }), 20).getSummary();
    expect(s.global.mean).toBeCloseTo(2, 5);
    expect(s.nodes.db!.arrivals).toBeGreaterThan(1800);
  });

  it('builds up lag, then pushes back when full', () => {
    const sim = run(build({ consumers: 1, maxDepth: 500 }), 3);
    expect(sim.getSnapshot().nodes.q!.lagMs).toBeGreaterThan(1000);
    sim.advance(30_000);
    expect(sim.getSnapshot().nodes.q!.queueDepth).toBe(500);
    expect(sim.getSummary().nodes.q!.rejections).toBeGreaterThan(0);
  });
});

describe('overload', () => {
  const build = (retry: object, timeoutMs: number) =>
    chain([
      client(360, { timeoutMs, retry }),
      service('s', { workers: 4, serviceTime: exp(10), maxQueue: 200 }), // capacity 400 rps
    ]);
  const goodput = (d: ReturnType<typeof build>) => run(d, 60).getSummary();

  it('counts work done for requests the client gave up on', () => {
    const s = run(chain([client(50, { timeoutMs: 5 }), service('s', { workers: 10 })]), 10);
    expect(s.getSummary().global.errorRate).toBe(1);
    expect(s.getSummary().nodes.s!.wasted).toBeGreaterThan(400);
  });

  it('collapses in a retry storm and survives with a longer timeout and fewer retries', () => {
    const storm = goodput(build({ maxRetries: 5, baseBackoffMs: 0, jitter: 'none' }, 60));
    const fixed = goodput(build({ maxRetries: 2, baseBackoffMs: 100, jitter: 'full' }, 1000));
    expect(storm.global.goodput).toBeLessThan(100);
    expect(storm.global.retries).toBeGreaterThan(storm.global.arrivals);
    expect(fixed.global.goodput).toBeGreaterThan(340);
  });

  it('is not rescued by backoff and jitter alone while the timeout stays too short', () => {
    const s = goodput(build({ maxRetries: 5, baseBackoffMs: 100, jitter: 'full' }, 60));
    expect(s.global.goodput).toBeLessThan(100);
  });
});

describe('patching', () => {
  it('changes a running simulation and rejects bad values', () => {
    const sim = new Simulation(chain([client(500), db({ connections: 1, maxWaiting: 20 })]));
    sim.advance(10_000);
    expect(sim.getSnapshot().bottleneck).toBe('db');
    sim.applyPatch({ nodeId: 'db', params: { connections: 10 } });
    sim.advance(15_000);
    expect(sim.getSnapshot().bottleneck).toBeNull();
    expect(sim.getSnapshot().nodes.db!.health).toBe('ok');
    expect(() => sim.applyPatch({ nodeId: 'db', params: { connections: 0 } })).toThrow(/Invalid/);
    sim.applyPatch({ nodeId: 'c', params: { rps: 0 } });
    sim.advance(20_000);
    expect(sim.getSnapshot().global.arrivals).toBe(0);
    sim.reset();
    expect(sim.timeMs).toBe(0);
  });
});

describe('bottleneck', () => {
  it('flags only the undersized database, within 3 windows', () => {
    const json = JSON.parse(
      readFileSync(new URL('../../shared/fixtures/db-undersized.json', import.meta.url), 'utf8'),
    );
    const sim = new Simulation(json, { recordHops: false });
    sim.advance(3000);
    const snap = sim.getSnapshot();
    expect(snap.bottleneck).toBe('db');
    expect(Object.entries(snap.nodes).filter(([, n]) => n.health === 'critical')).toHaveLength(1);
  });

  it('blames the database, not the service stuck waiting on it', () => {
    const d = chain([
      client(500),
      service('s', { workers: 10, maxQueue: 50 }),
      db({ connections: 2, maxWaiting: 5 }),
    ]);
    const snap = run(d, 10).getSnapshot();
    expect(snap.nodes.s!.health).toBe('critical');
    expect(snap.bottleneck).toBe('db');
  });
});

describe('histogram', () => {
  it('percentiles are within one bucket of exact', () => {
    const rng = mulberry32(9);
    const h = new Histogram();
    const xs = Array.from({ length: 20_000 }, () => -Math.log(1 - rng()) * 40);
    xs.forEach((x) => h.record(x));
    xs.sort((a, b) => a - b);
    for (const q of [0.5, 0.95, 0.99]) {
      const exact = xs[Math.ceil(q * xs.length) - 1]!;
      expect(
        Math.abs(Histogram.bucketOf(h.percentile(q)) - Histogram.bucketOf(exact)),
      ).toBeLessThanOrEqual(1);
    }
  });
});
