import { EventHeap, type Timed } from './heap.js';

export interface SimEvent extends Timed {
  /** null once cancelled; the heap entry is skipped when it is popped. */
  run: (() => void) | null;
}

/** Simulated clock plus event queue. Knows nothing about requests or nodes. */
export class Kernel {
  now = 0;
  processed = 0;
  private seq = 0;
  private readonly heap = new EventHeap<SimEvent>();

  at(time: number, run: () => void): SimEvent {
    const event = { time: Math.max(time, this.now), seq: this.seq++, run };
    this.heap.push(event);
    return event;
  }

  schedule(delay: number, run: () => void): SimEvent {
    return this.at(this.now + delay, run);
  }

  cancel(event: SimEvent): void {
    event.run = null;
  }

  runUntil(time: number): void {
    for (let next = this.heap.peek(); next && next.time <= time; next = this.heap.peek()) {
      this.heap.pop();
      if (!next.run) continue;
      this.now = next.time;
      this.processed++;
      next.run();
    }
    if (time > this.now) this.now = time;
  }
}
