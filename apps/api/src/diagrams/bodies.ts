import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { diagramSchema } from '@sds/shared';
import { z } from 'zod';

const title = z.string().trim().min(1).max(120);

export const createBodySchema = z.object({
  title: title.default('Untitled diagram'),
  diagram: diagramSchema,
});
export const updateBodySchema = z.object({ title: title.optional(), diagram: diagramSchema });

export type CreateBody = z.infer<typeof createBodySchema>;
export type UpdateBody = z.infer<typeof updateBodySchema>;

/** Validates a body and strips unknown keys, so only schema fields reach the database. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new BadRequestException(z.prettifyError(result.error));
    return result.data;
  }
}
