import { Simulation } from './engine.js';

/** 10k RPS through five hops, all requests taking the full path. */
const c = (value: number) => ({ type: 'constant' as const, value });
const svc = (id: string) => ({
  id,
  type: 'service' as const,
  params: { workers: 200, maxQueue: 1000, serviceTime: { type: 'exponential', mean: 5 } },
});
const ids = ['client', 'lb', 'api', 'worker', 'cache', 'db'];
const diagram = {
  schemaVersion: 1,
  nodes: [
    { id: 'client', type: 'client', params: { rps: 10_000 } },
    { id: 'lb', type: 'loadBalancer' },
    svc('api'),
    svc('worker'),
    { id: 'cache', type: 'cache', params: { hitRatio: 0 } },
    { id: 'db', type: 'database', params: { connections: 200, maxWaiting: 1000 } },
  ],
  edges: ids.slice(1).map((to, i) => ({ id: `e${i}`, from: ids[i], to, networkLatency: c(1) })),
};

const SIM_SECONDS = 30;
for (const recordHops of [false, true]) {
  const sim = new Simulation(diagram, { seed: 1, recordHops });
  const started = performance.now();
  // Advance in 66 ms steps and drain hops, as the browser worker will.
  for (let t = 66; t <= SIM_SECONDS * 1000; t += 66) {
    sim.advance(t);
    sim.drainHops();
  }
  const wall = (performance.now() - started) / 1000;
  const events = sim.eventsProcessed;
  console.log(
    `hops ${recordHops ? 'on ' : 'off'}: ${(events / 1e6).toFixed(2)}M events in ${wall.toFixed(2)}s ` +
      `= ${(events / wall / 1e6).toFixed(2)}M events/s, ${(SIM_SECONDS / wall).toFixed(1)}× real time`,
  );
}
