import { Handle, Position, type NodeProps } from '@xyflow/react';
import { MAX_OUTPUTS } from '@sds/shared';
import type { NodeSnapshot } from '@sds/sim-engine';
import { CATALOG, summarise } from '@/lib/catalog';
import type { BoxData, BoxNode } from '@/lib/diagram';
import { gauge, HEALTH_COLORS } from '@/lib/live';
import { useSim } from '@/lib/sim/controller';
import { useStore } from '@/lib/store';

const number = (n: number) => Math.round(n).toLocaleString('en-US');

function Ring({ value, color }: { value: number; color: string }) {
  const percent = Math.round(value * 100);
  return (
    <svg viewBox="0 0 36 36" className="ml-auto size-9 shrink-0" aria-label={`${percent}% busy`}>
      <circle cx="18" cy="18" r="15" fill="none" strokeWidth="4" className="stroke-neutral-800" />
      <circle
        cx="18"
        cy="18"
        r="15"
        fill="none"
        strokeWidth="4"
        stroke={color}
        pathLength="100"
        strokeDasharray={`${percent} 100`}
        transform="rotate(-90 18 18)"
      />
      <text x="18" y="21.5" textAnchor="middle" className="fill-neutral-200 text-[10px]">
        {percent}%
      </text>
    </svg>
  );
}

function Live({ data, stats }: { data: BoxData; stats: NodeSnapshot }) {
  const windowMs = useStore((s) => s.settings.windowMs);
  const { queue, rejectedPerSec } = gauge(data.kind, data.params, stats, windowMs);
  const color = HEALTH_COLORS[stats.health];

  if (data.kind === 'client') {
    const failing = stats.errors > 0;
    return (
      <div className="mt-2 border-t border-neutral-800 pt-1.5 text-neutral-300">
        <div>{number(stats.throughput)} finished/s</div>
        <div className={failing ? 'text-red-400' : 'text-neutral-500'}>
          {number((stats.errors * 1000) / windowMs)} failed/s · p99 {number(stats.p99)} ms
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2 border-t border-neutral-800 pt-1.5">
      <div className="text-neutral-300">{number(stats.throughput)} done/s</div>
      {queue && (
        <>
          <div className="mt-1 h-1.5 overflow-hidden rounded bg-neutral-800">
            <div
              className="h-full transition-[width] duration-200"
              style={{
                width: `${queue.max ? Math.min(100, (queue.depth / queue.max) * 100) : 0}%`,
                background: color,
              }}
            />
          </div>
          <div className="mt-0.5 text-neutral-500">
            queued {number(queue.depth)}
            {stats.lagMs !== undefined && ` · lag ${number(stats.lagMs)} ms`}
          </div>
        </>
      )}
      {rejectedPerSec > 0 && (
        <div className="relative text-red-400">
          {number(rejectedPerSec)} rejected/s
          {/* Keyed by the window so the sparks replay each time. */}
          <span key={stats.arrivals} aria-hidden className="sparks">
            <i />
            <i />
            <i />
          </span>
        </div>
      )}
    </div>
  );
}

function AddReplica({ id, data }: { id: string; data: BoxData }) {
  const replicas = Number(data.params.replicas);
  return (
    <button
      className="nodrag nopan mt-2 w-full rounded border border-neutral-700 py-0.5 hover:border-neutral-400"
      title={`${replicas} now`}
      onClick={() =>
        useStore.getState().updateNode(id, { params: { ...data.params, replicas: replicas + 1 } })
      }
    >
      + replica
    </button>
  );
}

export function BoxNodeView({ id, data, selected }: NodeProps<BoxNode>) {
  const { title, icon, color } = CATALOG[data.kind];
  const [first, second] = summarise(data.kind, data.params);
  const stats = useSim((s) => s.snapshot?.nodes[id]);
  const bottleneck = useSim((s) => s.snapshot?.bottleneck === id);
  const windowMs = useStore((s) => s.settings.windowMs);
  const readOnly = useStore((s) => s.readOnly);
  const utilisation = stats && gauge(data.kind, data.params, stats, windowMs).utilisation;
  const health = stats && data.kind !== 'client' ? stats.health : null;

  return (
    <div
      data-health={health ?? undefined}
      className={`w-44 rounded-lg border bg-neutral-900 p-2.5 text-xs shadow-lg ${
        selected ? 'border-white' : 'border-neutral-700'
      } ${bottleneck ? 'bottleneck' : ''}`}
      style={health && health !== 'ok' ? { borderColor: HEALTH_COLORS[health] } : undefined}
    >
      {data.kind !== 'client' && <Handle type="target" position={Position.Left} />}
      {bottleneck && (
        <span className="absolute -top-2.5 left-2 rounded bg-red-600 px-1.5 text-[10px] font-bold text-white">
          BOTTLENECK
        </span>
      )}
      <div className="flex items-center gap-2">
        <span
          className="grid size-7 shrink-0 place-content-center rounded font-bold text-neutral-950"
          style={{ background: color }}
        >
          {icon}
        </span>
        <span className="truncate text-sm font-medium">{data.label || title}</span>
        {health && typeof utilisation === 'number' && (
          <Ring value={utilisation} color={HEALTH_COLORS[health]} />
        )}
      </div>
      <div className="mt-2 text-neutral-300">{first}</div>
      <div className="text-neutral-500">{second}</div>
      {stats && <Live data={data} stats={stats} />}
      {!readOnly && (data.kind === 'service' || data.kind === 'database') && (
        <AddReplica id={id} data={data} />
      )}
      {MAX_OUTPUTS[data.kind] > 0 && <Handle type="source" position={Position.Right} />}
    </div>
  );
}
