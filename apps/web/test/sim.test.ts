import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseDiagram } from '@sds/shared';
import type { Hop } from '@sds/sim-engine';
import { fromDiagram } from '@/lib/diagram';
import { createController, useSim, type SimWorker } from '@/lib/sim/controller';
import { diffGraph } from '@/lib/sim/diff';
import { SimHost } from '@/lib/sim/host';
import { ParticlePool } from '@/lib/sim/particles';
import { HOP_STRIDE, type Command, type Frame, type Report } from '@/lib/sim/protocol';
import { sampleHops } from '@/lib/sim/sample';
import { useStore } from '@/lib/store';

const fixture = parseDiagram(
  JSON.parse(
    readFileSync(
      new URL('../../../packages/shared/fixtures/db-undersized.json', import.meta.url),
      'utf8',
    ),
  ),
);

function setup(speed = 1) {
  const reports: Report[] = [];
  const host = new SimHost(
    (r) => reports.push(r),
    () => 0, // no time budget pressure in tests
  );
  const diagram = { ...fixture, settings: { ...fixture.settings, speed } };
  host.handle({ type: 'init', generation: 1, diagram, play: true });
  const frames = () => reports.filter((r): r is Frame => r.type === 'frame');
  /** Run for this much wall-clock time and return the newest snapshot. */
  const run = (wallMs: number) => {
    for (let t = 0; t < wallMs; t += 100) host.tick(100);
    return frames()
      .flatMap((f) => f.windows)
      .at(-1)!;
  };
  return { host, reports, frames, run };
}

describe('worker host', () => {
  it('advances sim time by wall time × speed, capping long gaps', () => {
    const { host, frames } = setup(2);
    host.tick(100);
    expect(frames().at(-1)!.timeMs).toBe(200);
    host.tick(10_000);
    expect(frames().at(-1)!.timeMs).toBe(600);
  });

  it('flags the undersized database within 3 seconds, then clears after raising the pool', () => {
    const { host, run } = setup();
    const before = run(3000);
    expect(before.bottleneck).toBe('db');
    expect(before.nodes.db!.health).toBe('critical');

    const db = fixture.nodes.find((n) => n.id === 'db')!;
    host.handle({
      type: 'patch',
      patch: { nodeId: 'db', params: { ...db.params, connections: 40 } },
    });
    const after = run(5000);
    expect(after.nodes.db!.health).toBe('ok');
    expect(after.bottleneck).toBeNull();
  });

  it('pauses, and stops at the duration', () => {
    const { host, frames } = setup(100);
    host.handle({ type: 'pause' });
    const count = frames().length;
    host.tick(100);
    expect(frames()).toHaveLength(count);
    host.handle({ type: 'play' });
    for (let i = 0; i < 10; i++) host.tick(100);
    expect(frames().at(-1)).toMatchObject({ status: 'finished', timeMs: 60_000 });
  });

  it('reports a bad patch as an error', () => {
    const { host, reports } = setup();
    host.handle({ type: 'patch', patch: { nodeId: 'nope', params: {} } });
    expect(reports.at(-1)).toMatchObject({ type: 'error' });
  });
});

describe('hop sampling', () => {
  const hop = (status: Hop['status']): Hop => ({
    edgeId: 'e',
    tStart: 10,
    tEnd: 11,
    direction: 'request',
    status,
  });
  const index = new Map([['e', 0]]);
  const window = { fromMs: 0, spanMs: 100, wallMs: 100, budget: 100 };
  const statuses = (data: Float32Array) => {
    const counts = [0, 0, 0];
    for (let i = 3; i < data.length; i += HOP_STRIDE) counts[data[i]! >> 1]!++;
    return counts;
  };

  it('keeps everything under budget, with a visible travel time', () => {
    const data = sampleHops([hop('ok')], index, window);
    expect(Array.from(data)).toEqual([0, 10, 450, 0]);
  });

  it('keeps failures first but never hides successes entirely', () => {
    const rare = [...Array<Hop>(990).fill(hop('ok')), ...Array<Hop>(10).fill(hop('failed'))];
    expect(statuses(sampleHops(rare, index, window))).toEqual([90, 0, 10]);
    const mostly = [...Array<Hop>(500).fill(hop('ok')), ...Array<Hop>(500).fill(hop('failed'))];
    expect(statuses(sampleHops(mostly, index, window))).toEqual([25, 0, 75]);
  });
});

describe('particle pool', () => {
  it('stays within capacity and drops arrived particles', () => {
    const pool = new ParticlePool(2);
    pool.add(new Float32Array([0, 0, 100, 0, 1, 0, 500, 0, 2, 0, 100, 0]), 0);
    expect(pool.count).toBe(2);
    pool.expire(200);
    expect(pool.count).toBe(1);
    expect(pool.edge[0]).toBe(1);
  });
});

describe('live edits', () => {
  const graph = fromDiagram(fixture);
  const withNode = (id: string, change: object) => ({
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...change } : n)),
  });

  it('ignores moving and selecting', () => {
    expect(diffGraph(graph, withNode('db', { position: { x: 9, y: 9 }, selected: true }))).toEqual(
      [],
    );
  });

  it('patches parameters, including cleared optional ones', () => {
    const cache = (params: object) => ({
      ...graph,
      nodes: [
        {
          id: 'c',
          type: 'box' as const,
          position: { x: 0, y: 0 },
          data: { kind: 'cache' as const, params: { ...params } },
        },
      ],
      edges: [],
    });
    const [command] = diffGraph(cache({ capacity: 5 }), cache({})) as Command[];
    expect(command).toEqual({
      type: 'patch',
      patch: { nodeId: 'c', params: { capacity: undefined } },
    });
  });

  it('restarts when boxes, connections or the seed change', () => {
    expect(diffGraph(graph, { ...graph, edges: graph.edges.slice(1) })).toBe('restart');
    expect(diffGraph(graph, { ...graph, nodes: graph.nodes.slice(1) })).toBe('restart');
    expect(diffGraph(graph, { ...graph, settings: { ...graph.settings, seed: 7 } })).toBe(
      'restart',
    );
    expect(diffGraph(graph, { ...graph, settings: { ...graph.settings, speed: 5 } })).toEqual([
      { type: 'settings', speed: 5, durationMs: 60_000 },
    ]);
  });
});

describe('controller', () => {
  const sent: Command[] = [];
  const worker: SimWorker = {
    onmessage: null,
    onerror: null,
    postMessage: (command: Command) => void sent.push(command),
    terminate: () => {},
  };
  beforeEach(() => {
    sent.length = 0;
    useStore.getState().load(fixture, { undoable: false });
  });

  it('starts, patches, restarts on a new box and ignores old reports', () => {
    const controller = createController(() => worker);
    controller.play();
    expect(sent.at(-1)).toMatchObject({ type: 'init', play: true });
    const first = (sent.at(-1) as Extract<Command, { type: 'init' }>).generation;

    useStore.getState().updateSettings({ speed: 2 });
    expect(sent.at(-1)).toMatchObject({ type: 'settings', speed: 2 });

    useStore.getState().addNode('cache', { x: 0, y: 0 });
    expect(sent.at(-1)).toMatchObject({ type: 'init', play: true });

    worker.onmessage!({
      data: { type: 'error', generation: first, message: 'old' },
    } as MessageEvent<Report>);
    expect(useSim.getState().status).toBe('playing');
    controller.dispose();
    expect(useSim.getState().status).toBe('idle');
  });

  it('explains why an empty diagram cannot run', () => {
    useStore.getState().clear();
    const controller = createController(() => worker);
    controller.play();
    expect(sent).toHaveLength(0);
    expect(useStore.getState().hint).toMatch(/add a client/);
  });
});
