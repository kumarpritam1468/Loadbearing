import type { NodeParams } from '@sds/shared';
import type { Rng } from '../rng.js';
import { sampler } from '../sampler.js';
import type { Attempt, Reply } from '../types.js';
import { SimNode, type Context } from './base.js';

export class CacheNode extends SimNode {
  readonly type = 'cache';
  private params!: NodeParams<'cache'>;
  private hitLatency!: () => number;
  private second = -1;
  private usedThisSecond = 0;

  constructor(id: string, ctx: Context, rng: Rng, params: NodeParams<'cache'>) {
    super(id, ctx, rng);
    this.configure(params);
  }

  configure(params: NodeParams<'cache'>): void {
    this.params = params;
    this.hitLatency = sampler(params.hitLatency, this.rng);
  }

  /** Operations per second limit, if one was set. */
  get opsLimit(): number | undefined {
    return this.params.capacity;
  }

  protected handle(attempt: Attempt, reply: Reply): void {
    if (this.params.capacity !== undefined) {
      const second = Math.floor(this.ctx.kernel.now / 1000);
      if (second !== this.second) {
        this.second = second;
        this.usedThisSecond = 0;
      }
      if (++this.usedThisSecond > this.params.capacity) return reply('rejected');
    }
    this.ctx.kernel.schedule(this.hitLatency(), () => {
      const hit = this.rng() < this.params.hitRatio;
      if (hit || !this.outputs.length) return reply('ok');
      this.callAll(attempt, reply);
    });
  }
}
