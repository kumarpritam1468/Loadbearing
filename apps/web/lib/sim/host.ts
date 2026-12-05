import { Simulation, type Snapshot } from '@sds/sim-engine';
import { MAX_PARTICLES, MIN_TRAVEL_MS, type Command, type Report } from './protocol';
import { sampleHops } from './sample';

/** A longer gap than this (a stalled or sleeping tab) is not caught up. */
const MAX_WALL_MS = 200;
/** Computing time allowed per tick, so commands are still handled when the engine is behind. */
const BUDGET_MS = 50;
const SLICE_MS = 10;

/** Owns the simulation inside the worker. Has no timers, so it can be tested directly. */
export class SimHost {
  private sim?: Simulation;
  private edgeIndex = new Map<string, number>();
  private generation = 0;
  private playing = false;
  private speed = 1;
  private durationMs = 0;
  private windows: Snapshot[] = [];

  constructor(
    private readonly post: (report: Report, transfer?: Transferable[]) => void,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  handle(command: Command): void {
    try {
      this.apply(command);
    } catch (error) {
      this.fail(error);
    }
  }

  /** Advance by the wall-clock time since the previous tick. */
  tick(elapsedMs: number): void {
    const sim = this.sim;
    if (!sim || !this.playing) return;
    try {
      const wallMs = Math.min(elapsedMs, MAX_WALL_MS);
      const fromMs = sim.timeMs;
      const target = Math.min(this.durationMs, fromMs + wallMs * this.speed);
      const started = this.clock();
      let now = fromMs;
      while (now < target && this.clock() - started < BUDGET_MS) {
        now = Math.min(target, now + SLICE_MS);
        sim.advance(now);
      }
      if (sim.timeMs >= this.durationMs) this.playing = false;
      this.report(now < target, fromMs, wallMs);
    } catch (error) {
      this.fail(error);
    }
  }

  private apply(command: Command): void {
    switch (command.type) {
      case 'init': {
        this.sim = undefined;
        this.generation = command.generation;
        const { diagram } = command;
        this.windows = [];
        this.sim = new Simulation(diagram, {
          onWindow: (snapshot) => this.windows.push(snapshot),
        });
        this.edgeIndex = new Map(diagram.edges.map((e, i) => [e.id, i]));
        this.speed = diagram.settings.speed;
        this.durationMs = diagram.settings.durationMs;
        this.playing = command.play;
        this.report(false);
        break;
      }
      case 'play':
      case 'pause':
        if (!this.sim) return;
        this.playing = command.type === 'play' && this.sim.timeMs < this.durationMs;
        this.report(false);
        break;
      case 'reset':
        this.sim = undefined;
        this.playing = false;
        break;
      case 'settings':
        this.speed = command.speed;
        this.durationMs = command.durationMs;
        break;
      case 'patch':
        this.sim?.applyPatch(command.patch);
        break;
    }
  }

  private report(behind: boolean, fromMs = this.sim!.timeMs, wallMs = 0): void {
    const sim = this.sim!;
    const hops = sampleHops(sim.drainHops(), this.edgeIndex, {
      fromMs,
      spanMs: sim.timeMs - fromMs,
      wallMs,
      budget: Math.ceil((MAX_PARTICLES * wallMs) / MIN_TRAVEL_MS),
    });
    const windows = this.windows;
    this.windows = [];
    this.post(
      {
        type: 'frame',
        generation: this.generation,
        timeMs: sim.timeMs,
        status: sim.timeMs >= this.durationMs ? 'finished' : this.playing ? 'playing' : 'paused',
        behind,
        windows,
        ...(windows.length && { summary: sim.getSummary() }),
        hops,
      },
      [hops.buffer],
    );
  }

  private fail(error: unknown): void {
    this.playing = false;
    this.sim = undefined;
    const message = error instanceof Error ? error.message : String(error);
    this.post({ type: 'error', generation: this.generation, message });
  }
}
