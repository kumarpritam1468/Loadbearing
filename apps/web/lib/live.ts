import type { NodeParams, NodeType } from '@sds/shared';
import type { Health, NodeSnapshot } from '@sds/sim-engine';

export const HEALTH_COLORS: Record<Health, string> = {
  ok: '#22c55e',
  warm: '#eab308',
  hot: '#f97316',
  critical: '#ef4444',
};

export interface Gauge {
  /** 0..1, or null for a box with no capacity limit. */
  utilisation: number | null;
  /** The waiting line, or null for a box without one. */
  queue: { depth: number; max: number } | null;
  /** Rejections per second in the last window. */
  rejectedPerSec: number;
}

/** What a box shows while running. */
export function gauge(
  type: NodeType,
  params: unknown,
  stats: NodeSnapshot,
  windowMs: number,
): Gauge {
  let max: number | null = null;
  if (type === 'service') {
    const p = params as NodeParams<'service'>;
    max = p.maxQueue * p.replicas;
  } else if (type === 'database') {
    const p = params as NodeParams<'database'>;
    max = p.maxWaiting * p.replicas;
  } else if (type === 'queue') {
    max = (params as NodeParams<'queue'>).maxDepth;
  }
  const limited =
    max !== null || (type === 'cache' && (params as NodeParams<'cache'>).capacity !== undefined);
  return {
    utilisation: limited ? stats.utilisation : null,
    queue: max === null ? null : { depth: stats.queueDepth, max },
    rejectedPerSec: (stats.rejections * 1000) / windowMs,
  };
}
