'use client';

import { useReactFlow } from '@xyflow/react';
import { CATALOG, NODE_TYPES } from '@/lib/catalog';
import { useStore } from '@/lib/store';
import { DRAG_TYPE } from './canvas';

export function Palette() {
  const addNode = useStore((s) => s.addNode);
  const { screenToFlowPosition } = useReactFlow();

  /** Click or keyboard: place near the middle of the window, offset so boxes don't stack. */
  const addAtCentre = (type: (typeof NODE_TYPES)[number]) => {
    const p = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    const offset = (useStore.getState().nodes.length % 5) * 20;
    addNode(type, {
      x: Math.round(p.x / 20) * 20 + offset,
      y: Math.round(p.y / 20) * 20 + offset,
    });
  };

  return (
    <div className="flex h-full w-48 flex-col gap-2 overflow-y-auto p-3">
      <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Boxes</h2>
      {NODE_TYPES.map((type) => {
        const { title, icon, color, blurb } = CATALOG[type];
        return (
          <button
            key={type}
            draggable
            onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, type)}
            onClick={() => addAtCentre(type)}
            className="flex cursor-grab items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900 p-2 text-left hover:border-neutral-600"
          >
            <span
              className="grid size-7 shrink-0 place-content-center rounded text-xs font-bold text-neutral-950"
              style={{ background: color }}
            >
              {icon}
            </span>
            <span>
              <span className="block text-sm">{title}</span>
              <span className="block text-[11px] text-neutral-500">{blurb}</span>
            </span>
          </button>
        );
      })}
      <p className="text-[11px] text-neutral-500">Drag onto the canvas, or click to add.</p>
    </div>
  );
}
