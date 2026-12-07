'use client';

import {
  Background,
  Controls,
  ReactFlow,
  useReactFlow,
  type FinalConnectionState,
} from '@xyflow/react';
import { useRef, useState, type DragEvent } from 'react';
import type { NodeType } from '@sds/shared';
import { NODE_TYPES } from '@/lib/catalog';
import type { BoxNode, Graph, LinkEdge } from '@/lib/diagram';
import { useStore } from '@/lib/store';
import { BoxNodeView } from './box-node';

export const DRAG_TYPE = 'application/sds-node';
const nodeTypes = { box: BoxNodeView };
export const FIT = { padding: '40px', maxZoom: 1 } as const;
const GRID = 20;

export function Canvas() {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const readOnly = useStore((s) => s.readOnly);
  const { onNodesChange, onEdgesChange, connect, addNode, checkpoint } = useStore.getState();
  const { screenToFlowPosition } = useReactFlow();
  const beforeDrag = useRef<Graph | null>(null);
  // Frame a restored diagram; leave an empty canvas where it is.
  const [fitOnLoad] = useState(() => useStore.getState().nodes.length > 0);

  const startDrag = () => {
    beforeDrag.current = useStore.getState();
  };
  const stopDrag = () => {
    const before = beforeDrag.current;
    beforeDrag.current = null;
    if (!before) return;
    const was = new Map(before.nodes.map((n) => [n.id, n.position]));
    const moved = useStore.getState().nodes.some((n) => {
      const p = was.get(n.id);
      return p && (p.x !== n.position.x || p.y !== n.position.y);
    });
    if (moved) checkpoint(before);
  };

  const drop = (event: DragEvent) => {
    const type = event.dataTransfer.getData(DRAG_TYPE) as NodeType;
    if (!NODE_TYPES.includes(type)) return;
    event.preventDefault();
    const p = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    addNode(type, { x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID });
  };

  /** Explain a refused connection, whether it was dropped on a handle or on a box. */
  const connectEnd = (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (state.isValid || !state.fromNode) return;
    const point = 'changedTouches' in event ? event.changedTouches[0]! : event;
    const over =
      state.toNode?.id ??
      document
        .elementFromPoint(point.clientX, point.clientY)
        ?.closest('.react-flow__node')
        ?.getAttribute('data-id');
    if (!over || over === state.fromNode.id) return;
    const reversed = state.fromHandle?.type === 'target';
    const [from, to] = reversed ? [over, state.fromNode.id] : [state.fromNode.id, over];
    const { connectionError, setHint } = useStore.getState();
    setHint(connectionError(from, to) ?? 'Drop the line on the dot at the side of a box.');
  };

  return (
    <ReactFlow<BoxNode, LinkEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      forceColorMode="dark"
      snapToGrid
      snapGrid={[GRID, GRID]}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(c) => connect(c.source, c.target)}
      isValidConnection={(c) => !useStore.getState().connectionError(c.source, c.target)}
      onConnectEnd={connectEnd}
      onBeforeDelete={async () => {
        checkpoint();
        return true;
      }}
      onNodeDragStart={startDrag}
      onNodeDragStop={stopDrag}
      onSelectionDragStart={startDrag}
      onSelectionDragStop={stopDrag}
      onDragOver={(e) => e.preventDefault()}
      onDrop={readOnly ? undefined : drop}
      nodesDraggable={!readOnly}
      nodesConnectable={!readOnly}
      elementsSelectable={!readOnly}
      deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
      fitView={fitOnLoad}
      fitViewOptions={FIT}
      defaultViewport={{ x: 40, y: 200, zoom: 1 }}
    >
      <Background gap={GRID} />
      <Controls showInteractive={!readOnly} />
    </ReactFlow>
  );
}
