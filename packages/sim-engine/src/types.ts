export type Outcome = 'ok' | 'rejected' | 'error';
export type Reply = (outcome: Outcome) => void;

/** One try at one request. Shared by every component the try passes through. */
export interface Attempt {
  /** Set when the client times out. Work already started carries on. */
  abandoned: boolean;
  retry: boolean;
}

/** One traversal of one edge, for the renderer to animate. */
export interface Hop {
  edgeId: string;
  tStart: number;
  tEnd: number;
  direction: 'request' | 'response';
  status: 'ok' | 'retry' | 'failed';
}
