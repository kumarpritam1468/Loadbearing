'use client';

import { useMemo, useState } from 'react';
import { compareRows, type Line, type Row } from '@/lib/chart-data';
import { saveCurrentRun, toPoint, useRuns, type Point, type RunRecord } from '@/lib/runs';
import { useSim } from '@/lib/sim/controller';
import { useStore } from '@/lib/store';
import { Chart } from './chart';
import { inputClass } from './inputs';

const BLUE = '#38bdf8';
const AMBER = '#fbbf24';
const RED = '#f87171';
const GREEN = '#34d399';

function Table({ a, b }: { a: RunRecord; b: RunRecord }) {
  const show = (v: number | null) =>
    v === null ? '–' : (Math.round(v * 10) / 10).toLocaleString('en-US');
  const tone = ({ a, b, better }: Row) => {
    if (a === null || b === null || !better || Math.abs(b - a) < 0.05) return 'text-neutral-400';
    return b < a === (better === 'lower') ? 'text-emerald-400' : 'text-red-400';
  };
  return (
    <table className="w-full max-w-2xl text-right text-xs tabular-nums">
      <thead className="text-neutral-500">
        <tr>
          <th className="text-left font-normal">After warm-up</th>
          <th className="font-normal">{a.name} (dashed)</th>
          <th className="font-normal">{b.name}</th>
          <th className="font-normal">Change</th>
        </tr>
      </thead>
      <tbody>
        {compareRows(a, b).map((row) => (
          <tr key={row.label} className="border-t border-neutral-900">
            <td className="text-left">
              {row.label} <span className="text-neutral-600">{row.unit}</span>
            </td>
            <td>{show(row.a)}</td>
            <td>{show(row.b)}</td>
            <td className={tone(row)}>
              {row.a === null || row.b === null
                ? '–'
                : `${row.b > row.a ? '+' : ''}${show(row.b - row.a)}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The run on screen, shaped like a saved one so the two can be compared. */
function useCurrentRun(points: Point[]): RunRecord | null {
  const summary = useSim((s) => s.summary);
  const timeMs = useSim((s) => s.snapshot?.timeMs ?? 0);
  const edited = useSim((s) => s.edited);
  const seed = useStore((s) => s.settings.seed);
  return summary
    ? { id: 'current', name: 'Current run', seed, timeMs, edited, summary, series: points }
    : null;
}

export function MetricsDrawer() {
  const history = useSim((s) => s.history);
  const runs = useRuns((s) => s.runs);
  const seed = useStore((s) => s.settings.seed);
  const [aId, setA] = useState('');
  const [bId, setB] = useState('current');
  const points = useMemo(() => history.map(toPoint), [history]);
  const current = useCurrentRun(points);
  const pick = (id: string) =>
    id === 'current' ? current : (runs.find((r) => r.id === id) ?? null);
  const a = pick(aId);
  const b = pick(bId) ?? current;
  const comparing = !!a && !!b && a.id !== b.id;
  const bPoints = b?.id === 'current' || !b ? points : b.series;
  const nameB = b?.name ?? 'Current run';

  const charts = useMemo(() => {
    const both = (metric: Line['metric']): Line[] => [
      { label: a!.name, color: AMBER, dashed: true, points: a!.series, metric },
      { label: nameB, color: BLUE, points: bPoints, metric },
    ];
    const one = (label: string, color: string, metric: Line['metric']): Line => ({
      label,
      color,
      points: bPoints,
      metric,
    });
    return comparing
      ? { traffic: both('goodput'), latency: both('p99'), errors: both('errorPct') }
      : {
          traffic: [one('finished', BLUE, 'throughput'), one('successful', GREEN, 'goodput')],
          latency: [one('p50', GREEN, 'p50'), one('p95', AMBER, 'p95'), one('p99', RED, 'p99')],
          errors: [one('errors', RED, 'errorPct')],
        };
  }, [a, bPoints, nameB, comparing]);

  const options = (
    <>
      <option value="current">Current run</option>
      {runs.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name} · {Math.round(r.timeMs / 1000)} s · seed {r.seed}
          {r.edited ? ' · edited' : ''}
        </option>
      ))}
    </>
  );

  return (
    <div className="h-full space-y-2 overflow-y-auto p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
        <button
          className="rounded border border-neutral-700 px-2 py-1 enabled:hover:border-neutral-500 disabled:opacity-40"
          disabled={!history.length}
          title="Finished runs are saved automatically"
          onClick={() => saveCurrentRun(seed)}
        >
          Save run
        </button>
        <label className="flex items-center gap-1">
          Compare
          <select
            className={`${inputClass} w-52`}
            value={a ? aId : ''}
            onChange={(e) => setA(e.target.value)}
          >
            <option value="">nothing</option>
            {options}
          </select>
        </label>
        <label className="flex items-center gap-1">
          with
          <select
            className={`${inputClass} w-52`}
            value={pick(bId) ? bId : 'current'}
            onChange={(e) => setB(e.target.value)}
          >
            {options}
          </select>
        </label>
        {a && a.id !== 'current' && (
          <button className="underline" onClick={() => useRuns.getState().remove(a.id)}>
            Delete {a.name}
          </button>
        )}
      </div>
      {!points.length && !comparing ? (
        <p className="text-neutral-500">Press Play to chart throughput, latency and errors.</p>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <Chart
            title={comparing ? 'Successful' : 'Throughput'}
            unit="per second"
            lines={charts.traffic}
          />
          <Chart title={comparing ? 'p99 latency' : 'Latency'} unit="ms" lines={charts.latency} />
          <Chart title="Error rate" unit="%" lines={charts.errors} />
        </div>
      )}
      {comparing && <Table a={a} b={b} />}
    </div>
  );
}
