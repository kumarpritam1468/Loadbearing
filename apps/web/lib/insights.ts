import type { Diagram, DiagramNode, NodeParams } from '@sds/shared';
import type { NodeSnapshot, Snapshot } from '@sds/sim-engine';
import { CATALOG } from './catalog';
import { meanOf } from './fields';

export interface Insight {
  id: 'retry-storm' | 'timeouts' | 'uneven' | 'saturated' | 'backlog' | 'healthy';
  title: string;
  text: string;
}

/** Windows averaged together, so one noisy second does not change the advice. */
const SPAN = 3;
const TARGET = 0.7;
const MAX_CARDS = 3;

const number = (n: number) => Math.round(n).toLocaleString('en-US');
const percent = (n: number) => `${Math.round(n * 100)}%`;
const nameOf = (n: DiagramNode) => n.label || CATALOG[n.type].title;

/**
 * While running, the latest windows. Afterwards, the worst stretch: a run that recovered
 * before the end should still explain what went wrong.
 */
export function windowsToExplain(history: Snapshot[], finished: boolean): Snapshot[] {
  if (!finished || history.length <= SPAN) return history.slice(-SPAN);
  let best = 0;
  let bestScore = -1;
  for (let i = 0; i + SPAN <= history.length; i++) {
    let score = 0;
    for (const s of history.slice(i, i + SPAN)) {
      const busiest = Math.max(0, ...Object.values(s.nodes).map((n) => n.utilisation));
      score += s.global.errors * 1000 + busiest;
    }
    if (score > bestScore) [best, bestScore] = [i, score];
  }
  return history.slice(best, best + SPAN);
}

interface Box {
  node: DiagramNode;
  last: NodeSnapshot;
  /** Averages per second over the windows. */
  arrivals: number;
  completions: number;
  rejections: number;
  timeouts: number;
  retries: number;
  utilisation: number;
  queueGrowth: number;
}

function measure(diagram: Diagram, windows: Snapshot[], windowMs: number): Map<string, Box> {
  const boxes = new Map<string, Box>();
  for (const node of diagram.nodes) {
    const stats = windows.flatMap((w) => (w.nodes[node.id] ? [w.nodes[node.id]!] : []));
    const last = stats.at(-1);
    if (!last) continue;
    const average = (get: (n: NodeSnapshot) => number) =>
      stats.reduce((sum, n) => sum + get(n), 0) / stats.length;
    const perSec = (get: (n: NodeSnapshot) => number) => (average(get) * 1000) / windowMs;
    boxes.set(node.id, {
      node,
      last,
      arrivals: perSec((n) => n.arrivals),
      completions: perSec((n) => n.completions),
      rejections: perSec((n) => n.rejections),
      timeouts: perSec((n) => n.timeouts),
      retries: perSec((n) => n.retries),
      utilisation: average((n) => n.utilisation),
      queueGrowth:
        stats.length > 1
          ? ((last.queueDepth - stats[0]!.queueDepth) * 1000) / ((stats.length - 1) * windowMs)
          : 0,
    });
  }
  return boxes;
}

/** Seconds one request holds a worker, by Little's law: busy workers / requests served. */
const holding = (box: Box) => {
  const served = box.completions - box.rejections;
  return served > 0 ? (box.utilisation * box.last.capacity) / served : 0;
};

function databaseAdvice(box: Box, diagram: Diagram, boxes: Map<string, Box>): string {
  const p = box.node.params as NodeParams<'database'>;
  const seconds =
    (p.readRatio * meanOf(p.readLatency) + (1 - p.readRatio) * meanOf(p.writeLatency)) / 1000;
  const capacity = (p.connections * p.replicas) / seconds;
  const load = box.arrivals;
  const needed = Math.ceil((load * seconds) / TARGET / p.connections);
  const facts = `Requests arrive at ${number(load)}/s; it can serve about ${number(capacity)}/s.`;
  const more = `${needed} replicas would bring it to ${percent(TARGET)} or less.`;

  if (p.readRatio < 0.5) {
    return `${facts} Most of this is writes, which a cache does not absorb. A queue in front would hold them until it catches up, or ${more}`;
  }
  const parent = diagram.edges
    .filter((e) => e.to === box.node.id)
    .map((e) => boxes.get(e.from)?.node)
    .find((n) => n?.type === 'cache');
  if (parent) {
    const hit = (parent.params as NodeParams<'cache'>).hitRatio;
    const lookups = load / Math.max(1e-9, 1 - hit);
    const target = Math.ceil((1 - (TARGET * capacity) / lookups) * 100) / 100;
    if (target > hit && target < 1) {
      return `${facts} Raising the hit ratio of ${nameOf(parent)} from ${percent(hit)} to ${percent(target)} would cut this to about ${number(lookups * (1 - target))}/s.`;
    }
  }
  return `${facts} A cache with an 80% hit rate would cut its load to about ${number(load * 0.2)}/s, or ${more}`;
}

/** Requests turned away before they could reach this box, per second. */
function rejectedUpstream(id: string, diagram: Diagram, boxes: Map<string, Box>): number {
  const above = new Set<string>();
  const walk = (to: string) => {
    for (const e of diagram.edges) {
      if (e.to !== to || above.has(e.from)) continue;
      above.add(e.from);
      walk(e.from);
    }
  };
  walk(id);
  return [...above].reduce((sum, from) => sum + (boxes.get(from)?.rejections ?? 0), 0);
}

function saturated(box: Box, diagram: Diagram, boxes: Map<string, Box>): Insight {
  const { node } = box;
  const name = nameOf(node);
  const growing =
    box.queueGrowth > 1 ? ` The queue is growing by ${number(box.queueGrowth)}/s.` : '';
  const rejecting = box.rejections > 0 ? ` It rejects ${number(box.rejections)}/s.` : '';
  const title = `${name} is ${percent(box.utilisation)} busy`;
  let advice = '';

  if (node.type === 'database') advice = databaseAdvice(box, diagram, boxes);
  else if (node.type === 'service' || node.type === 'queue') {
    const p = node.params as NodeParams<'service'> & NodeParams<'queue'>;
    const hold = holding(box);
    const own = meanOf(p.serviceTime) / 1000;
    const per = node.type === 'service' ? p.workers : 1;
    const needed = Math.ceil((box.arrivals * hold) / TARGET / per);
    const unit = node.type === 'service' ? 'replicas' : 'consumers';
    const waiting =
      hold > own * 2 && diagram.edges.some((e) => e.from === node.id)
        ? ` Each worker is held ${number(hold * 1000)} ms but works for only ${number(own * 1000)} ms: the rest is waiting on what it calls, so fix that first.`
        : '';
    advice = `Requests arrive at ${number(box.arrivals)}/s and each holds a worker for ${number(hold * 1000)} ms. About ${needed} ${unit} would bring it to ${percent(TARGET)}.${waiting}`;
  } else if (node.type === 'cache') {
    const limit = (node.params as NodeParams<'cache'>).capacity;
    advice = `It receives ${number(box.arrivals)}/s and is limited to ${number(limit ?? 0)}/s. Raise the ops limit.`;
  }
  const hidden = rejectedUpstream(node.id, diagram, boxes);
  const upstream =
    hidden > 0
      ? ` Boxes in front of it are also rejecting ${number(hidden)}/s, so real demand is higher than what arrives here.`
      : '';
  return { id: 'saturated', title, text: `${advice}${rejecting}${growing}${upstream}` };
}

/** Plain-English explanations of what the windows show, most important first. */
export function insights(diagram: Diagram, windows: Snapshot[]): Insight[] {
  if (!windows.length) return [];
  const boxes = measure(diagram, windows, diagram.settings.windowMs);
  const cards: Insight[] = [];

  for (const box of boxes.values()) {
    if (box.node.type !== 'client') continue;
    const p = box.node.params as NodeParams<'client'>;
    const requests = Math.max(1e-9, box.arrivals);
    if (box.retries > requests * 0.2) {
      cards.push({
        id: 'retry-storm',
        title: 'Retry storm',
        text: `Each request from ${nameOf(box.node)} is being sent about ${(1 + box.retries / requests).toFixed(1)} times. Attempts time out after ${number(p.timeoutMs)} ms while the work carries on downstream, so retries add load without adding answers. Allow longer, retry less, and back off with jitter.`,
      });
    } else if (box.timeouts > requests * 0.05) {
      cards.push({
        id: 'timeouts',
        title: 'Clients are giving up',
        text: `${number(box.timeouts)} attempts a second pass the ${number(p.timeoutMs)} ms timeout. The work they started still uses capacity.`,
      });
    }
  }

  for (const box of boxes.values()) {
    if (box.node.type !== 'loadBalancer') continue;
    const { policy } = box.node.params as NodeParams<'loadBalancer'>;
    if (policy !== 'round-robin' && policy !== 'random') continue;
    const targets = diagram.edges
      .filter((e) => e.from === box.node.id)
      .flatMap((e) => (boxes.get(e.to) ? [boxes.get(e.to)!] : []))
      .sort((a, b) => b.utilisation - a.utilisation);
    const [high, low] = [targets[0], targets.at(-1)];
    if (!high || !low || high.utilisation < 0.85 || high.utilisation - low.utilisation < 0.3)
      continue;
    cards.push({
      id: 'uneven',
      title: 'Load is uneven',
      text: `${nameOf(high.node)} is ${percent(high.utilisation)} busy while ${nameOf(low.node)} is at ${percent(low.utilisation)}. ${policy} gives each the same share whatever its speed; least-connections sends less to the one that is falling behind.`,
    });
  }

  // Name the root cause: the engine's bottleneck, from the newest window that has one.
  const flagged = windows.findLast((w) => w.bottleneck)?.bottleneck;
  const worst =
    (flagged ? boxes.get(flagged) : undefined) ??
    [...boxes.values()]
      .filter((b) => b.node.type !== 'client' && b.utilisation >= 0.85)
      .sort((a, b) => b.utilisation - a.utilisation)[0];
  if (worst) cards.push(saturated(worst, diagram, boxes));

  for (const box of boxes.values()) {
    if (box.node.type !== 'queue' || box === worst) continue;
    const p = box.node.params as NodeParams<'queue'>;
    if (box.last.queueDepth <= p.consumers) continue;
    const growth = box.queueGrowth;
    const trend =
      growth > 1
        ? `growing by ${number(growth)}/s; it is full in about ${number((p.maxDepth - box.last.queueDepth) / growth)} s`
        : growth < -1
          ? `draining at ${number(-growth)}/s`
          : 'holding steady';
    cards.push({
      id: 'backlog',
      title: `${nameOf(box.node)} is holding a backlog`,
      text: `${number(box.last.queueDepth)} messages are waiting, ${trend}. Callers were already answered, but the oldest message is ${number(box.last.lagMs ?? 0)} ms old.`,
    });
  }

  if (!cards.length) {
    const busiest = [...boxes.values()]
      .filter((b) => b.node.type !== 'client')
      .sort((a, b) => b.utilisation - a.utilisation)[0];
    if (busiest) {
      cards.push({
        id: 'healthy',
        title: 'Nothing is near its limit',
        text: `The busiest box is ${nameOf(busiest.node)} at ${percent(busiest.utilisation)}.`,
      });
    }
  }
  return cards.slice(0, MAX_CARDS);
}
