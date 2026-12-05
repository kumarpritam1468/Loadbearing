import type { Diagram } from '@sds/shared';
import type { Patch, Snapshot, Summary } from '@sds/sim-engine';

/** How often the worker advances the clock and reports back. */
export const TICK_MS = 1000 / 15;
/** Most particles alive on screen at once. */
export const MAX_PARTICLES = 3000;
/**
 * Shortest time a particle takes to cross an edge on screen. A real hop is often about 1 ms,
 * which nobody could see.
 */
export const MIN_TRAVEL_MS = 450;

/** Each hop is this many numbers: edge index, start offset, travel time, flags. */
export const HOP_STRIDE = 4;
/** Flags are `status * 2 + (response ? 1 : 0)`. */
export const HOP_STATUS = { ok: 0, retry: 1, failed: 2 } as const;

export type Command =
  | { type: 'init'; generation: number; diagram: Diagram; play: boolean }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'reset' }
  | { type: 'settings'; speed: number; durationMs: number }
  | { type: 'patch'; patch: Patch };

export interface Frame {
  type: 'frame';
  /** Which `init` this belongs to, so late messages from an old run can be ignored. */
  generation: number;
  timeMs: number;
  status: 'playing' | 'paused' | 'finished';
  /** The engine could not keep up with the requested speed during this tick. */
  behind: boolean;
  /** Metrics windows closed since the last frame, oldest first. Usually none or one. */
  windows: Snapshot[];
  /** Totals after warm-up; present when `windows` is not empty. */
  summary?: Summary;
  /** Sampled hops, `HOP_STRIDE` numbers each. Offsets and travel times are wall-clock ms. */
  hops: Float32Array<ArrayBuffer>;
}

export type Report = Frame | { type: 'error'; generation: number; message: string };
