import type { NodeParams } from '@sds/shared';
import { Pool } from '../pool.js';
import type { Rng } from '../rng.js';
import { sampler } from '../sampler.js';
import type { Attempt, Reply } from '../types.js';
import { SimNode, type Context } from './base.js';

/** Asynchronous broker: the producer is acknowledged at once, consumers work in the background. */
export class QueueNode extends SimNode {
  readonly type = 'queue';
  private serviceTime!: () => number;
  private ackLatencyMs = 0;

  constructor(id: string, ctx: Context, rng: Rng, params: NodeParams<'queue'>) {
    super(id, ctx, rng);
    this.pool = new Pool(
      0,
      0,
      () => ctx.kernel.now,
      () => this.touch(),
    );
    this.configure(params);
  }

  configure(p: NodeParams<'queue'>): void {
    this.serviceTime = sampler(p.serviceTime, this.rng);
    this.ackLatencyMs = p.ackLatencyMs;
    this.pool!.resize(p.consumers, p.maxDepth);
  }

  /** How long the oldest waiting message has been queued. */
  get lagMs(): number {
    return this.pool!.oldestWaitMs;
  }

  protected handle(_attempt: Attempt, reply: Reply): void {
    const accepted = this.pool!.submit((release) => {
      this.ctx.kernel.schedule(this.serviceTime(), () => {
        // Nobody is waiting on a message, so it has its own attempt. No redelivery on failure.
        this.callAll({ abandoned: false, retry: false }, (outcome) => {
          if (outcome !== 'ok') this.window.errors++;
          release();
        });
      });
    });
    if (!accepted) return reply('rejected');
    this.ctx.kernel.schedule(this.ackLatencyMs, () => reply('ok'));
  }
}
