import { HOP_STRIDE, MAX_PARTICLES } from './protocol';

/** Live particles in parallel typed arrays: nothing is allocated while animating. */
export class ParticlePool {
  count = 0;
  readonly edge: Uint16Array;
  readonly start: Float64Array;
  readonly travel: Float32Array;
  readonly flags: Uint8Array;

  constructor(readonly capacity = MAX_PARTICLES) {
    this.edge = new Uint16Array(capacity);
    this.start = new Float64Array(capacity);
    this.travel = new Float32Array(capacity);
    this.flags = new Uint8Array(capacity);
  }

  /** Add one tick's hops; `now` is the particle clock. Extra hops are dropped when full. */
  add(hops: Float32Array, now: number): void {
    for (let i = 0; i < hops.length && this.count < this.capacity; i += HOP_STRIDE) {
      const n = this.count++;
      this.edge[n] = hops[i]!;
      this.start[n] = now + hops[i + 1]!;
      this.travel[n] = hops[i + 2]!;
      this.flags[n] = hops[i + 3]!;
    }
  }

  /** Remove arrived particles by moving the last one into the gap. */
  expire(now: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      if (now < this.start[i]! + this.travel[i]!) continue;
      const last = --this.count;
      this.edge[i] = this.edge[last]!;
      this.start[i] = this.start[last]!;
      this.travel[i] = this.travel[last]!;
      this.flags[i] = this.flags[last]!;
    }
  }

  clear(): void {
    this.count = 0;
  }
}
