'use client';

import { describeGoal } from '@sds/scenarios';
import { useMemo } from 'react';
import { toDiagram } from '@/lib/diagram';
import { findScenario, judge, useScenario } from '@/lib/scenario';
import { useSim } from '@/lib/sim/controller';
import { useStore } from '@/lib/store';

const BADGE = {
  passed: 'border-emerald-600 text-emerald-300',
  failed: 'border-red-600 text-red-300',
  invalid: 'border-amber-600 text-amber-200',
  waiting: 'border-neutral-700 text-neutral-400',
};

const button = 'rounded border border-neutral-700 px-2 py-1 text-xs hover:border-neutral-500';

export function ScenarioPanel() {
  const scenario = findScenario(useScenario((s) => s.activeId));
  const hintsShown = useScenario((s) => s.hintsShown);
  const { showHint, open, exit } = useScenario.getState();
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const settings = useStore((s) => s.settings);
  const status = useSim((s) => s.status);
  const edited = useSim((s) => s.edited);
  const summary = useSim((s) => s.summary);
  const snapshot = useSim((s) => s.snapshot);
  const diagram = useMemo(() => toDiagram({ nodes, edges, settings }), [nodes, edges, settings]);
  if (!scenario) return null;
  const verdict = judge(scenario, diagram, { status, edited, summary, snapshot });

  return (
    <section className="space-y-2 border-b border-neutral-800 pb-3" aria-label="Scenario">
      <h2 className="text-sm font-semibold">{scenario.title}</h2>
      <p className="text-xs text-neutral-400">{scenario.intro}</p>
      <ul className="space-y-1 text-xs">
        {scenario.goals.map((goal, i) => {
          const result = verdict.results[i];
          return (
            <li key={i} className="flex gap-1.5">
              <span
                aria-label={result ? (result.passed ? 'met' : 'not met') : 'not checked'}
                className={
                  result
                    ? result.passed
                      ? 'text-emerald-400'
                      : 'text-red-400'
                    : 'text-neutral-600'
                }
              >
                {result ? (result.passed ? '✓' : '✗') : '○'}
              </span>
              <span>
                {describeGoal(goal, scenario.diagram)}
                {result && <span className="text-neutral-500"> · got {result.actual}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p role="status" className={`rounded border px-2 py-1 text-xs ${BADGE[verdict.state]}`}>
        {verdict.message}
      </p>
      {scenario.hints.slice(0, hintsShown).map((hint, i) => (
        <p key={i} className="rounded bg-neutral-900 p-2 text-xs text-neutral-300">
          {i + 1}. {hint}
        </p>
      ))}
      <div className="flex flex-wrap gap-2">
        {hintsShown < scenario.hints.length && (
          <button className={button} onClick={showHint}>
            {hintsShown ? 'Next hint' : 'Show a hint'}
          </button>
        )}
        <button className={button} onClick={() => open(scenario.id)}>
          Start over
        </button>
        <button className={button} onClick={exit}>
          Leave scenario
        </button>
      </div>
    </section>
  );
}
