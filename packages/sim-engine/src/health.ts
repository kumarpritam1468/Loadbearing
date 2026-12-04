export type Health = 'ok' | 'warm' | 'hot' | 'critical';

const RANK: Record<Health, number> = { ok: 0, warm: 1, hot: 2, critical: 3 };

export interface HealthInput {
  utilisation: number;
  rejections: number;
  avgQueue: number;
  capacity: number;
}

/**
 * Colour for one component. Gets worse immediately; gets better only after two calmer
 * windows in a row, so it doesn't flicker.
 */
export class HealthTracker {
  level: Health = 'ok';
  private calm = 0;
  private growing = 0;
  private lastQueue = 0;

  update({ utilisation, rejections, avgQueue, capacity }: HealthInput): Health {
    this.growing = avgQueue > this.lastQueue ? this.growing + 1 : 0;
    this.lastQueue = avgQueue;
    const raw: Health =
      rejections > 0 || utilisation >= 0.95 || (this.growing >= 3 && avgQueue > capacity)
        ? 'critical'
        : utilisation >= 0.85
          ? 'hot'
          : utilisation >= 0.7
            ? 'warm'
            : 'ok';
    if (RANK[raw] >= RANK[this.level]) {
      this.level = raw;
      this.calm = 0;
    } else if (++this.calm >= 2) {
      this.level = raw;
      this.calm = 0;
    }
    return this.level;
  }
}

/**
 * The bottleneck is a critical component with no critical component below it: a slow database
 * also fills up the services that wait on it, and the database is the one to blame.
 * Among several, the busiest wins.
 */
export function findBottleneck(
  nodes: Map<string, { health: Health; utilisation: number; rejections: number }>,
  children: Map<string, string[]>,
): string | null {
  const memo = new Map<string, boolean>();
  const hasCriticalBelow = (id: string): boolean => {
    let found = memo.get(id);
    if (found === undefined) {
      found = (children.get(id) ?? []).some(
        (c) => nodes.get(c)?.health === 'critical' || hasCriticalBelow(c),
      );
      memo.set(id, found);
    }
    return found;
  };
  let best: [string, number, number] | null = null;
  for (const [id, n] of nodes) {
    if (n.health !== 'critical' || hasCriticalBelow(id)) continue;
    if (!best || n.utilisation > best[1] || (n.utilisation === best[1] && n.rejections > best[2])) {
      best = [id, n.utilisation, n.rejections];
    }
  }
  return best?.[0] ?? null;
}
