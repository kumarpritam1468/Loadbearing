import type { Snapshot } from '@sds/sim-engine';
import { create } from 'zustand';
import { toDiagram, type Graph } from '../diagram';
import { useStore } from '../store';
import { diffGraph } from './diff';
import type { Command, Report } from './protocol';

interface SimState {
  status: 'idle' | 'playing' | 'paused' | 'finished';
  timeMs: number;
  behind: boolean;
  /** The latest closed metrics window. */
  snapshot: Snapshot | null;
  /** Changes whenever a run is started or thrown away, so drawings of the old one are dropped. */
  run: number;
}

const idle = { status: 'idle', timeMs: 0, behind: false, snapshot: null } as const;

/** What the main thread knows about the run. The simulation itself lives in the worker. */
export const useSim = create<SimState>()(() => ({ ...idle, run: 0 }));

export type SimWorker = Pick<Worker, 'postMessage' | 'terminate'> & {
  onmessage: ((event: MessageEvent<Report>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
};

type HopListener = (hops: Float32Array, edgeIds: string[]) => void;

export function createController(spawn: () => SimWorker) {
  let worker: SimWorker | null = null;
  let generation = 0;
  let edgeIds: string[] = [];
  let unwatch: (() => void) | null = null;
  const hopListeners = new Set<HopListener>();

  const send = (command: Command) => worker?.postMessage(command);

  const stop = () => {
    unwatch?.();
    unwatch = null;
    send({ type: 'reset' });
    generation++;
    useSim.setState({ ...idle, run: generation });
  };

  const fail = (message: string) => {
    stop();
    useStore.getState().setHint(`The simulation stopped. ${message}`);
  };

  const receive = ({ data }: MessageEvent<Report>) => {
    if (data.generation !== generation) return;
    if (data.type === 'error') return fail(data.message);
    useSim.setState({
      status: data.status,
      timeMs: data.timeMs,
      behind: data.behind,
      ...(data.snapshot && { snapshot: data.snapshot }),
    });
    if (data.hops.length) for (const listen of hopListeners) listen(data.hops, edgeIds);
  };

  const ensureWorker = () => {
    if (worker) return;
    worker = spawn();
    worker.onmessage = receive;
    worker.onerror = (event) => {
      fail(event.message || 'The worker could not start.');
      worker?.terminate();
      worker = null;
    };
  };

  /** Why there is nothing to run, or null. */
  const blocker = (graph: Graph): string | null =>
    graph.nodes.some((n) => n.data.kind === 'client' && graph.edges.some((e) => e.source === n.id))
      ? null
      : 'Nothing to simulate yet: add a client and connect it to another box.';

  const start = (play: boolean) => {
    const graph = useStore.getState();
    const reason = blocker(graph);
    if (reason) {
      stop();
      return graph.setHint(reason);
    }
    const diagram = toDiagram(graph);
    ensureWorker();
    generation++;
    edgeIds = diagram.edges.map((e) => e.id);
    useSim.setState({ ...idle, status: play ? 'playing' : 'paused', run: generation });
    send({ type: 'init', generation, diagram, play });

    unwatch ??= useStore.subscribe((next, previous) => {
      const changes = diffGraph(previous, next);
      if (changes === 'restart') start(useSim.getState().status !== 'paused');
      else changes.forEach(send);
    });
  };

  return {
    play() {
      const { status } = useSim.getState();
      if (status === 'paused') send({ type: 'play' });
      else if (status !== 'playing') start(true);
    },
    pause() {
      if (useSim.getState().status === 'playing') send({ type: 'pause' });
    },
    reset: stop,
    onHops(listener: HopListener): () => void {
      hopListeners.add(listener);
      return () => void hopListeners.delete(listener);
    },
    dispose() {
      stop();
      worker?.terminate();
      worker = null;
    },
  };
}

export const controller = createController(
  () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }) as SimWorker,
);
