import type { Diagram } from '@sds/shared';
import type { Goal, Scenario } from './schema.js';

/** The parts of an engine summary and snapshot that goals read. */
export interface Result {
  summary: {
    durationMs: number;
    global: { p99: number; errorRate: number; completions: number };
    nodes: Record<string, { utilisation: number }>;
  };
  snapshot: { nodes: Record<string, { type: string; queueDepth: number }> };
}

export interface GoalResult {
  label: string;
  actual: string;
  passed: boolean;
}

const percent = (n: number) => `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`;
const count = (n: number) => Math.round(n).toLocaleString('en-US');

export function describeGoal(goal: Goal, diagram?: Diagram): string {
  switch (goal.metric) {
    case 'p99':
      return `p99 latency under ${count(goal.maxMs)} ms`;
    case 'errorRate':
      return `Errors under ${percent(goal.max)}`;
    case 'utilisation': {
      const node = diagram?.nodes.find((n) => n.id === goal.node);
      return `${node?.label ?? goal.node} utilisation under ${percent(goal.max)}`;
    }
    case 'backlog':
      return `At most ${count(goal.max)} messages left queued at the end`;
  }
}

function measure(goal: Goal, { summary, snapshot }: Result): [string, boolean] {
  const { global } = summary;
  // Nothing finished means nothing succeeded: never a pass.
  const ran = summary.durationMs > 0 && global.completions > 0;
  switch (goal.metric) {
    case 'p99':
      // p99 covers successes only, so it is meaningless when there were none.
      return global.p99 > 0
        ? [`${count(global.p99)} ms`, ran && global.p99 < goal.maxMs]
        : ['no successes', false];
    case 'errorRate':
      return [percent(global.errorRate), ran && global.errorRate < goal.max];
    case 'utilisation': {
      const node = summary.nodes[goal.node];
      return node
        ? [percent(node.utilisation), ran && node.utilisation < goal.max]
        : ['box removed', false];
    }
    case 'backlog': {
      const left = Object.values(snapshot.nodes)
        .filter((n) => n.type === 'queue')
        .reduce((sum, n) => sum + n.queueDepth, 0);
      return [count(left), ran && left <= goal.max];
    }
  }
}

export function evaluateGoals(scenario: Scenario, result: Result): GoalResult[] {
  return scenario.goals.map((goal) => {
    const [actual, passed] = measure(goal, result);
    return { label: describeGoal(goal, scenario.diagram), actual, passed };
  });
}

/** Names of locked parameters that no longer match the scenario, e.g. "client rps". */
export function changedLocks(scenario: Scenario, diagram: Diagram): string[] {
  const params = (d: Diagram, id: string) =>
    d.nodes.find((n) => n.id === id)?.params as Record<string, unknown> | undefined;
  return Object.entries(scenario.locked).flatMap(([id, keys]) => {
    const now = params(diagram, id);
    if (!now) return [`${id} (removed)`];
    const shipped = params(scenario.diagram, id)!;
    return keys
      .filter((key) => JSON.stringify(now[key]) !== JSON.stringify(shipped[key]))
      .map((key) => `${id} ${key}`);
  });
}
