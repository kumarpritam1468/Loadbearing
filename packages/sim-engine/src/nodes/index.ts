import type { DiagramNode } from '@sds/shared';
import type { Rng } from '../rng.js';
import type { Context, SimNode } from './base.js';
import { CacheNode } from './cache.js';
import { ClientNode } from './client.js';
import { DatabaseNode } from './database.js';
import { LoadBalancerNode } from './load-balancer.js';
import { QueueNode } from './queue.js';
import { ServiceNode } from './service.js';

export function createNode(node: DiagramNode, ctx: Context, rng: Rng): SimNode {
  switch (node.type) {
    case 'client':
      return new ClientNode(node.id, ctx, rng, node.params);
    case 'loadBalancer':
      return new LoadBalancerNode(node.id, ctx, rng, node.params);
    case 'service':
      return new ServiceNode(node.id, ctx, rng, node.params);
    case 'cache':
      return new CacheNode(node.id, ctx, rng, node.params);
    case 'queue':
      return new QueueNode(node.id, ctx, rng, node.params);
    case 'database':
      return new DatabaseNode(node.id, ctx, rng, node.params);
  }
}
