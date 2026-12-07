'use client';

import { useReactFlow } from '@xyflow/react';
import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { settingsSchema } from '@sds/shared';
import { useScenario } from '@/lib/scenario';
import { controller, useSim } from '@/lib/sim/controller';
import { exportJson, useStore, type Panel } from '@/lib/store';
import { FIT } from './canvas';
import { inputClass, toNumber } from './inputs';
import { LogoMark } from './logo';
import { ShareControls } from './share-controls';

const button =
  'rounded border border-neutral-700 px-2 py-1 text-sm whitespace-nowrap enabled:hover:border-neutral-500 disabled:opacity-40';
const SPEEDS = [0.25, 0.5, 1, 2, 5, 10];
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

function Transport() {
  const status = useSim((s) => s.status);
  const playing = status === 'playing';
  return (
    <>
      <button className={button} onClick={controller.play} disabled={playing}>
        Play
      </button>
      <button className={button} onClick={controller.pause} disabled={!playing}>
        Pause
      </button>
      <button className={button} onClick={controller.reset} disabled={status === 'idle'}>
        Reset
      </button>
    </>
  );
}

function Clock() {
  const status = useSim((s) => s.status);
  const seconds = useSim((s) => Math.floor(s.timeMs / 100) / 10);
  const behind = useSim((s) => s.behind);
  const total = useStore((s) => s.settings.durationMs / 1000);
  if (status === 'idle') return null;
  return (
    <span className="text-xs whitespace-nowrap text-neutral-400 tabular-nums">
      {seconds.toFixed(1)} / {total} s{status === 'finished' && ' · finished'}
      {behind && <span className="text-amber-400"> · slower than requested</span>}
    </span>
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
    useScenario.getState().exit();
    onLoaded();
  } catch (error) {
    setHint(`Import failed. ${(error as Error).message}`);
  }
}

export function RunBar({ view }: { view?: ReactNode }) {
  const readOnly = view !== undefined;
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
      <Link href="/" title="About this app" aria-label="Home" className="mr-1 text-neutral-200">
        <LogoMark className="size-7" />
      </Link>
      {!readOnly && (
        <>
          <PanelToggle panel="palette">Boxes</PanelToggle>
          <div className="mx-1 h-5 w-px bg-neutral-800" />
        </>
      )}
      <Transport />
      <label className="flex items-center gap-1 text-xs text-neutral-400">
        Speed
        <select
          className={`${inputClass} min-w-16`}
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
          className={`${inputClass} max-w-16`}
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

      <Clock />

      <div className="ml-auto flex items-center gap-2">
        {!readOnly && (
          <>
            <button className={button} onClick={undo} disabled={!canUndo} title="Ctrl/⌘ Z">
              Undo
            </button>
            <button className={button} onClick={redo} disabled={!canRedo} title="Ctrl/⌘ Shift Z">
              Redo
            </button>
            <button className={button} onClick={() => useScenario.getState().setPicker(true)}>
              Scenarios
            </button>
            <button
              className={button}
              onClick={() => {
                useScenario.getState().exit();
                clear();
              }}
            >
              Clear
            </button>
            <button className={button} onClick={() => file.current?.click()}>
              Import
            </button>
          </>
        )}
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
        {view ?? <ShareControls />}
        <PanelToggle panel="metrics">Metrics</PanelToggle>
        <PanelToggle panel="inspector">{readOnly ? 'Insights' : 'Inspector'}</PanelToggle>
      </div>
    </header>
  );
}
