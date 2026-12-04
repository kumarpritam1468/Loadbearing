import type { NodeParams } from '@sds/shared';
import type { Rng } from '../rng.js';
import type { Attempt, Reply } from '../types.js';
import { SimNode, type Context, type Link } from './base.js';

export class LoadBalancerNode extends SimNode {
  readonly type = 'loadBalancer';
  private params!: NodeParams<'loadBalancer'>;
  private next = 0;

  constructor(id: string, ctx: Context, rng: Rng, params: NodeParams<'loadBalancer'>) {
    super(id, ctx, rng);
    this.configure(params);
  }

  configure(params: NodeParams<'loadBalancer'>): void {
    this.params = params;
  }

  protected handle(attempt: Attempt, reply: Reply): void {
    this.ctx.kernel.schedule(this.params.overheadMs, () => {
      const link = this.pick();
      if (!link) return reply('error');
      link.send(attempt, (outcome) => reply(outcome === 'ok' ? 'ok' : 'error'));
    });
  }

  private pick(): Link | undefined {
    const links = this.outputs;
    const n = links.length;
    if (n < 2) return links[0];
    const any = () => Math.floor(this.rng() * n);
    switch (this.params.policy) {
      case 'round-robin':
        return links[this.next++ % n];
      case 'random':
        return links[any()];
      case 'power-of-two': {
        const i = any();
        const j = (i + 1 + Math.floor(this.rng() * (n - 1))) % n; // always differs from i
        return links[j]!.outstanding < links[i]!.outstanding ? links[j] : links[i];
      }
      case 'least-connections': {
        // Start the scan at a rotating offset so ties don't all go to the first output.
        let best = links[this.next++ % n]!;
        for (const link of links) if (link.outstanding < best.outstanding) best = link;
        return best;
      }
    }
  }
}
