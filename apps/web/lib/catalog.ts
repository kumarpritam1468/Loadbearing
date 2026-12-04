import type { NodeParams, NodeType } from '@sds/shared';
import type { z } from 'zod';
import {
  cacheParamsSchema,
  clientParamsSchema,
  databaseParamsSchema,
  loadBalancerParamsSchema,
  queueParamsSchema,
  serviceParamsSchema,
} from '@sds/shared';

interface Entry {
  title: string;
  icon: string;
  color: string;
  blurb: string;
  schema: z.ZodType;
}

export const CATALOG: Record<NodeType, Entry> = {
  client: {
    title: 'Client',
    icon: 'CL',
    color: '#38bdf8',
    blurb: 'Sends traffic',
    schema: clientParamsSchema,
  },
  loadBalancer: {
    title: 'Load Balancer',
    icon: 'LB',
    color: '#a78bfa',
    blurb: 'Picks one output',
    schema: loadBalancerParamsSchema,
  },
  service: {
    title: 'Service',
    icon: 'SV',
    color: '#34d399',
    blurb: 'Workers with a queue',
    schema: serviceParamsSchema,
  },
  cache: {
    title: 'Cache',
    icon: 'CA',
    color: '#fbbf24',
    blurb: 'Answers hits early',
    schema: cacheParamsSchema,
  },
  queue: {
    title: 'Queue',
    icon: 'QU',
    color: '#f472b6',
    blurb: 'Async consumers',
    schema: queueParamsSchema,
  },
  database: {
    title: 'Database',
    icon: 'DB',
    color: '#fb923c',
    blurb: 'Connection pool',
    schema: databaseParamsSchema,
  },
};

export const NODE_TYPES = Object.keys(CATALOG) as NodeType[];

export const defaultParams = <T extends NodeType>(type: T) =>
  CATALOG[type].schema.parse({}) as NodeParams<T>;

/** Two short lines shown on the box. */
export function summarise(type: NodeType, params: unknown): [string, string] {
  switch (type) {
    case 'client': {
      const p = params as NodeParams<'client'>;
      return [`${p.rps.toLocaleString('en-US')} RPS`, `timeout ${p.timeoutMs} ms`];
    }
    case 'loadBalancer': {
      const p = params as NodeParams<'loadBalancer'>;
      return [p.policy, `${p.overheadMs} ms overhead`];
    }
    case 'service': {
      const p = params as NodeParams<'service'>;
      return [`${p.workers} workers × ${p.replicas}`, `queue ${p.maxQueue}`];
    }
    case 'cache': {
      const p = params as NodeParams<'cache'>;
      return [
        `${Math.round(p.hitRatio * 1000) / 10}% hits`,
        p.capacity ? `${p.capacity} ops/s` : 'no ops limit',
      ];
    }
    case 'queue': {
      const p = params as NodeParams<'queue'>;
      return [`${p.consumers} consumers`, `depth ${p.maxDepth.toLocaleString('en-US')}`];
    }
    case 'database': {
      const p = params as NodeParams<'database'>;
      return [
        `${p.connections} connections × ${p.replicas}`,
        `${Math.round(p.readRatio * 100)}% reads`,
      ];
    }
  }
}
