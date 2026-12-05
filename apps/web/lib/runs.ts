import type { Snapshot, Summary } from '@sds/sim-engine';
import { create } from 'zustand';
import { useSim } from './sim/controller';

export const RUNS_KEY = 'sds:runs';
const MAX_RUNS = 8;
const MAX_POINTS = 600;

/** One metrics window, as charted. */
export interface Point {
  /** Seconds of simulated time. */
  t: number;
  throughput: number;
  goodput: number;
  errorPct: number;
  /** null when nothing succeeded in the window. */
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

export interface RunRecord {
  id: string;
  name: string;
  seed: number;
  /** Simulated time reached. */
  timeMs: number;
  /** Parameters were changed during the run. */
  edited: boolean;
  /** Totals after warm-up. */
  summary: Summary;
  series: Point[];
}

export function toPoint({ timeMs, global: g }: Snapshot): Point {
  const latency = (value: number) => (value > 0 ? value : null);
  return {
    t: timeMs / 1000,
    throughput: g.throughput,
    goodput: g.goodput,
    errorPct: g.errorRate * 100,
    p50: latency(g.p50),
    p95: latency(g.p95),
    p99: latency(g.p99),
  };
}

/** Keep long runs small enough for localStorage by taking every n-th window. */
function thin(history: Snapshot[]): Point[] {
  const step = Math.ceil(history.length / MAX_POINTS);
  return history.filter((_, i) => (history.length - 1 - i) % step === 0).map(toPoint);
}

interface Runs {
  runs: RunRecord[];
  add(record: Omit<RunRecord, 'name'>): void;
  remove(id: string): void;
}

export const useRuns = create<Runs>()((set) => ({
  runs: [],
  add: (record) =>
    set(({ runs }) => {
      // Saving the same run again replaces it and keeps its name.
      const existing = runs.find((r) => r.id === record.id);
      const next = Math.max(0, ...runs.map((r) => Number(r.name.split(' ')[1]) || 0)) + 1;
      const saved = { ...record, name: existing?.name ?? `Run ${next}` };
      return {
        runs: existing
          ? runs.map((r) => (r.id === record.id ? saved : r))
          : [...runs, saved].slice(-MAX_RUNS),
      };
    }),
  remove: (id) => set(({ runs }) => ({ runs: runs.filter((r) => r.id !== id) })),
}));

const session = Date.now().toString(36);

/** Record the run on screen. Does nothing until a metrics window has closed. */
export function saveCurrentRun(seed: number): void {
  const { run, timeMs, edited, summary, history } = useSim.getState();
  if (!summary || !history.length) return;
  useRuns
    .getState()
    .add({ id: `${session}-${run}`, seed, timeMs, edited, summary, series: thin(history) });
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Restore saved runs, keep them saved, and record every run that finishes. */
export function startRunRecorder(storage: Storage, seed: () => number): () => void {
  try {
    const saved: unknown = JSON.parse(storage.getItem(RUNS_KEY) ?? '[]');
    if (Array.isArray(saved)) {
      useRuns.setState({
        runs: saved.filter((r) => r?.summary?.global && Array.isArray(r.series)),
      });
    }
  } catch {
    // Saved runs are disposable; start without them.
  }
  const unsave = useRuns.subscribe(({ runs }) => {
    try {
      storage.setItem(RUNS_KEY, JSON.stringify(runs));
    } catch {
      // Storage is full: the runs stay available until the page is closed.
    }
  });
  const unwatch = useSim.subscribe((s, before) => {
    if (s.status === 'finished' && before.status !== 'finished') saveCurrentRun(seed());
  });
  return () => {
    unsave();
    unwatch();
  };
}
