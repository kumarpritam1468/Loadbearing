'use client';

import { useEffect, useRef } from 'react';
import type uPlot from 'uplot';
import { align, type Line } from '@/lib/chart-data';

const HEIGHT = 112;
const AXIS = { stroke: '#a3a3a3', grid: { stroke: '#262626' }, ticks: { stroke: '#262626' } };

/** A streaming time chart. The plot is rebuilt only when its set of lines changes. */
export function Chart({ title, unit, lines }: { title: string; unit: string; lines: Line[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const latest = useRef(lines);
  const signature = lines.map((l) => `${l.label}|${l.color}|${l.dashed ?? false}`).join();

  useEffect(() => {
    latest.current = lines;
    plot.current?.setData(align(lines) as uPlot.AlignedData);
  }, [lines]);

  useEffect(() => {
    const element = ref.current!;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    // uPlot reads `window` when loaded, so it must not be imported while prerendering.
    void import('uplot').then(({ default: UPlot }) => {
      if (disposed) return;
      const made = new UPlot(
        {
          width: element.clientWidth,
          height: HEIGHT,
          scales: {
            x: { time: false },
            y: { range: (_u, _min, max) => [0, max > 0 ? max * 1.1 : 1] },
          },
          axes: [
            { ...AXIS, size: 24 },
            { ...AXIS, size: 52 },
          ],
          cursor: { points: { size: 6 } },
          series: [
            { label: 's' },
            ...latest.current.map((l) => ({
              label: l.label,
              stroke: l.color,
              width: 1.5,
              points: { show: false },
              ...(l.dashed && { dash: [6, 4] }),
              value: (_u: uPlot, v: number | null) =>
                v === null || v === undefined ? '–' : `${Math.round(v * 10) / 10}`,
            })),
          ],
        },
        align(latest.current) as uPlot.AlignedData,
        element,
      );
      plot.current = made;
      observer = new ResizeObserver(() =>
        made.setSize({ width: element.clientWidth, height: HEIGHT }),
      );
      observer.observe(element);
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      plot.current?.destroy();
      plot.current = null;
    };
  }, [signature]);

  return (
    <figure className="min-w-0">
      <figcaption className="text-xs text-neutral-400">
        {title} <span className="text-neutral-600">{unit}</span>
      </figcaption>
      <div ref={ref} />
    </figure>
  );
}
