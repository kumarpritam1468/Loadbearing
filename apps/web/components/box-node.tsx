import { Handle, Position, type NodeProps } from '@xyflow/react';
import { MAX_OUTPUTS } from '@sds/shared';
import { CATALOG, summarise } from '@/lib/catalog';
import type { BoxNode } from '@/lib/diagram';

export function BoxNodeView({ data, selected }: NodeProps<BoxNode>) {
  const { title, icon, color } = CATALOG[data.kind];
  const [first, second] = summarise(data.kind, data.params);
  return (
    <div
      className={`w-44 rounded-lg border bg-neutral-900 p-2.5 text-xs shadow-lg ${
        selected ? 'border-white' : 'border-neutral-700'
      }`}
    >
      {data.kind !== 'client' && <Handle type="target" position={Position.Left} />}
      <div className="flex items-center gap-2">
        <span
          className="grid size-7 shrink-0 place-content-center rounded font-bold text-neutral-950"
          style={{ background: color }}
        >
          {icon}
        </span>
        <span className="truncate text-sm font-medium">{data.label || title}</span>
      </div>
      <div className="mt-2 text-neutral-300">{first}</div>
      <div className="text-neutral-500">{second}</div>
      {MAX_OUTPUTS[data.kind] > 0 && <Handle type="source" position={Position.Right} />}
    </div>
  );
}
