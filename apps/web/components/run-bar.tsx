'use client';

import { useReactFlow } from '@xyflow/react';
import { useRef, type ReactNode } from 'react';
import { settingsSchema } from '@sds/shared';
import { exportJson, useStore, type Panel } from '@/lib/store';
import { FIT } from './canvas';
import { inputClass, toNumber } from './inputs';

const button =
  'rounded border border-neutral-700 px-2.5 py-1 text-sm whitespace-nowrap enabled:hover:border-neutral-500 disabled:opacity-40';
const SPEEDS = [0.25, 0.5, 1, 2, 5, 10];
const SOON = 'Running the simulation arrives in Phase 3';
const MAX_IMPORT_BYTES = 2_000_000;

function PanelToggle({ panel, children }: { panel: Panel; children: ReactNode }) {
  const open = useStore((s) => s.panels[panel]);
  return (
    <button
      className={`${button} ${open ? 'bg-neutral-800' : ''}`}
      aria-pressed={open}
      onClick={() => useStore.getState().togglePanel(panel)}
    >
      {children}
    </button>
  );
}

function download() {
  const url = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'diagram.json';
  a.click();
  URL.revokeObjectURL(url);
}

async function importFile(file: File, onLoaded: () => void) {
  const { load, setHint } = useStore.getState();
  if (file.size > MAX_IMPORT_BYTES) return setHint('That file is too large to be a diagram.');
  try {
    load(JSON.parse(await file.text()));
    onLoaded();
  } catch (error) {
    setHint(`Import failed. ${(error as Error).message}`);
  }
}

export function RunBar() {
  const seed = useStore((s) => s.settings.seed);
  const speed = useStore((s) => s.settings.speed);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { undo, redo, clear, updateSettings, setHint } = useStore.getState();
  const file = useRef<HTMLInputElement>(null);
  const { fitView } = useReactFlow();
  // Wait a frame so the new boxes are on the canvas before framing them.
  const frame = () => requestAnimationFrame(() => void fitView(FIT));

  return (
    <header className="flex items-center gap-2 border-b border-neutral-800 px-3 py-2">
      <PanelToggle panel="palette">Boxes</PanelToggle>
      <div className="mx-1 h-5 w-px bg-neutral-800" />
      {['Play', 'Pause', 'Reset'].map((label) => (
        <button key={label} className={button} disabled title={SOON}>
          {label}
        </button>
      ))}
      <label className="flex items-center gap-1 text-xs text-neutral-400">
        Speed
        <select
          className={`${inputClass} w-20`}
          value={speed}
          onChange={(e) => updateSettings({ speed: Number(e.target.value) })}
        >
          {[...new Set([...SPEEDS, speed])]
            .sort((a, b) => a - b)
            .map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-xs text-neutral-400">
        Seed
        <input
          key={seed}
          className={`${inputClass} w-20`}
          inputMode="numeric"
          defaultValue={seed}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => {
            const parsed = settingsSchema.shape.seed.safeParse(toNumber(e.target.value));
            if (!parsed.success) {
              e.target.value = String(seed);
              setHint('The seed must be a whole number from 0 to 4294967295.');
            } else if (parsed.data !== seed) updateSettings({ seed: parsed.data });
          }}
        />
      </label>

      <div className="ml-auto flex items-center gap-2">
        <button className={button} onClick={undo} disabled={!canUndo} title="Ctrl/⌘ Z">
          Undo
        </button>
        <button className={button} onClick={redo} disabled={!canRedo} title="Ctrl/⌘ Shift Z">
          Redo
        </button>
        <button className={button} onClick={clear}>
          Clear
        </button>
        <button className={button} onClick={() => file.current?.click()}>
          Import
        </button>
        <button className={button} onClick={download}>
          Export
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) void importFile(chosen, frame);
            e.target.value = '';
          }}
        />
        <PanelToggle panel="metrics">Metrics</PanelToggle>
        <PanelToggle panel="inspector">Inspector</PanelToggle>
      </div>
    </header>
  );
}
