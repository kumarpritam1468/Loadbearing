const MIN = 0.01; // ms
const GROWTH = 1.05;
const LOG_GROWTH = Math.log(GROWTH);
const BUCKETS = Math.ceil(Math.log(1e9) / LOG_GROWTH) + 1; // up to about 1e7 ms

/** Log-bucketed latency histogram: fixed memory, mergeable, about ±2.5% on percentiles. */
export class Histogram {
  count = 0;
  sum = 0;
  private readonly buckets = new Uint32Array(BUCKETS);

  static bucketOf(value: number): number {
    if (value <= MIN) return 0;
    return Math.min(BUCKETS - 1, 1 + Math.floor(Math.log(value / MIN) / LOG_GROWTH));
  }

  record(value: number): void {
    this.count++;
    this.sum += value;
    this.buckets[Histogram.bucketOf(value)]!++;
  }

  merge(other: Histogram): void {
    this.count += other.count;
    this.sum += other.sum;
    for (let i = 0; i < BUCKETS; i++) this.buckets[i]! += other.buckets[i]!;
  }

  get mean(): number {
    return this.count ? this.sum / this.count : 0;
  }

  /** Nearest-rank percentile (q in 0..1); 0 when empty. */
  percentile(q: number): number {
    if (!this.count) return 0;
    const rank = Math.max(1, Math.ceil(q * this.count));
    let seen = 0;
    let i = 0;
    for (; i < BUCKETS - 1; i++) {
      seen += this.buckets[i]!;
      if (seen >= rank) break;
    }
    // Geometric middle of the bucket.
    return i === 0 ? MIN : MIN * GROWTH ** (i - 0.5);
  }
}
