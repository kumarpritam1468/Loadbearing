import type { Edge, Node } from '@xyflow/react';
import {
  parseDiagram,
  SCHEMA_VERSION,
  type Diagram,
  type Distribution,
  type NodeType,
  type SimulationSettings,
} from '@sds/shared';

export type BoxData = { kind: NodeType; label?: string; params: Record<string, unknown> };
export type BoxNode = Node<BoxData, 'box'>;
export type LinkEdge = Edge<{ networkLatency: Distribution }>;

export interface Graph {
  nodes: BoxNode[];
  edges: LinkEdge[];
  settings: SimulationSettings;
}

/** Canvas state to the shared diagram format. Drops selection and other view-only state. */
export function toDiagram({ nodes, edges, settings }: Graph): Diagram {
  return parseDiagram({
    schemaVersion: SCHEMA_VERSION,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.kind,
      ...(n.data.label && { label: n.data.label }),
      position: { x: n.position.x, y: n.position.y },
      params: n.data.params,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      from: e.source,
      to: e.target,
      networkLatency: e.data!.networkLatency,
    })),
    settings,
  });
}

/** Throws a readable error if the input is not a valid diagram. */
export function fromDiagram(input: unknown): Graph {
  const diagram = parseDiagram(input);
  return {
    nodes: diagram.nodes.map((n) => ({
      id: n.id,
      type: 'box',
      position: n.position,
      data: { kind: n.type, label: n.label, params: n.params },
    })),
    edges: diagram.edges.map((e) => ({
      id: e.id,
      source: e.from,
      target: e.to,
      data: { networkLatency: e.networkLatency },
    })),
    settings: diagram.settings,
  };
}
