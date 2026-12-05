'use client';

import { ReactFlowProvider } from '@xyflow/react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import { startAutosave } from '@/lib/persistence';
import { controller, useSim } from '@/lib/sim/controller';
import { useStore } from '@/lib/store';
import { Canvas } from './canvas';
import { Inspector } from './inspector';
import { Palette } from './palette';
import { ParticleLayer } from './particle-layer';
import { RunBar } from './run-bar';

const HINT_MS = 5000;

function Drawer({
  open,
  axis,
  size,
  className,
  children,
}: {
  open: boolean;
  axis: 'width' | 'height';
  size: number;
  className: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ [axis]: 0 }}
          animate={{ [axis]: size }}
          exit={{ [axis]: 0 }}
          transition={{ duration: 0.2 }}
          className={`shrink-0 overflow-hidden border-neutral-800 ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Hint() {
  const hint = useStore((s) => s.hint);
  const setHint = useStore((s) => s.setHint);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(null), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint, setHint]);

  return (
    <div
      role="status"
      className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center"
    >
      <AnimatePresence>
        {hint && (
          <motion.p
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-md rounded-lg border border-amber-700 bg-neutral-900 px-3 py-2 text-sm whitespace-pre-line text-amber-200 shadow-lg"
          >
            {hint}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function useUndoKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      // Text fields have their own undo.
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      const key = e.key.toLowerCase();
      const { undo, redo } = useStore.getState();
      if (key === 'z') (e.shiftKey ? redo : undo)();
      else if (key === 'y') redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function Totals() {
  const global = useSim((s) => s.snapshot?.global);
  return (
    <div className="space-y-2 p-3 text-sm text-neutral-400">
      {global && (
        <p className="text-neutral-200 tabular-nums">
          Last window: {Math.round(global.goodput).toLocaleString('en-US')} successful/s ·{' '}
          {(global.errorRate * 100).toFixed(1)}% errors · p50 {Math.round(global.p50)} ms · p99{' '}
          {Math.round(global.p99)} ms
        </p>
      )}
      <p className="text-neutral-500">Charts over time arrive in Phase 4.</p>
    </div>
  );
}

export function Editor() {
  const panels = useStore((s) => s.panels);
  const isEmpty = useStore((s) => s.nodes.length === 0);
  // localStorage only exists in the browser, so render nothing until it has been read.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const stop = startAutosave(window.localStorage);
    setReady(true);
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      stop();
      controller.dispose();
    };
  }, []);
  useUndoKeys();

  if (!ready) return null;
  return (
    <MotionConfig reducedMotion="user">
      <ReactFlowProvider>
        <div className="flex h-dvh flex-col">
          <RunBar />
          <div className="flex min-h-0 flex-1">
            <Drawer open={panels.palette} axis="width" size={192} className="border-r">
              <Palette />
            </Drawer>
            <div className="flex min-w-0 flex-1 flex-col">
              <main className="relative min-h-0 flex-1">
                <Canvas />
                <ParticleLayer />
                <Hint />
                {isEmpty && (
                  <p className="pointer-events-none absolute inset-0 grid place-content-center text-neutral-500">
                    Drag a box here, or import a diagram.
                  </p>
                )}
              </main>
              <Drawer open={panels.metrics} axis="height" size={180} className="border-t">
                <Totals />
              </Drawer>
            </div>
            <Drawer open={panels.inspector} axis="width" size={288} className="border-l">
              <Inspector />
            </Drawer>
          </div>
        </div>
      </ReactFlowProvider>
    </MotionConfig>
  );
}
