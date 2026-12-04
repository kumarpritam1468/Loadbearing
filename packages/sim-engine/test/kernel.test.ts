import { describe, expect, it } from 'vitest';
import type { Distribution } from '@sds/shared';
import { EventHeap } from '../src/heap.js';
import { Kernel } from '../src/kernel.js';
import { mulberry32, streamFor } from '../src/rng.js';
import { sampler } from '../src/sampler.js';

describe('EventHeap', () => {
  it('pops in (time, seq) order for random input, interleaved with pushes', () => {
    const rng = mulberry32(1);
    const heap = new EventHeap<{ time: number; seq: number }>();
    const model: { time: number; seq: number }[] = [];
    const order = (a: (typeof model)[number], b: (typeof model)[number]) =>
      a.time - b.time || a.seq - b.seq;
    for (let seq = 0; seq < 5000; seq++) {
      const item = { time: Math.floor(rng() * 50), seq };
      heap.push(item);
      model.push(item);
      if (rng() < 0.4) expect(heap.pop()).toBe(model.sort(order).shift());
    }
    while (heap.size) expect(heap.pop()).toBe(model.sort(order).shift());
    expect(model).toHaveLength(0);
  });
});

describe('Kernel', () => {
  it('runs same-time events FIFO, skips cancelled ones and advances the clock', () => {
    const k = new Kernel();
    const seen: string[] = [];
    k.schedule(10, () => seen.push('a'));
    k.cancel(k.schedule(10, () => seen.push('cancelled')));
    k.schedule(10, () => seen.push('b'));
    k.schedule(30, () => seen.push('late'));
    k.runUntil(20);
    expect(seen).toEqual(['a', 'b']);
    expect(k.now).toBe(20);
    k.runUntil(30);
    expect(seen).toEqual(['a', 'b', 'late']);
  });
});

describe('randomness', () => {
  it('repeats for the same seed and differs between streams', () => {
    const take = (r: () => number) => Array.from({ length: 5 }, r);
    expect(take(streamFor(7, 'db'))).toEqual(take(streamFor(7, 'db')));
    expect(take(streamFor(7, 'db'))).not.toEqual(take(streamFor(7, 'api')));
    expect(take(streamFor(7, 'db'))).not.toEqual(take(streamFor(8, 'db')));
  });

  const cases: [Distribution, number][] = [
    [{ type: 'constant', value: 7 }, 7],
    [{ type: 'uniform', min: 5, max: 15 }, 10],
    [{ type: 'exponential', mean: 20 }, 20],
    [{ type: 'normal', mean: 50, std: 10 }, 50],
    [{ type: 'lognormal', mean: 30, std: 20 }, 30],
    [{ type: 'lognormal', mean: 30, p99: 150 }, 30],
  ];
  it.each(cases)('%o has the expected mean over 100k samples', (dist, mean) => {
    const draw = sampler(dist, mulberry32(3));
    let sum = 0;
    for (let i = 0; i < 100_000; i++) sum += draw();
    expect(Math.abs(sum / 100_000 - mean) / mean).toBeLessThan(0.02);
  });

  it('lognormal hits the requested p99', () => {
    const draw = sampler({ type: 'lognormal', mean: 30, p99: 150 }, mulberry32(4));
    const xs = Array.from({ length: 100_000 }, draw).sort((a, b) => a - b);
    expect(Math.abs(xs[99_000]! - 150) / 150).toBeLessThan(0.05);
  });
});
