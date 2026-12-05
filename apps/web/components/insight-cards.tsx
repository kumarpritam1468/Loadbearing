'use client';

import { useMemo } from 'react';
import { toDiagram } from '@/lib/diagram';
import { insights, windowsToExplain } from '@/lib/insights';
import { useSim } from '@/lib/sim/controller';
import { useStore } from '@/lib/store';

export function InsightCards() {
  const history = useSim((s) => s.history);
  const finished = useSim((s) => s.status === 'finished');
  const cards = useMemo(() => {
    const windows = windowsToExplain(history, finished);
    if (!windows.length) return null;
    return {
      at: windows.at(-1)!.timeMs / 1000,
      list: insights(toDiagram(useStore.getState()), windows),
    };
  }, [history, finished]);
  if (!cards?.list.length) return null;

  return (
    <section className="space-y-2" aria-label="Insights">
      <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
        What is happening{finished && ` · worst moment, ${cards.at} s`}
      </h2>
      {cards.list.map((card) => (
        <article key={card.id} className="rounded-lg border border-neutral-800 bg-neutral-900 p-2">
          <h3 className="text-sm font-medium">{card.title}</h3>
          <p className="mt-1 text-xs text-neutral-400">{card.text}</p>
        </article>
      ))}
    </section>
  );
}
