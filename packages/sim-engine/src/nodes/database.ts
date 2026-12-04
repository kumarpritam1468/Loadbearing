import type { NodeParams } from '@sds/shared';
import { Pool } from '../pool.js';
import type { Rng } from '../rng.js';
import { sampler } from '../sampler.js';
import type { Attempt, Reply } from '../types.js';
import { SimNode, type Context } from './base.js';

export class DatabaseNode extends SimNode {
  readonly type = 'database';
  private read!: () => number;
  private write!: () => number;
  private readRatio = 1;

  constructor(id: string, ctx: Context, rng: Rng, params: NodeParams<'database'>) {
    super(id, ctx, rng);
    this.pool = new Pool(
      0,
      0,
      () => ctx.kernel.now,
      () => this.touch(),
    );
    this.configure(params);
  }

  configure(p: NodeParams<'database'>): void {
    this.read = sampler(p.readLatency, this.rng);
    this.write = sampler(p.writeLatency, this.rng);
    this.readRatio = p.readRatio;
    this.pool!.resize(p.connections * p.replicas, p.maxWaiting * p.replicas);
  }

  protected handle(_attempt: Attempt, reply: Reply): void {
    const accepted = this.pool!.submit((release) => {
      const duration = this.rng() < this.readRatio ? this.read() : this.write();
      this.ctx.kernel.schedule(duration, () => {
        release();
        reply('ok');
      });
    });
    if (!accepted) reply('rejected');
  }
}
