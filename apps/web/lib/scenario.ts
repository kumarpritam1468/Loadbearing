import {
  changedLocks,
  evaluateGoals,
  SCENARIOS,
  type GoalResult,
  type Scenario,
} from '@sds/scenarios';
import type { Diagram } from '@sds/shared';
import type { Snapshot, Summary } from '@sds/sim-engine';
import { create } from 'zustand';
import { controller } from './sim/controller';
import { useStore } from './store';

export const SCENARIO_KEY = 'sds:scenario';

interface ScenarioState {
  activeId: string | null;
  pickerOpen: boolean;
  hintsShown: number;
  open(id: string): void;
  exit(): void;
  setPicker(open: boolean): void;
  showHint(): void;
}

export const findScenario = (id: string | null) => SCENARIOS.find((s) => s.id === id);

export const useScenario = create<ScenarioState>()((set) => ({
  activeId: null,
  pickerOpen: false,
  hintsShown: 0,
  open: (id) => {
    const scenario = findScenario(id);
    if (!scenario) return;
    controller.reset();
    useStore.getState().load(scenario.diagram); // undoable, so earlier work is not lost
    set({ activeId: id, pickerOpen: false, hintsShown: 0 });
  },
  exit: () => set({ activeId: null, hintsShown: 0 }),
  setPicker: (pickerOpen) => set({ pickerOpen }),
  showHint: () => set((s) => ({ hintsShown: s.hintsShown + 1 })),
}));

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Remember which scenario is open, and show the picker when there is nothing on the canvas. */
export function startScenarioMemory(storage: Storage): () => void {
  const saved = storage.getItem(SCENARIO_KEY);
  useScenario.setState({
    activeId: findScenario(saved)?.id ?? null,
    pickerOpen: useStore.getState().nodes.length === 0,
  });
  return useScenario.subscribe((s) => {
    try {
      storage.setItem(SCENARIO_KEY, s.activeId ?? '');
    } catch {
      // Only a convenience; the diagram's own autosave reports storage problems.
    }
  });
}

export interface Verdict {
  state: 'waiting' | 'passed' | 'failed' | 'invalid';
  message: string;
  results: GoalResult[];
}

/** Judge a run. Only a finished, untouched run of the shipped problem can pass. */
export function judge(
  scenario: Scenario,
  diagram: Diagram,
  run: { status: string; edited: boolean; summary: Summary | null; snapshot: Snapshot | null },
): Verdict {
  const changed = changedLocks(scenario, diagram);
  if (changed.length) {
    return {
      state: 'invalid',
      message: `Part of the problem was changed: ${changed.join(', ')}. Undo that to be judged.`,
      results: [],
    };
  }
  if (run.status !== 'finished' || !run.summary || !run.snapshot) {
    return { state: 'waiting', message: 'Goals are checked when the run finishes.', results: [] };
  }
  if (run.edited) {
    return {
      state: 'waiting',
      message: 'You changed things during this run. Press Play for a clean run to be judged.',
      results: [],
    };
  }
  const results = evaluateGoals(scenario, { summary: run.summary, snapshot: run.snapshot });
  return results.every((r) => r.passed)
    ? { state: 'passed', message: 'Passed', results }
    : { state: 'failed', message: 'Not yet', results };
}
