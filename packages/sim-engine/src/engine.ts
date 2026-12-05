import { parseDiagram, type Diagram, type NodeType } from '@sds/shared';
import { findBottleneck, HealthTracker, type Health } from './health.js';
import { Kernel } from './kernel.js';
import { Counters, toStats, type Stats } from './metrics.js';
import { Link, type Context, type SimNode } from './nodes/base.js';
import { CacheNode } from './nodes/cache.js';
import { ClientNode } from './nodes/client.js';
import { createNode } from './nodes/index.js';
import { QueueNode } from './nodes/queue.js';
import { streamFor } from './rng.js';
import { sampler } from './sampler.js';
import type { Hop } from './types.js';

export interface SimulationOptions {
  /** Overrides settings.seed. */
  seed?: number;
  /** Turn off when nothing will draw them. */
  recordHops?: boolean;
  /** Called each time a metrics window closes. */
  onWindow?: (snapshot: Snapshot) => void;
}

export interface NodeSnapshot extends Stats {
  type: NodeType;
  health: Health;
  queueDepth: number;
  capacity: number;
  /** Queues only: age of the oldest waiting message. */
  lagMs?: number;
}

export interface GlobalStats extends Stats {
  /** Successful requests per second. */
  goodput: number;
  /** Share of finished requests that failed. */
  errorRate: number;
}

export interface Snapshot {
  /** End of the window these numbers describe. */
  timeMs: number;
  nodes: Record<string, NodeSnapshot>;
  global: GlobalStats;
  bottleneck: string | null;
}

export interface Summary {
  /** Measured time, after warm-up. */
  durationMs: number;
  global: GlobalStats;
  nodes: Record<string, Stats & { type: NodeType }>;
  /** The component flagged in the most windows, if any. */
  bottleneck: string | null;
}

export type Patch =
  | { nodeId: string; params: Record<string, unknown> }
  | { edgeId: string; networkLatency: Diagram['edges'][number]['networkLatency'] };

const MAX_HOPS = 200_000;
const MAX_HISTORY = 3600;

function globalStats(c: Counters): GlobalStats {
  const stats = toStats(c);
  const ok = c.completions - c.errors;
  return {
    ...stats,
    goodput: c.durationMs ? (ok * 1000) / c.durationMs : 0,
    errorRate: c.completions ? c.errors / c.completions : 0,
  };
}

function nodeStats(node: SimNode, c: Counters): Stats {
  const stats = toStats(c);
  // A cache has no workers; if it has an ops limit, utilisation is the share of that limit used.
  if (node instanceof CacheNode && node.opsLimit !== undefined && c.durationMs) {
    stats.utilisation = Math.min(1, (c.arrivals * 1000) / c.durationMs / node.opsLimit);
  }
  return stats;
}

/** Whole-system view: the sum of all clients. */
function sumClients(counters: Counters[]): Counters {
  const total = new Counters();
  for (const c of counters) total.merge(c);
  total.durationMs = counters[0]?.durationMs ?? 0; // clients share one period
  return total;
}

export class Simulation {
  private diagram: Diagram;
  private readonly seed: number;
  private readonly recordHops: boolean;
  private readonly onWindow?: (snapshot: Snapshot) => void;
  private kernel!: Kernel;
  private nodes!: Map<string, SimNode>;
  private links!: Map<string, Link>;
  private children!: Map<string, string[]>;
  private health!: Map<string, HealthTracker>;
  private totals!: Map<string, Counters>;
  private flagged!: Map<string, number>;
  private hops: Hop[] = [];
  private latest!: Snapshot;
  /** Global numbers per window, oldest first. */
  history: (GlobalStats & { timeMs: number })[] = [];
  droppedHops = 0;

  constructor(diagram: unknown, options: SimulationOptions = {}) {
    this.diagram = parseDiagram(diagram);
    this.seed = options.seed ?? this.diagram.settings.seed;
    this.recordHops = options.recordHops ?? true;
    this.onWindow = options.onWindow;
    this.reset();
  }

  get timeMs(): number {
    return this.kernel.now;
  }

  get eventsProcessed(): number {
    return this.kernel.processed;
  }

  /** Start again from time 0, keeping any patches. */
  reset(): void {
    const { nodes, edges, settings } = this.diagram;
    this.kernel = new Kernel();
    this.hops = [];
    this.history = [];
    this.droppedHops = 0;
    const ctx: Context = {
      kernel: this.kernel,
      emit: (hop) => {
        if (!this.recordHops) return;
        if (this.hops.length < MAX_HOPS) this.hops.push(hop);
        else this.droppedHops++;
      },
    };
    this.nodes = new Map(
      nodes.map((n) => [n.id, createNode(n, ctx, streamFor(this.seed, `node:${n.id}`))]),
    );
    this.links = new Map();
    this.children = new Map();
    for (const e of edges) {
      const link = new Link(
        e.id,
        this.nodes.get(e.to)!,
        e.networkLatency,
        streamFor(this.seed, `edge:${e.id}`),
        ctx,
      );
      this.links.set(e.id, link);
      this.nodes.get(e.from)!.outputs.push(link);
      this.children.set(e.from, [...(this.children.get(e.from) ?? []), e.to]);
    }
    this.health = new Map(nodes.map((n) => [n.id, new HealthTracker()]));
    this.totals = new Map(nodes.map((n) => [n.id, new Counters()]));
    this.flagged = new Map();
    this.latest = { timeMs: 0, nodes: {}, global: globalStats(new Counters()), bottleneck: null };
    for (const node of this.nodes.values()) if (node instanceof ClientNode) node.start();
    this.scheduleWindow(1, settings.windowMs);
  }

  /** Run all events up to and including the given simulated time. */
  advance(toMs: number): void {
    this.kernel.runUntil(toMs);
  }

  drainHops(): Hop[] {
    const hops = this.hops;
    this.hops = [];
    return hops;
  }

  /** Numbers for the most recently closed window. */
  getSnapshot(): Snapshot {
    return this.latest;
  }

  getSummary(): Summary {
    const clients: Counters[] = [];
    const nodes: Summary['nodes'] = {};
    for (const [id, counters] of this.totals) {
      const { type } = this.nodes.get(id)!;
      if (type === 'client') clients.push(counters);
      nodes[id] = { type, ...nodeStats(this.nodes.get(id)!, counters) };
    }
    const total = sumClients(clients);
    const worst = [...this.flagged].sort((a, b) => b[1] - a[1])[0];
    return {
      durationMs: total.durationMs,
      global: globalStats(total),
      nodes,
      bottleneck: worst?.[0] ?? null,
    };
  }

  /** Change parameters while running. Adding or removing boxes needs a new Simulation. */
  applyPatch(patch: Patch): void {
    const next = structuredClone(this.diagram) as Diagram;
    if ('nodeId' in patch) {
      const node = next.nodes.find((n) => n.id === patch.nodeId);
      if (!node) throw new Error(`No node "${patch.nodeId}"`);
      node.params = { ...node.params, ...patch.params } as typeof node.params;
    } else {
      const edge = next.edges.find((e) => e.id === patch.edgeId);
      if (!edge) throw new Error(`No edge "${patch.edgeId}"`);
      edge.networkLatency = patch.networkLatency;
    }
    this.diagram = parseDiagram(next); // rejects bad values before anything changes
    if ('nodeId' in patch) {
      const params = this.diagram.nodes.find((n) => n.id === patch.nodeId)!.params;
      this.nodes.get(patch.nodeId)!.configure(params);
    } else {
      const link = this.links.get(patch.edgeId)!;
      link.latency = sampler(patch.networkLatency, link.rng);
    }
  }

  private scheduleWindow(index: number, windowMs: number): void {
    this.kernel.at(index * windowMs, () => {
      this.closeWindow((index - 1) * windowMs);
      this.scheduleWindow(index + 1, windowMs);
    });
  }

  private closeWindow(startedAt: number): void {
    const measured = startedAt >= this.diagram.settings.warmupMs;
    const snapshots: Record<string, NodeSnapshot> = {};
    const clients: Counters[] = [];
    for (const [id, node] of this.nodes) {
      node.touch();
      const window = node.window;
      node.window = new Counters();
      if (measured) this.totals.get(id)!.merge(window);
      if (node.type === 'client') clients.push(window);

      const stats = nodeStats(node, window);
      const health =
        node.type === 'client'
          ? 'ok'
          : this.health.get(id)!.update({
              utilisation: stats.utilisation,
              rejections: stats.rejections,
              avgQueue: stats.avgQueue,
              capacity: node.capacity,
            });
      snapshots[id] = {
        ...stats,
        type: node.type,
        health,
        queueDepth: node.queueDepth,
        capacity: node.capacity,
        ...(node instanceof QueueNode && { lagMs: node.lagMs }),
      };
    }
    const bottleneck = findBottleneck(new Map(Object.entries(snapshots)), this.children);
    if (bottleneck && measured)
      this.flagged.set(bottleneck, (this.flagged.get(bottleneck) ?? 0) + 1);
    const global = globalStats(sumClients(clients));
    const timeMs = this.kernel.now;
    this.latest = { timeMs, nodes: snapshots, global, bottleneck };
    this.history.push({ timeMs, ...global });
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.onWindow?.(this.latest);
  }
}
