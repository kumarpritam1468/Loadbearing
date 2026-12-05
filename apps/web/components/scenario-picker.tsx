'use client';

import { SCENARIOS } from '@sds/scenarios';
import { useReactFlow } from '@xyflow/react';
import { useEffect, useRef } from 'react';
import { useScenario } from '@/lib/scenario';
import { FIT } from './canvas';

/** The start screen. A native dialog gives focus trapping and Escape for free. */
export function ScenarioPicker() {
  const isOpen = useScenario((s) => s.pickerOpen);
  const { open, setPicker } = useScenario.getState();
  const ref = useRef<HTMLDialogElement>(null);
  const { fitView } = useReactFlow();

  useEffect(() => {
    const dialog = ref.current!;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const choose = (id: string) => {
    open(id);
    // Wait for the boxes to be drawn and measured before framing them.
    requestAnimationFrame(() => requestAnimationFrame(() => void fitView(FIT)));
  };

  return (
    <dialog
      ref={ref}
      onClose={() => setPicker(false)}
      aria-label="Scenarios"
      className="m-auto w-full max-w-lg rounded-xl border border-neutral-700 bg-neutral-950 p-4 text-neutral-100 backdrop:bg-black/60"
    >
      <h2 className="text-base font-semibold">Pick a scenario</h2>
      <p className="mb-3 text-xs text-neutral-400">
        Each system fails its goals as shipped. Find out why and fix it.
      </p>
      <ol className="space-y-2">
        {SCENARIOS.map((s, i) => (
          <li key={s.id}>
            <button
              className="w-full rounded-lg border border-neutral-800 bg-neutral-900 p-2 text-left hover:border-neutral-500"
              onClick={() => choose(s.id)}
            >
              <span className="block text-sm font-medium">
                {i + 1}. {s.title}
              </span>
              <span className="block text-xs text-neutral-500">{s.summary}</span>
            </button>
          </li>
        ))}
      </ol>
      <button
        className="mt-3 rounded border border-neutral-700 px-2.5 py-1 text-sm hover:border-neutral-500"
        onClick={() => setPicker(false)}
      >
        Start with my own diagram
      </button>
    </dialog>
  );
}
