import { SCENARIOS } from '@sds/scenarios';
import { Simulation, type Snapshot } from '@sds/sim-engine';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { align, compareRows } from '@/lib/chart-data';
import { insights, windowsToExplain, type Insight } from '@/lib/insights';
import { RUNS_KEY, startRunRecorder, toPoint, useRuns } from '@/lib/runs';
import { judge } from '@/lib/scenario';
import { useSim } from '@/lib/sim/controller';

function run(id: string) {
  const { diagram } = SCENARIOS.find((s) => s.id === id)!;
  const history: Snapshot[] = [];
  const sim = new Simulation(diagram, { recordHops: false, onWindow: (s) => history.push(s) });
  sim.advance(diagram.settings.durationMs);
  return { diagram, history, sim };
}

describe('insight cards', () => {
  const expected: [string, Insight['id'], RegExp][] = [
    ['url-shortener', 'saturated', /Database is 100% busy .*80% hit rate/],
    ['add-a-cache', 'saturated', /Raising the hit ratio of Cache from 20% to/],
    ['absorb-a-spike', 'saturated', /writes.*queue in front/],
    ['retry-storm', 'retry-storm', /sent about \d\.\d times/],
    ['scale-out', 'uneven', /Old instance is 100% busy while New instance/],
  ];

  it.each(expected)('explains %s', (id, card, text) => {
    const { diagram, history } = run(id);
    const found = insights(diagram, windowsToExplain(history, true)).find((c) => c.id === card);
    expect(found && `${found.title} ${found.text}`).toMatch(text);
  });

  it('says when upstream rejections hide the real demand', () => {
    const { diagram, history } = run('absorb-a-spike');
    const [card] = insights(diagram, windowsToExplain(history, true));
    expect(card!.text).toMatch(/real demand is higher/);
  });

  it('says nothing before the first window', () => {
    expect(insights(SCENARIOS[0]!.diagram, [])).toEqual([]);
  });
});

describe('verdict', () => {
  const scenario = SCENARIOS[0]!;
  const { sim } = run(scenario.id);
  const finished = {
    status: 'finished',
    edited: false,
    summary: sim.getSummary(),
    snapshot: sim.getSnapshot(),
  };

  it('judges only a finished, untouched run of the shipped problem', () => {
    expect(judge(scenario, scenario.diagram, finished).state).toBe('failed');
    expect(judge(scenario, scenario.diagram, { ...finished, status: 'playing' }).state).toBe(
      'waiting',
    );
    expect(judge(scenario, scenario.diagram, { ...finished, edited: true }).state).toBe('waiting');
    const eased = {
      ...scenario.diagram,
      nodes: scenario.diagram.nodes.map((n) =>
        n.type === 'client' ? { ...n, params: { ...n.params, rps: 10 } } : n,
      ),
    };
    expect(judge(scenario, eased, finished).message).toMatch(/client rps/);
  });
});

describe('run records', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
  let stop = () => {};
  beforeEach(() => {
    useRuns.setState({ runs: [] });
    data.clear();
    stop = startRunRecorder(storage, () => 42);
  });
  afterEach(() => stop());

  it('saves each finished run once and restores it', () => {
    const { history, sim } = run('url-shortener');
    const finish = (n: number) => {
      useSim.setState({ status: 'playing', run: n, history, summary: sim.getSummary() });
      useSim.setState({ status: 'finished', timeMs: sim.timeMs });
    };
    finish(1);
    finish(1);
    finish(2);
    expect(useRuns.getState().runs.map((r) => r.name)).toEqual(['Run 1', 'Run 2']);
    expect(JSON.parse(data.get(RUNS_KEY)!)).toHaveLength(2);

    const [a, b] = useRuns.getState().runs;
    const p99 = compareRows(a!, b!).find((r) => r.label === 'p99 latency')!;
    expect(p99.a).toBe(p99.b);
  });

  it('aligns lines of different lengths', () => {
    const points = run('scale-out').history.slice(0, 3).map(toPoint);
    const [x, a, b] = align([
      { label: 'a', color: '', metric: 'goodput', points },
      { label: 'b', color: '', metric: 'goodput', points: points.slice(0, 1) },
    ]);
    expect(x).toEqual([1, 2, 3]);
    expect(a).toHaveLength(3);
    expect(b![2]).toBeUndefined();
  });
});
