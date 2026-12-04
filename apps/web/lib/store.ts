import type { EdgeChangeset, NodeChangeset } from '@xyflow/react';
import { connectionError, settingsSchema, type NodeType } from '@sds/shared';
import { create } from 'zustand';
import { defaultParams } from './catalog';
import {
  fromDiagram,
  toDiagram,
  type BoxData,
  type BoxNode,
  type Graph,
  type LinkEdge,
} from './diagram';

const HISTORY_LIMIT = 100;
export const MAX_NODES = 200;

export type Panel = 'palette' | 'inspector' | 'metrics';

interface State extends Graph {
  past: Graph[];
  future: Graph[];
  panels: Record<Panel, boolean>;
  /** Short message for the user, e.g. why a connection was refused. */
  hint: string | null;

  onNodesChange(changes: NodeChangeset<BoxNode>): void;
  onEdgesChange(changes: EdgeChangeset<LinkEdge>): void;
  addNode(type: NodeType, position: { x: number; y: number }): void;
  connect(from: string, to: string): void;
  connectionError(from: string, to: string): string | null;
  updateNode(id: string, data: Partial<BoxData>): void;
  updateEdge(id: string, data: NonNullable<LinkEdge['data']>): void;
  updateSettings(patch: Partial<Graph['settings']>): void;
  /** Remember the current graph so the next change can be undone. */
  checkpoint(graph?: Graph): void;
  undo(): void;
  redo(): void;
  /** Replace everything (import or restore). */
  load(input: unknown, options?: { undoable: boolean }): void;
  clear(): void;
  togglePanel(panel: Panel): void;
  setHint(hint: string | null): void;
}

const snapshot = ({ nodes, edges, settings }: Graph): Graph => ({ nodes, edges, settings });

const unselected = (graph: Graph): Graph => ({
  ...graph,
  nodes: graph.nodes.map((n) => ({ ...n, selected: false, dragging: false })),
  edges: graph.edges.map((e) => ({ ...e, selected: false })),
});

/** First free "prefix-N" id. */
function freeId(prefix: string, taken: { id: string }[]): string {
  const ids = new Set(taken.map((t) => t.id));
  let n = 1;
  while (ids.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

const rules = (s: Graph) => ({
  nodes: s.nodes.map((n) => ({ id: n.id, type: n.data.kind })),
  edges: s.edges.map((e) => ({ from: e.source, to: e.target })),
});

const empty = (): Graph => ({ nodes: [], edges: [], settings: settingsSchema.parse({}) });

export const useStore = create<State>()((set, get) => ({
  ...empty(),
  past: [],
  future: [],
  panels: { palette: true, inspector: true, metrics: false },
  hint: null,

  onNodesChange: (changes) => set((s) => ({ nodes: changes.applyTo(s.nodes) })),
  onEdgesChange: (changes) => set((s) => ({ edges: changes.applyTo(s.edges) })),

  addNode: (type, position) => {
    const { nodes } = get();
    if (nodes.length >= MAX_NODES)
      return set({ hint: `A diagram holds at most ${MAX_NODES} boxes.` });
    get().checkpoint();
    const node: BoxNode = {
      id: freeId(type, nodes),
      type: 'box',
      position,
      selected: true,
      data: { kind: type, params: defaultParams(type) },
    };
    set({
      nodes: [...nodes.map((n) => ({ ...n, selected: false })), node],
      edges: get().edges.map((e) => ({ ...e, selected: false })),
    });
  },

  connectionError: (from, to) => {
    const { nodes, edges } = rules(get());
    return connectionError(nodes, edges, from, to);
  },

  connect: (from, to) => {
    const error = get().connectionError(from, to);
    if (error) return set({ hint: error });
    get().checkpoint();
    set((s) => ({
      edges: [
        ...s.edges,
        {
          id: freeId('edge', s.edges),
          source: from,
          target: to,
          data: { networkLatency: { type: 'constant', value: 1 } },
        },
      ],
      hint: null,
    }));
  },

  updateNode: (id, data) => {
    get().checkpoint();
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...data } } : n)),
    }));
  },

  updateEdge: (id, data) => {
    get().checkpoint();
    set((s) => ({ edges: s.edges.map((e) => (e.id === id ? { ...e, data } : e)) }));
  },

  updateSettings: (patch) => {
    const settings = settingsSchema.parse({ ...get().settings, ...patch });
    get().checkpoint();
    set({ settings });
  },

  checkpoint: (graph) =>
    set((s) => ({
      past: [...s.past, snapshot(graph ?? s)].slice(-HISTORY_LIMIT),
      future: [],
    })),

  undo: () =>
    set((s) => {
      const previous = s.past.at(-1);
      if (!previous) return s;
      return {
        ...unselected(previous),
        past: s.past.slice(0, -1),
        future: [snapshot(s), ...s.future],
      };
    }),

  redo: () =>
    set((s) => {
      const [next, ...future] = s.future;
      if (!next) return s;
      return { ...unselected(next), past: [...s.past, snapshot(s)], future };
    }),

  load: (input, options = { undoable: true }) => {
    const graph = fromDiagram(input); // throws before anything changes
    if (options.undoable) get().checkpoint();
    else set({ past: [], future: [] });
    set({ ...graph, hint: null });
  },

  clear: () => {
    get().checkpoint();
    set({ nodes: [], edges: [] });
  },

  togglePanel: (panel) => set((s) => ({ panels: { ...s.panels, [panel]: !s.panels[panel] } })),
  setHint: (hint) => set({ hint }),
}));

export const exportJson = () => JSON.stringify(toDiagram(useStore.getState()), null, 2);
