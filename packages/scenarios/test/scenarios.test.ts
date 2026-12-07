import { Simulation } from '@sds/sim-engine';
import type { Diagram } from '@sds/shared';
import { describe, expect, it } from 'vitest';
import { changedLocks, evaluateGoals, SCENARIOS, type Scenario } from '../src/index.js';
import { solve } from './solutions.js';

/** These simulate a minute at up to 10,000 RPS; CI runners are far slower than a laptop. */
const SIMULATION_TIMEOUT_MS = 60_000;

function run(scenario: Scenario, diagram: Diagram, seed?: number) {
  const sim = new Simulation(diagram, { recordHops: false, seed });
  sim.advance(diagram.settings.durationMs);
  return evaluateGoals(scenario, { summary: sim.getSummary(), snapshot: sim.getSnapshot() });
}

const show = (results: ReturnType<typeof run>) =>
  results.map((r) => `${r.passed ? 'pass' : 'FAIL'} ${r.label}: ${r.actual}`).join('\n  ');

describe.each(SCENARIOS)('$id', (scenario) => {
  const fixed = solve(scenario.id, scenario.diagram);

  // Several seeds, so a pass or fail does not hang on one lucky run.
  it.each([42, 1, 7])(
    'fails as shipped and passes once fixed (seed %i)',
    (seed) => {
      const before = run(scenario, scenario.diagram, seed);
      const after = run(scenario, fixed, seed);
      if (seed === 42)
        console.log(`${scenario.id}\n  ${show(before)}\n  -- fixed --\n  ${show(after)}`);
      expect(
        before.some((r) => !r.passed),
        show(before),
      ).toBe(true);
      expect(
        after.every((r) => r.passed),
        show(after),
      ).toBe(true);
    },
    SIMULATION_TIMEOUT_MS,
  );

  it('is solved without touching a locked parameter', () => {
    expect(changedLocks(scenario, scenario.diagram)).toEqual([]);
    expect(changedLocks(scenario, fixed)).toEqual([]);
  });
});
