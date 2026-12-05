'use client';

import { useSim } from '@/lib/sim/controller';

const WINDOWS = 60;

function Line({
  values,
  max,
  label,
  now,
}: {
  values: number[];
  max: number;
  label: string;
  now: string;
}) {
  const points = values
    .map((v, i) => `${(i / Math.max(1, WINDOWS - 1)) * 100},${23 - (v / max) * 22}`)
    .join(' ');
  return (
    <div>
      <div className="flex justify-between text-xs text-neutral-400">
        <span>{label}</span>
        <span className="tabular-nums">{now}</span>
      </div>
      <svg
        viewBox="0 0 100 24"
        preserveAspectRatio="none"
        className="h-6 w-full rounded bg-neutral-900"
      >
        <polyline
          points={points}
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** The last minute of one box's windows. */
export function NodeHistory({ id }: { id: string }) {
  const history = useSim((s) => s.history);
  const recent = history.slice(-WINDOWS).flatMap((s) => (s.nodes[id] ? [s.nodes[id]] : []));
  const last = recent.at(-1);
  if (!last) return null;
  const queue = recent.map((n) => n.queueDepth);
  return (
    <div className="space-y-2">
      {last.type !== 'client' && last.capacity > 0 && (
        <Line
          label="Utilisation"
          values={recent.map((n) => n.utilisation)}
          max={1}
          now={`${Math.round(last.utilisation * 100)}%`}
        />
      )}
      {last.capacity > 0 && (
        <Line
          label="Queued"
          values={queue}
          max={Math.max(1, ...queue)}
          now={`${last.queueDepth}`}
        />
      )}
      {(last.type === 'client' || last.capacity === 0) && (
        <Line
          label="Finished per second"
          values={recent.map((n) => n.throughput)}
          max={Math.max(1, ...recent.map((n) => n.throughput))}
          now={`${Math.round(last.throughput)}`}
        />
      )}
    </div>
  );
}
