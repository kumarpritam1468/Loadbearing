'use client';

import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import { startAutosave } from '@/lib/persistence';
import { startRunRecorder } from '@/lib/runs';
import { findScenario, startScenarioMemory, useScenario } from '@/lib/scenario';
import { controller } from '@/lib/sim/controller';
import { useStore } from '@/lib/store';
import { Canvas, FIT } from './canvas';
import { InsightCards } from './insight-cards';
import { Inspector } from './inspector';
import { MetricsDrawer } from './metrics-drawer';
import { Palette } from './palette';
import { ParticleLayer } from './particle-layer';
import { RunBar } from './run-bar';
import { ScenarioPanel } from './scenario-panel';
import { ScenarioPicker } from './scenario-picker';

const HINT_MS = 5000;

function Drawer({
  open,
  axis,
  size,
  className,
  children,
  onSettled,
}: {
  open: boolean;
  axis: 'width' | 'height';
  size: number;
  className: string;
  children: ReactNode;
  /** Called once the drawer has finished opening or closing. */
  onSettled?: () => void;
}) {
  return (
    <AnimatePresence initial={false} onExitComplete={onSettled}>
      {open && (
        <motion.div
          initial={{ [axis]: 0 }}
          animate={{ [axis]: size }}
          exit={{ [axis]: 0 }}
          transition={{ duration: 0.2 }}
          onAnimationComplete={onSettled}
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
      const { undo, redo, readOnly } = useStore.getState();
      if (readOnly) return;
      if (key === 'z') (e.shiftKey ? redo : undo)();
      else if (key === 'y') redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** The guide and insights sit above the inspector, and below it while something is selected. */
function SidePanel() {
  const readOnly = useStore((s) => s.readOnly);
  const selected = useStore(
    (s) => s.nodes.some((n) => n.selected) || s.edges.some((e) => e.selected),
  );
  return (
    <div className="flex h-full w-72 flex-col overflow-y-auto">
      <div className={`space-y-3 p-3 pb-0 empty:hidden ${selected ? 'order-2 pb-3' : ''}`}>
        {!readOnly && <ScenarioPanel />}
        <InsightCards />
      </div>
      {readOnly ? (
        <p className="p-3 text-xs text-neutral-500">
          Press Play to run this diagram. Fork it to change anything.
        </p>
      ) : (
        <Inspector />
      )}
    </div>
  );
}

/** `view` shows a shared diagram, already loaded into the store, without touching local work. */
export function Editor({ view }: { view?: ReactNode }) {
  return (
    <ReactFlowProvider>
      <Workspace view={view} />
    </ReactFlowProvider>
  );
}

function Workspace({ view }: { view?: ReactNode }) {
  const readOnly = view !== undefined;
  const { fitView } = useReactFlow();
  // The metrics drawer takes a good part of the height: bring the diagram back into view.
  const reframe = () => void fitView(FIT);
  const panels = useStore((s) => s.panels);
  const isEmpty = useStore((s) => s.nodes.length === 0);
  // localStorage only exists in the browser, so render nothing until it has been read.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    useStore.setState({ readOnly });
    if (readOnly) {
      setReady(true);
      return () => controller.dispose();
    }
    const stop = startAutosave(window.localStorage);
    const stopRuns = startRunRecorder(window.localStorage, () => useStore.getState().settings.seed);
    const stopScenario = startScenarioMemory(window.localStorage);
    // Links from the landing page: /sim?scenario=<id>. Undoable, so earlier work is kept.
    const params = new URLSearchParams(window.location.search);
    const asked = findScenario(params.get('scenario'));
    if (asked) {
      if (useScenario.getState().activeId !== asked.id || useStore.getState().nodes.length === 0) {
        useScenario.getState().open(asked.id);
      } else useScenario.getState().setPicker(false);
      params.delete('scenario');
      const query = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${query && `?${query}`}`);
    }
    setReady(true);
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      stop();
      stopRuns();
      stopScenario();
      controller.dispose();
    };
  }, [readOnly]);
  useUndoKeys();

  if (!ready) return null;
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-dvh flex-col">
        <RunBar view={view} />
        <div className="flex min-h-0 flex-1">
          <Drawer open={!readOnly && panels.palette} axis="width" size={192} className="border-r">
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
            <Drawer
              open={panels.metrics}
              onSettled={reframe}
              axis="height"
              size={280}
              className="border-t"
            >
              <MetricsDrawer />
            </Drawer>
          </div>
          <Drawer open={panels.inspector} axis="width" size={288} className="border-l">
            <SidePanel />
          </Drawer>
        </div>
      </div>
      {!readOnly && <ScenarioPicker />}
    </MotionConfig>
  );
}
