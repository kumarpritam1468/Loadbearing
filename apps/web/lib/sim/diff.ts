import type { BoxNode, Graph, LinkEdge } from '../diagram';
import type { Command } from './protocol';

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

const sameShape = (a: Graph, b: Graph) =>
  a.nodes.length === b.nodes.length &&
  a.edges.length === b.edges.length &&
  a.nodes.every((n, i) => n.id === b.nodes[i]!.id && n.data.kind === b.nodes[i]!.data.kind) &&
  a.edges.every((e, i) => {
    const o = b.edges[i]!;
    return e.id === o.id && e.source === o.source && e.target === o.target;
  });

/** Removed keys (an optional limit that was cleared) must be sent as undefined to take effect. */
function params(before: BoxNode, after: BoxNode): Record<string, unknown> {
  const cleared = Object.keys(before.data.params).map((key) => [key, undefined]);
  return { ...Object.fromEntries(cleared), ...after.data.params };
}

/**
 * What a running simulation needs to hear about an edit: 'restart' if boxes, connections or the
 * seed changed, otherwise the live changes. Moving, renaming and selecting produce nothing.
 */
export function diffGraph(before: Graph, after: Graph): 'restart' | Command[] {
  const commands: Command[] = [];
  if (before.nodes !== after.nodes || before.edges !== after.edges) {
    if (!sameShape(before, after)) return 'restart';
    after.nodes.forEach((node, i) => {
      const old = before.nodes[i]!;
      if (same(old.data.params, node.data.params)) return;
      commands.push({ type: 'patch', patch: { nodeId: node.id, params: params(old, node) } });
    });
    after.edges.forEach((edge: LinkEdge, i) => {
      const { networkLatency } = edge.data!;
      if (same(before.edges[i]!.data!.networkLatency, networkLatency)) return;
      commands.push({ type: 'patch', patch: { edgeId: edge.id, networkLatency } });
    });
  }
  const a = before.settings;
  const b = after.settings;
  if (a !== b) {
    if (a.seed !== b.seed || a.warmupMs !== b.warmupMs || a.windowMs !== b.windowMs)
      return 'restart';
    if (a.speed !== b.speed || a.durationMs !== b.durationMs)
      commands.push({ type: 'settings', speed: b.speed, durationMs: b.durationMs });
  }
  return commands;
}
