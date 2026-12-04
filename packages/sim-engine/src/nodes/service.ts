import type { NodeParams } from '@sds/shared';
import { Pool } from '../pool.js';
import { sampler } from '../sampler.js';
import type { Attempt, Reply } from '../types.js';
import { SimNode, type Context } from './base.js';
import type { Rng } from '../rng.js';

export class ServiceNode extends SimNode {
  readonly type = 'service';
  private serviceTime!: () => number;

  constructor(id: string, ctx: Context, rng: Rng, params: NodeParams<'service'>) {
    super(id, ctx, rng);
    this.pool = new Pool(
      0,
      0,
      () => ctx.kernel.now,
      () => this.touch(),
    );
    this.configure(params);
  }

  configure(p: NodeParams<'service'>): void {
    this.serviceTime = sampler(p.serviceTime, this.rng);
    // Replicas share one queue: a simplification that ignores uneven balancing between them.
    this.pool!.resize(p.workers * p.replicas, p.maxQueue * p.replicas);
  }

  protected handle(attempt: Attempt, reply: Reply): void {
    const accepted = this.pool!.submit((release) => {
      this.ctx.kernel.schedule(this.serviceTime(), () => {
        // The worker stays held while downstream calls are outstanding.
        this.callAll(attempt, (outcome) => {
          release();
          reply(outcome);
        });
      });
    });
    if (!accepted) reply('rejected');
  }
}
