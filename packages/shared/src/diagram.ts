import { z } from 'zod';
import { distributionSchema } from './distribution.js';

export const SCHEMA_VERSION = 1;

const id = z.string().min(1).max(64);
const count = z.number().int().min(1).max(100_000);
const depth = z.number().int().min(0).max(1_000_000);
const ratio = z.number().min(0).max(1);
const ms = z.number().min(0).max(3_600_000);
const constant = (value: number) => ({ type: 'constant' as const, value });
const exponential = (mean: number) => ({ type: 'exponential' as const, mean });

const multiplier = z.number().min(0).max(100);

/** How the request rate changes over a run, as a multiple of `rps`. */
export const trafficProfileSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('steady') }),
    z.object({ type: z.literal('ramp'), startMs: ms, endMs: ms, multiplier }),
    z.object({ type: z.literal('spike'), atMs: ms, durationMs: ms, multiplier }),
    z.object({ type: z.literal('step'), atMs: ms, multiplier }),
  ])
  .superRefine((p, ctx) => {
    if (p.type === 'ramp' && p.endMs <= p.startMs) {
      ctx.addIssue({ code: 'custom', message: 'ramp: end must be after start' });
    }
  });

export type TrafficProfile = z.infer<typeof trafficProfileSchema>;

/** Multiple of `rps` in force at simulated time `t`. */
export function trafficMultiplier(profile: TrafficProfile, t: number): number {
  switch (profile.type) {
    case 'steady':
      return 1;
    case 'ramp': {
      const f = Math.min(1, Math.max(0, (t - profile.startMs) / (profile.endMs - profile.startMs)));
      return 1 + (profile.multiplier - 1) * f;
    }
    case 'spike':
      return t >= profile.atMs && t < profile.atMs + profile.durationMs ? profile.multiplier : 1;
    case 'step':
      return t >= profile.atMs ? profile.multiplier : 1;
  }
}

export const clientParamsSchema = z.object({
  rps: z.number().min(0).max(1_000_000).default(100),
  profile: trafficProfileSchema.default({ type: 'steady' }),
  timeoutMs: z.number().positive().max(3_600_000).default(2000),
  retry: z
    .object({
      maxRetries: z.number().int().min(0).max(10).default(0),
      baseBackoffMs: ms.default(100),
      maxBackoffMs: ms.default(5000),
      jitter: z.enum(['full', 'none']).default('full'),
    })
    .prefault({}),
});

export const loadBalancerParamsSchema = z.object({
  policy: z
    .enum(['round-robin', 'random', 'least-connections', 'power-of-two'])
    .default('round-robin'),
  overheadMs: ms.default(0.5),
});

export const serviceParamsSchema = z.object({
  workers: count.default(10),
  replicas: count.default(1),
  maxQueue: depth.default(100),
  serviceTime: distributionSchema.default(exponential(20)),
});

export const cacheParamsSchema = z.object({
  hitRatio: ratio.default(0.8),
  hitLatency: distributionSchema.default(constant(1)),
  capacity: z.number().positive().optional(),
});

export const queueParamsSchema = z.object({
  maxDepth: depth.default(10_000),
  consumers: count.default(10),
  serviceTime: distributionSchema.default(exponential(50)),
  ackLatencyMs: ms.default(2),
});

export const databaseParamsSchema = z.object({
  connections: count.default(20),
  replicas: count.default(1),
  readLatency: distributionSchema.default(exponential(5)),
  writeLatency: distributionSchema.default(exponential(15)),
  readRatio: ratio.default(0.9),
  maxWaiting: depth.default(100),
});

const base = {
  id,
  label: z.string().max(80).optional(),
  position: z.object({ x: z.number(), y: z.number() }).default({ x: 0, y: 0 }),
};

function node<T extends string, P extends z.ZodType>(type: T, params: P) {
  return z.object({ ...base, type: z.literal(type), params });
}

export const nodeSchema = z.discriminatedUnion('type', [
  node('client', clientParamsSchema.prefault({})),
  node('loadBalancer', loadBalancerParamsSchema.prefault({})),
  node('service', serviceParamsSchema.prefault({})),
  node('cache', cacheParamsSchema.prefault({})),
  node('queue', queueParamsSchema.prefault({})),
  node('database', databaseParamsSchema.prefault({})),
]);

export const edgeSchema = z.object({
  id,
  from: id,
  to: id,
  networkLatency: distributionSchema.default(constant(1)),
});

export const settingsSchema = z.object({
  seed: z.number().int().min(0).max(0xffffffff).default(42),
  durationMs: z.number().positive().default(60_000),
  speed: z.number().positive().max(100).default(1),
  warmupMs: ms.default(5000),
  windowMs: z.number().min(10).max(60_000).default(1000),
});

export type NodeType = z.infer<typeof nodeSchema>['type'];

/** Maximum outgoing edges per node type. Clients take no input; databases give no output. */
export const MAX_OUTPUTS: Record<NodeType, number> = {
  client: 1,
  loadBalancer: Infinity,
  service: Infinity,
  cache: 1,
  queue: Infinity,
  database: 0,
};

/** Why an edge from `from` to `to` is not allowed, or null if it is. */
export function connectionError(
  nodes: readonly { id: string; type: NodeType }[],
  edges: readonly { from: string; to: string }[],
  from: string,
  to: string,
): string | null {
  const source = nodes.find((n) => n.id === from);
  const target = nodes.find((n) => n.id === to);
  if (!source || !target) return 'That box no longer exists.';
  if (from === to) return 'A box cannot connect to itself.';
  if (target.type === 'client') return 'A client only sends traffic; nothing can connect into it.';
  const max = MAX_OUTPUTS[source.type];
  if (max === 0) return 'A database is the end of the line; it has no outputs.';
  if (edges.some((e) => e.from === from && e.to === to))
    return 'Those boxes are already connected.';
  if (edges.filter((e) => e.from === from).length >= max) {
    const name = source.type === 'client' ? 'client' : source.type;
    return `A ${name} allows only ${max} output. Add a load balancer to fan out.`;
  }
  const seen = new Set<string>();
  const reaches = (id: string): boolean => {
    if (id === from) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return edges.some((e) => e.from === id && reaches(e.to));
  };
  if (reaches(to)) return 'That would create a loop, and requests would go round forever.';
  return null;
}

export const diagramSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    nodes: z.array(nodeSchema).max(200),
    edges: z.array(edgeSchema).max(1000),
    settings: settingsSchema.prefault({}),
  })
  .superRefine((diagram, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    const types = new Map<string, NodeType>();
    for (const n of diagram.nodes) {
      if (types.has(n.id)) fail(`duplicate node id "${n.id}"`);
      types.set(n.id, n.type);
    }

    const edgeIds = new Set<string>();
    const pairs = new Set<string>();
    const outputs = new Map<string, string[]>();
    for (const e of diagram.edges) {
      if (edgeIds.has(e.id)) fail(`duplicate edge id "${e.id}"`);
      edgeIds.add(e.id);
      const from = types.get(e.from);
      const to = types.get(e.to);
      if (!from || !to) {
        fail(`edge "${e.id}" points at a missing node`);
        continue;
      }
      if (to === 'client') fail(`edge "${e.id}": a client cannot have inputs`);
      const pair = JSON.stringify([e.from, e.to]);
      if (pairs.has(pair)) fail(`edge "${e.id}": "${e.from}" and "${e.to}" are already connected`);
      pairs.add(pair);
      const list = outputs.get(e.from) ?? [];
      list.push(e.to);
      outputs.set(e.from, list);
    }
    for (const [nodeId, list] of outputs) {
      const type = types.get(nodeId)!;
      if (list.length > MAX_OUTPUTS[type]) {
        fail(`"${nodeId}" (${type}) allows at most ${MAX_OUTPUTS[type]} output(s)`);
      }
    }

    // Requests follow edges, so a cycle would recurse forever.
    const state = new Map<string, 'visiting' | 'done'>();
    const hasCycle = (nodeId: string): boolean => {
      if (state.get(nodeId) === 'done') return false;
      if (state.get(nodeId) === 'visiting') return true;
      state.set(nodeId, 'visiting');
      const cyclic = (outputs.get(nodeId) ?? []).some(hasCycle);
      state.set(nodeId, 'done');
      return cyclic;
    };
    if ([...types.keys()].some(hasCycle)) fail('the diagram must not contain a cycle');
  });

export type Diagram = z.infer<typeof diagramSchema>;
/** The shape accepted on input: defaults may be omitted. */
export type DiagramInput = z.input<typeof diagramSchema>;
export type DiagramNode = Diagram['nodes'][number];
export type DiagramEdge = Diagram['edges'][number];
export type SimulationSettings = Diagram['settings'];
export type NodeParams<T extends NodeType> = Extract<DiagramNode, { type: T }>['params'];

/** `MIGRATIONS[n]` turns a version n diagram into version n + 1. Empty while there is one version. */
const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};

/** Upgrade a stored diagram to the current schema. Anything unrecognised is left for validation. */
export function migrateDiagram(input: unknown): unknown {
  let diagram = input as Record<string, unknown> | null;
  const version = () => (typeof diagram?.schemaVersion === 'number' ? diagram.schemaVersion : null);
  if ((version() ?? 0) > SCHEMA_VERSION) {
    throw new Error(
      'Invalid diagram: it was made with a newer version of the app. Reload the page.',
    );
  }
  for (let v = version(); v !== null && MIGRATIONS[v]; v = version())
    diagram = MIGRATIONS[v]!(diagram!);
  return diagram;
}

/** Validate unknown input, throwing an Error with a readable message. */
export function parseDiagram(input: unknown): Diagram {
  const result = diagramSchema.safeParse(migrateDiagram(input));
  if (!result.success) throw new Error(`Invalid diagram:\n${z.prettifyError(result.error)}`);
  return result.data;
}
