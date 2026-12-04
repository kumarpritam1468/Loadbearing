import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { connectionError, parseDiagram, type DiagramInput } from '../src/index.js';

const dir = new URL('../fixtures/', import.meta.url);

const minimal = (): DiagramInput => ({
  schemaVersion: 1,
  nodes: [
    { id: 'c', type: 'client' },
    { id: 's', type: 'service' },
    { id: 't', type: 'service' },
    { id: 'd', type: 'database' },
  ],
  edges: [{ id: 'e1', from: 'c', to: 's' }],
});

describe('diagram schema', () => {
  it.each(readdirSync(dir))('accepts fixture %s', (file) => {
    expect(() => parseDiagram(JSON.parse(readFileSync(new URL(file, dir), 'utf8')))).not.toThrow();
  });

  it('fills in defaults', () => {
    const d = parseDiagram(minimal());
    const client = d.nodes[0]!;
    expect(client.type === 'client' && client.params.retry.maxRetries).toBe(0);
    expect(d.settings.windowMs).toBe(1000);
  });

  it.each([
    [{ id: 'x', from: 'c', to: 'nope' }, /missing node/],
    [{ id: 'x', from: 's', to: 'c' }, /cannot have inputs/],
    [{ id: 'x', from: 'd', to: 's' }, /at most 0 output/],
    [{ id: 'e1', from: 's', to: 'd' }, /duplicate edge id/],
    [{ id: 'x', from: 'c', to: 's' }, /already connected/],
    [{ id: 'x', from: 's', to: 's' }, /cycle/],
  ])('rejects edge %o with a readable error', (edge, message) => {
    const d = minimal();
    d.edges.push(edge);
    expect(() => parseDiagram(d)).toThrow(message);
  });

  it('rejects a longer cycle', () => {
    const d = minimal();
    d.edges.push({ id: 'a', from: 's', to: 't' }, { id: 'b', from: 't', to: 's' });
    expect(() => parseDiagram(d)).toThrow(/cycle/);
  });

  it('rejects an ambiguous lognormal', () => {
    const d = minimal();
    d.edges[0]!.networkLatency = { type: 'lognormal', mean: 5 };
    expect(() => parseDiagram(d)).toThrow(/exactly one of std or p99/);
  });
});

describe('connectionError', () => {
  const nodes = [
    { id: 'c', type: 'client' },
    { id: 's', type: 'service' },
    { id: 't', type: 'service' },
    { id: 'd', type: 'database' },
  ] as const;
  const edges = [
    { from: 'c', to: 's' },
    { from: 's', to: 't' },
  ];

  it('allows a valid edge', () => {
    expect(connectionError(nodes, edges, 't', 'd')).toBeNull();
  });

  it.each([
    ['s', 's', /itself/],
    ['s', 'c', /nothing can connect/],
    ['d', 's', /no outputs/],
    ['c', 's', /already/],
    ['c', 't', /only 1 output/],
    ['t', 's', /loop/],
  ])('refuses %s → %s', (from, to, reason) => {
    expect(connectionError(nodes, edges, from, to)).toMatch(reason);
  });
});
