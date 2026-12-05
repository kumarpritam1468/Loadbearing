import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Simulation } from './engine.js';

const USAGE =
  'Usage: pnpm sim:run <diagram.json> [--duration 60s] [--seed 42] [--warmup 5s] [--json]';

function ms(text: string): number {
  const m = /^(\d+(?:\.\d+)?)(ms|s|m)?$/.exec(text);
  if (!m) throw new Error(`Bad duration "${text}" (try 500ms, 60s or 5m)`);
  return Number(m[1]) * { ms: 1, s: 1000, m: 60_000 }[(m[2] ?? 'ms') as 'ms' | 's' | 'm'];
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      duration: { type: 'string' },
      seed: { type: 'string' },
      warmup: { type: 'string' },
      json: { type: 'boolean' },
    },
  });
  const [file] = positionals;
  if (!file) throw new Error(USAGE);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  const input = json.diagram ?? json; // a scenario file wraps its diagram
  if (values.warmup) input.settings = { ...input.settings, warmupMs: ms(values.warmup) };
  const seed = values.seed === undefined ? undefined : Number(values.seed);
  if (seed !== undefined && !Number.isInteger(seed)) throw new Error('--seed must be an integer');

  const sim = new Simulation(input, { seed, recordHops: false });
  const duration = values.duration ? ms(values.duration) : (input.settings?.durationMs ?? 60_000);
  sim.advance(duration);
  const summary = sim.getSummary();
  if (values.json) return console.log(JSON.stringify(summary, null, 2));
  if (!summary.durationMs) throw new Error('Nothing measured: duration must exceed the warm-up');

  const f = (n: number, digits = 1) => n.toFixed(digits);
  console.table(
    Object.fromEntries(
      Object.entries(summary.nodes).map(([id, n]) => [
        id,
        {
          type: n.type,
          'done/s': Number(f(n.throughput)),
          'util %': n.type === 'client' ? '-' : f(n.utilisation * 100),
          queue: Number(f(n.avgQueue)),
          'p50 ms': Number(f(n.p50)),
          'p95 ms': Number(f(n.p95)),
          'p99 ms': Number(f(n.p99)),
          rejected: n.rejections,
          timeouts: n.timeouts,
          wasted: n.wasted,
        },
      ]),
    ),
  );
  const g = summary.global;
  console.log(
    `Measured ${f(summary.durationMs / 1000, 0)}s after warm-up | throughput ${f(g.throughput)}/s | ` +
      `goodput ${f(g.goodput)}/s | errors ${f(g.errorRate * 100, 2)}% | ` +
      `p50 ${f(g.p50)}ms p95 ${f(g.p95)}ms p99 ${f(g.p99)}ms`,
  );
  console.log(`Bottleneck: ${summary.bottleneck ?? 'none'}`);
}

try {
  main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
