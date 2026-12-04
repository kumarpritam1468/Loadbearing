'use client';

import { ReactFlowProvider } from '@xyflow/react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import { startAutosave } from '@/lib/persistence';
import { useStore } from '@/lib/store';
import { Canvas } from './canvas';
import { Inspector } from './inspector';
import { Palette } from './palette';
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
                <Hint />
                {isEmpty && (
                  <p className="pointer-events-none absolute inset-0 grid place-content-center text-neutral-500">
                    Drag a box here, or import a diagram.
                  </p>
                )}
              </main>
              <Drawer open={panels.metrics} axis="height" size={180} className="border-t">
                <div className="p-3 text-sm text-neutral-500">
                  Throughput, latency and error charts appear here once the simulation runs in the
                  browser.
                </div>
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
