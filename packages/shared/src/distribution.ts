import { z } from 'zod';

const ms = z.number().min(0).max(3_600_000);
const positiveMs = z.number().positive().max(3_600_000);

const lognormal = z.object({
  type: z.literal('lognormal'),
  mean: positiveMs,
  std: positiveMs.optional(),
  p99: positiveMs.optional(),
});

/** A duration in milliseconds, fixed or random. */
export const distributionSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('constant'), value: ms }),
    z.object({ type: z.literal('uniform'), min: ms, max: ms }),
    z.object({ type: z.literal('exponential'), mean: positiveMs }),
    z.object({ type: z.literal('normal'), mean: ms, std: ms }),
    lognormal,
  ])
  .superRefine((d, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (d.type === 'uniform' && d.max < d.min) fail('uniform: max must be >= min');
    if (d.type === 'lognormal') {
      if ((d.std === undefined) === (d.p99 === undefined)) {
        fail('lognormal: give exactly one of std or p99');
      } else if (d.p99 !== undefined) {
        // A lognormal with a given mean cannot have p99/mean above exp(z99^2 / 2) ≈ 14.97.
        if (d.p99 <= d.mean || d.p99 / d.mean > 14.9) {
          fail('lognormal: p99 must be above the mean and at most 14.9 × the mean');
        }
      }
    }
  });

export type Distribution = z.infer<typeof distributionSchema>;
