import { trafficMultiplier, type NodeParams } from '@sds/shared';
import type { SimEvent } from '../kernel.js';
import type { Rng } from '../rng.js';
import { exponential } from '../sampler.js';
import type { Attempt, Reply } from '../types.js';
import { SimNode, type Context } from './base.js';

/**
 * Open-loop traffic source: Poisson arrivals that don't wait for earlier requests.
 * Its counters describe whole requests: arrivals = generated, completions = finished
 * (including failures), errors = finally failed, latency = end to end for successes.
 */
export class ClientNode extends SimNode {
  readonly type = 'client';
  private params!: NodeParams<'client'>;
  private nextArrival?: SimEvent;
  private started = false;

  constructor(id: string, ctx: Context, rng: Rng, params: NodeParams<'client'>) {
    super(id, ctx, rng);
    this.configure(params);
  }

  configure(params: NodeParams<'client'>): void {
    const rateChanged =
      params.rps !== this.params?.rps ||
      JSON.stringify(params.profile) !== JSON.stringify(this.params.profile);
    this.params = params;
    // Poisson arrivals are memoryless, so redrawing the next gap is statistically fine.
    if (this.started && rateChanged) this.scheduleArrival();
  }

  /** Call once the outputs are connected. */
  start(): void {
    this.started = true;
    this.scheduleArrival();
  }

  protected handle(_attempt: Attempt, reply: Reply): void {
    reply('error'); // a client has no inputs
  }

  private scheduleArrival(): void {
    if (this.nextArrival) this.ctx.kernel.cancel(this.nextArrival);
    this.nextArrival = undefined;
    const { rps, profile } = this.params;
    const peak = rps * (profile.type === 'steady' ? 1 : Math.max(1, profile.multiplier));
    if (peak <= 0 || !this.outputs.length) return;
    // Time-varying Poisson by thinning: draw at the peak rate, then keep rate(t) / peak of them.
    const gap = exponential(1000 / peak, this.rng);
    this.nextArrival = this.ctx.kernel.schedule(gap, () => {
      this.scheduleArrival();
      const rate = rps * trafficMultiplier(profile, this.ctx.kernel.now);
      if (rate < peak && this.rng() * peak >= rate) return;
      this.touch();
      this.inFlight++;
      this.window.arrivals++;
      this.attempt(this.ctx.kernel.now, 0);
    });
  }

  private attempt(createdAt: number, tries: number): void {
    const { kernel } = this.ctx;
    const attempt: Attempt = { abandoned: false, retry: tries > 0 };
    let settled = false;
    const timer = kernel.schedule(this.params.timeoutMs, () => {
      settled = true;
      attempt.abandoned = true;
      this.window.timeouts++;
      this.retryOrFail(createdAt, tries);
    });
    this.outputs[0]!.send(attempt, (outcome) => {
      if (settled) return; // the answer arrived after we gave up
      settled = true;
      kernel.cancel(timer);
      if (outcome !== 'ok') return this.retryOrFail(createdAt, tries);
      this.finish();
      this.window.latency.record(kernel.now - createdAt);
    });
  }

  private retryOrFail(createdAt: number, tries: number): void {
    const { maxRetries, baseBackoffMs, maxBackoffMs, jitter } = this.params.retry;
    if (tries >= maxRetries) {
      this.finish();
      this.window.errors++;
      return;
    }
    this.window.retries++;
    const ceiling = Math.min(maxBackoffMs, baseBackoffMs * 2 ** tries);
    const delay = jitter === 'full' ? this.rng() * ceiling : ceiling;
    this.ctx.kernel.schedule(delay, () => this.attempt(createdAt, tries + 1));
  }

  private finish(): void {
    this.touch();
    this.inFlight--;
    this.window.completions++;
  }
}
