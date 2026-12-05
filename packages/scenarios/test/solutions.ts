import { parseDiagram, type Diagram } from '@sds/shared';

type Edit = (diagram: Diagram) => unknown;

const set =
  (id: string, params: object): Edit =>
  (d) => ({
    ...d,
    nodes: d.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)),
  });

/** The intended fix for each scenario, as its hints describe it. */
const FIXES: Record<string, Edit> = {
  'url-shortener': set('db', { replicas: 3 }),
  'add-a-cache': set('cache', { hitRatio: 0.8 }),
  'absorb-a-spike': (d) => ({
    ...d,
    nodes: [
      ...d.nodes,
      {
        id: 'queue-1',
        type: 'queue',
        params: { consumers: 10, serviceTime: { type: 'constant', value: 1 } },
      },
    ],
    edges: [
      ...d.edges.filter((e) => e.id !== 'api-db'),
      { id: 'edge-1', from: 'api', to: 'queue-1' },
      { id: 'edge-2', from: 'queue-1', to: 'db' },
    ],
  }),
  'retry-storm': set('client', {
    timeoutMs: 1000,
    retry: { maxRetries: 5, baseBackoffMs: 500, maxBackoffMs: 5000, jitter: 'full' },
  }),
  'scale-out': set('lb', { policy: 'least-connections' }),
};

export const solve = (id: string, diagram: Diagram): Diagram => parseDiagram(FIXES[id]!(diagram));
