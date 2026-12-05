import { SimHost } from './host';
import { TICK_MS, type Command, type Report } from './protocol';

// The DOM types describe a window; a worker's postMessage takes the transfer list this way.
const scope = self as unknown as {
  postMessage(message: Report, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<Command>) => void) | null;
};

const host = new SimHost((report, transfer = []) => scope.postMessage(report, transfer));
let last = performance.now();

scope.onmessage = ({ data }) => {
  // Don't count time spent paused towards the first tick.
  if (data.type === 'play' || data.type === 'init') last = performance.now();
  host.handle(data);
};

setInterval(() => {
  const now = performance.now();
  host.tick(now - last);
  last = now;
}, TICK_MS);
