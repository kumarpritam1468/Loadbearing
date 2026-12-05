import type { Distribution } from '@sds/shared';
import { z } from 'zod';

export type Field =
  | { kind: 'number'; key: string; optional: boolean }
  | { kind: 'enum'; key: string; options: string[] }
  | { kind: 'distribution'; key: string }
  | { kind: 'profile'; key: string }
  | { kind: 'group'; key: string; fields: Field[] };

type JsonSchema = {
  type?: string;
  enum?: string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  oneOf?: unknown[];
  anyOf?: unknown[];
  default?: unknown;
};

/** The inspector's form is derived from the zod schema, so new parameters appear by themselves. */
export function fieldsOf(schema: z.ZodType): Field[] {
  return walk(z.toJSONSchema(schema, { io: 'input' }) as JsonSchema);
}

function walk(schema: JsonSchema): Field[] {
  return Object.entries(schema.properties ?? {}).map(([key, p]): Field => {
    if (p.enum) return { kind: 'enum', key, options: p.enum };
    if (key === 'profile') return { kind: 'profile', key };
    if (p.oneOf || p.anyOf) return { kind: 'distribution', key };
    if (p.type === 'object') return { kind: 'group', key, fields: walk(p) };
    if (p.type === 'number' || p.type === 'integer') {
      // No default means the parameter may be left out entirely.
      return { kind: 'number', key, optional: p.default === undefined };
    }
    throw new Error(`No form control for parameter "${key}"`);
  });
}

interface Meta {
  label: string;
  unit?: string;
  /** Shown value = stored value × scale. */
  scale?: number;
}

export const META: Record<string, Meta> = {
  rps: { label: 'Request rate', unit: 'RPS' },
  timeoutMs: { label: 'Timeout', unit: 'ms' },
  profile: { label: 'Traffic profile' },
  retry: { label: 'Retries' },
  maxRetries: { label: 'Max retries' },
  baseBackoffMs: { label: 'Base backoff', unit: 'ms' },
  maxBackoffMs: { label: 'Max backoff', unit: 'ms' },
  jitter: { label: 'Jitter' },
  policy: { label: 'Policy' },
  overheadMs: { label: 'Overhead', unit: 'ms' },
  workers: { label: 'Workers per replica' },
  replicas: { label: 'Replicas' },
  maxQueue: { label: 'Queue limit per replica', unit: 'requests' },
  serviceTime: { label: 'Service time' },
  hitRatio: { label: 'Hit ratio', unit: '%', scale: 100 },
  hitLatency: { label: 'Hit latency' },
  capacity: { label: 'Ops limit (blank = none)', unit: 'ops/s' },
  maxDepth: { label: 'Max depth', unit: 'messages' },
  consumers: { label: 'Consumers' },
  ackLatencyMs: { label: 'Ack latency', unit: 'ms' },
  connections: { label: 'Connections per replica' },
  readLatency: { label: 'Read latency' },
  writeLatency: { label: 'Write latency' },
  readRatio: { label: 'Reads', unit: '%', scale: 100 },
  maxWaiting: { label: 'Waiting limit per replica', unit: 'requests' },
  networkLatency: { label: 'Network latency (each way)' },
};

export const meanOf = (d: Distribution) =>
  d.type === 'constant' ? d.value : d.type === 'uniform' ? (d.min + d.max) / 2 : d.mean;

/** Switch distribution type, keeping roughly the same average. */
export function convert(from: Distribution, type: Distribution['type']): Distribution {
  const mean = meanOf(from);
  const positive = mean > 0 ? mean : 1;
  switch (type) {
    case 'constant':
      return { type, value: mean };
    case 'uniform':
      return { type, min: mean / 2, max: mean * 1.5 };
    case 'exponential':
      return { type, mean: positive };
    case 'normal':
      return { type, mean, std: mean / 5 };
    case 'lognormal':
      return { type, mean: positive, p99: positive * 4 };
  }
}
