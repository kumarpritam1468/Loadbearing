import type { DiagramInput } from '@sds/shared';
import { Simulation } from '../src/index.js';

type Node = DiagramInput['nodes'][number];

export const constant = (value: number) => ({ type: 'constant' as const, value });
export const exp = (mean: number) => ({ type: 'exponential' as const, mean });

/** Build a diagram; edges default to zero network latency. */
export function diagram(
  nodes: Node[],
  edges: [string, string, number?][],
  settings: DiagramInput['settings'] = {},
): DiagramInput {
  return {
    schemaVersion: 1,
    nodes,
    edges: edges.map(([from, to, ms = 0]) => ({
      id: `${from}-${to}`,
      from,
      to,
      networkLatency: constant(ms),
    })),
    settings: { warmupMs: 0, ...settings },
  };
}

export const chain = (nodes: Node[], settings?: DiagramInput['settings']) =>
  diagram(
    nodes,
    nodes.slice(1).map((n, i) => [nodes[i]!.id, n.id]),
    settings,
  );

export function run(d: DiagramInput, seconds: number, seed = 1) {
  const sim = new Simulation(d, { seed, recordHops: false });
  sim.advance(seconds * 1000);
  return sim;
}
