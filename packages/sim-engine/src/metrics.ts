import { Histogram } from './histogram.js';

/** Counters for one component over some period. */
export class Counters {
  arrivals = 0;
  completions = 0;
  /** Turned away here because a queue or capacity limit was full. */
  rejections = 0;
  /** Failed because something downstream failed. */
  errors = 0;
  timeouts = 0;
  retries = 0;
  /** Finished work for a request the client had already given up on. */
  wasted = 0;
  latency = new Histogram();

  // Time integrals, used for time-weighted averages.
  busyArea = 0;
  capacityArea = 0;
  queueArea = 0;
  inFlightArea = 0;
  durationMs = 0;

  merge(o: Counters): void {
    this.arrivals += o.arrivals;
    this.completions += o.completions;
    this.rejections += o.rejections;
    this.errors += o.errors;
    this.timeouts += o.timeouts;
    this.retries += o.retries;
    this.wasted += o.wasted;
    this.latency.merge(o.latency);
    this.busyArea += o.busyArea;
    this.capacityArea += o.capacityArea;
    this.queueArea += o.queueArea;
    this.inFlightArea += o.inFlightArea;
    this.durationMs += o.durationMs;
  }
}

export interface Stats {
  arrivals: number;
  completions: number;
  rejections: number;
  errors: number;
  timeouts: number;
  retries: number;
  wasted: number;
  /** Completions per second. */
  throughput: number;
  /** 0..1 share of worker (or capacity) time that was busy. */
  utilisation: number;
  avgQueue: number;
  avgInFlight: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
}

export function toStats(c: Counters): Stats {
  const per = (area: number) => (c.durationMs ? area / c.durationMs : 0);
  return {
    arrivals: c.arrivals,
    completions: c.completions,
    rejections: c.rejections,
    errors: c.errors,
    timeouts: c.timeouts,
    retries: c.retries,
    wasted: c.wasted,
    throughput: c.durationMs ? (c.completions * 1000) / c.durationMs : 0,
    utilisation: c.capacityArea ? Math.min(1, c.busyArea / c.capacityArea) : 0,
    avgQueue: per(c.queueArea),
    avgInFlight: per(c.inFlightArea),
    mean: c.latency.mean,
    p50: c.latency.percentile(0.5),
    p95: c.latency.percentile(0.95),
    p99: c.latency.percentile(0.99),
  };
}
