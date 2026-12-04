import type { DiagramNode, NodeType } from '@sds/shared';
import type { Kernel } from '../kernel.js';
import { Counters } from '../metrics.js';
import type { Pool } from '../pool.js';
import type { Rng } from '../rng.js';
import { sampler } from '../sampler.js';
import type { Attempt, Hop, Outcome, Reply } from '../types.js';

export interface Context {
  kernel: Kernel;
  emit(hop: Hop): void;
}

export class Link {
  /** Requests sent down this edge that have not come back yet. */
  outstanding = 0;
  latency: () => number;

  constructor(
    readonly id: string,
    readonly target: SimNode,
    distribution: Parameters<typeof sampler>[0],
    readonly rng: Rng,
    private readonly ctx: Context,
  ) {
    this.latency = sampler(distribution, rng);
  }

  /** Request travels to the target; the response travels back along the same edge. */
  send(attempt: Attempt, done: Reply): void {
    const { kernel } = this.ctx;
    this.outstanding++;
    const there = this.latency();
    this.hop('request', there, attempt.retry ? 'retry' : 'ok');
    kernel.schedule(there, () =>
      this.target.receive(attempt, (outcome) => {
        const back = this.latency();
        this.hop('response', back, outcome === 'ok' ? 'ok' : 'failed');
        kernel.schedule(back, () => {
          this.outstanding--;
          done(outcome);
        });
      }),
    );
  }

  private hop(direction: Hop['direction'], duration: number, status: Hop['status']): void {
    const now = this.ctx.kernel.now;
    this.ctx.emit({ edgeId: this.id, tStart: now, tEnd: now + duration, direction, status });
  }
}

export abstract class SimNode {
  abstract readonly type: NodeType;
  readonly outputs: Link[] = [];
  /** Counters for the current metrics window. */
  window = new Counters();
  protected inFlight = 0;
  protected pool?: Pool;
  private touchedAt = 0;

  constructor(
    readonly id: string,
    protected readonly ctx: Context,
    protected readonly rng: Rng,
  ) {
    this.touchedAt = ctx.kernel.now;
  }

  /** Apply new parameters, live. */
  abstract configure(params: DiagramNode['params']): void;

  protected abstract handle(attempt: Attempt, reply: Reply): void;

  receive(attempt: Attempt, reply: Reply): void {
    const arrivedAt = this.ctx.kernel.now;
    this.touch();
    this.inFlight++;
    this.window.arrivals++;
    this.handle(attempt, (outcome: Outcome) => {
      this.touch();
      this.inFlight--;
      this.window.completions++;
      if (outcome === 'rejected') this.window.rejections++;
      else if (outcome === 'error') this.window.errors++;
      else this.window.latency.record(this.ctx.kernel.now - arrivedAt);
      if (attempt.abandoned) this.window.wasted++;
      reply(outcome);
    });
  }

  /** Add the time since the last change to the integrals. */
  touch(): void {
    const now = this.ctx.kernel.now;
    const dt = now - this.touchedAt;
    if (dt <= 0) return;
    const w = this.window;
    w.durationMs += dt;
    w.inFlightArea += this.inFlight * dt;
    if (this.pool) {
      w.busyArea += Math.min(this.pool.busy, this.pool.capacity) * dt;
      w.capacityArea += this.pool.capacity * dt;
      w.queueArea += this.pool.queued * dt;
    }
    this.touchedAt = now;
  }

  get queueDepth(): number {
    return this.pool?.queued ?? 0;
  }

  /** Number of parallel workers, 0 if the component has none. */
  get capacity(): number {
    return this.pool?.capacity ?? 0;
  }

  /** Call each output in turn, stopping at the first failure. */
  protected callAll(attempt: Attempt, done: Reply, index = 0): void {
    const link = this.outputs[index];
    if (!link) return done('ok');
    link.send(attempt, (outcome) =>
      outcome === 'ok' ? this.callAll(attempt, done, index + 1) : done('error'),
    );
  }
}
