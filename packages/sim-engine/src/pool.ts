import { Fifo } from './fifo.js';

export type Job = (release: () => void) => void;

/** `capacity` workers (threads, connections, consumers) with a bounded FIFO waiting line. */
export class Pool {
  busy = 0;
  private readonly waiting = new Fifo<{ job: Job; since: number }>();

  constructor(
    public capacity: number,
    public maxQueue: number,
    private readonly now: () => number,
    /** Called before busy, queue or capacity change, so time integrals stay exact. */
    private readonly beforeChange: () => void,
  ) {}

  get queued(): number {
    return this.waiting.length;
  }

  get oldestWaitMs(): number {
    const head = this.waiting.peek();
    return head ? this.now() - head.since : 0;
  }

  /** Returns false when every worker is busy and the waiting line is full. */
  submit(job: Job): boolean {
    if (this.busy < this.capacity) {
      this.beforeChange();
      this.busy++;
      job(this.release);
      return true;
    }
    if (this.waiting.length >= this.maxQueue) return false;
    this.beforeChange();
    this.waiting.push({ job, since: this.now() });
    return true;
  }

  resize(capacity: number, maxQueue: number): void {
    this.beforeChange();
    this.capacity = capacity;
    this.maxQueue = maxQueue; // already-queued work is kept even if the limit shrinks
    this.drain();
  }

  private release = (): void => {
    this.beforeChange();
    this.busy--;
    this.drain();
  };

  private drain(): void {
    while (this.busy < this.capacity && this.waiting.length) {
      this.busy++;
      this.waiting.shift()!.job(this.release);
    }
  }
}
