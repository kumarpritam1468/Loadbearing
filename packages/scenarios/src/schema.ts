import { diagramSchema } from '@sds/shared';
import { z } from 'zod';

export const goalSchema = z.discriminatedUnion('metric', [
  z.object({ metric: z.literal('p99'), maxMs: z.number().positive() }),
  z.object({ metric: z.literal('errorRate'), max: z.number().min(0).max(1) }),
  z.object({
    metric: z.literal('utilisation'),
    node: z.string(),
    max: z.number().min(0).max(1),
  }),
  /** Messages still waiting in all queues when the run ends. */
  z.object({ metric: z.literal('backlog'), max: z.number().int().min(0) }),
]);

export const scenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    summary: z.string().min(1),
    intro: z.string().min(1),
    hints: z.array(z.string().min(1)).min(1),
    goals: z.array(goalSchema).min(1),
    /** Parameters that must stay as shipped for a pass: the problem, not the solution. */
    locked: z.record(z.string(), z.array(z.string())),
    /** The traffic profile lives in the client's parameters. */
    diagram: diagramSchema,
  })
  .superRefine((s, ctx) => {
    const ids = new Set(s.diagram.nodes.map((n) => n.id));
    const named = [
      ...Object.keys(s.locked),
      ...s.goals.flatMap((g) => (g.metric === 'utilisation' ? [g.node] : [])),
    ];
    for (const id of named) {
      if (!ids.has(id)) ctx.addIssue({ code: 'custom', message: `no node "${id}" in diagram` });
    }
  });

export type Goal = z.infer<typeof goalSchema>;
export type Scenario = z.infer<typeof scenarioSchema>;
