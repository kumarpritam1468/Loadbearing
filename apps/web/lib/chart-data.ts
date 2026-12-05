import type { Point, RunRecord } from './runs';

export type Metric = Exclude<keyof Point, 't'>;

export interface Line {
  label: string;
  color: string;
  dashed?: boolean;
  points: Point[];
  metric: Metric;
}

/** uPlot wants one shared x axis; windows a line does not have become null. */
export function align(lines: Line[]): (number | null | undefined)[][] {
  const x = [...new Set(lines.flatMap((l) => l.points.map((p) => p.t)))].sort((a, b) => a - b);
  return [
    x,
    ...lines.map((line) => {
      const at = new Map(line.points.map((p) => [p.t, p[line.metric]]));
      // undefined = no window here (draw through); null = nothing to show (leave a gap).
      return x.map((t) => at.get(t));
    }),
  ];
}

export interface Row {
  label: string;
  a: number | null;
  b: number | null;
  unit: string;
  /** Which direction is an improvement; null when neither is. */
  better: 'lower' | 'higher' | null;
}

/** The numbers compared between two runs, including how busy each box was. */
export function compareRows(a: RunRecord, b: RunRecord): Row[] {
  const global = (
    label: string,
    unit: string,
    better: Row['better'],
    get: (g: RunRecord['summary']['global']) => number,
  ): Row => {
    // A run shorter than the warm-up measured nothing.
    const value = (r: RunRecord) => (r.summary.durationMs ? get(r.summary.global) : null);
    return { label, unit, better, a: value(a), b: value(b) };
  };
  const boxes = new Map([...Object.entries(a.summary.nodes), ...Object.entries(b.summary.nodes)]);
  return [
    global('p50 latency', 'ms', 'lower', (g) => g.p50),
    global('p95 latency', 'ms', 'lower', (g) => g.p95),
    global('p99 latency', 'ms', 'lower', (g) => g.p99),
    global('Successful', '/s', 'higher', (g) => g.goodput),
    global('Finished', '/s', null, (g) => g.throughput),
    global('Errors', '%', 'lower', (g) => g.errorRate * 100),
    ...[...boxes]
      // Boxes with no capacity limit never show any use.
      .filter(([id]) => [a, b].some((r) => (r.summary.nodes[id]?.utilisation ?? 0) > 0))
      .filter(([, n]) => n.type !== 'client')
      .map(([id]): Row => {
        const used = (r: RunRecord) => {
          const node = r.summary.nodes[id];
          return node && r.summary.durationMs ? node.utilisation * 100 : null;
        };
        return { label: `${id} busy`, unit: '%', better: null, a: used(a), b: used(b) };
      }),
  ];
}
