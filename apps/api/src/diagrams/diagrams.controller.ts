import { Body, Controller, Get, Headers, Inject, Param, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  createBodySchema,
  updateBodySchema,
  ZodPipe,
  type CreateBody,
  type UpdateBody,
} from './bodies.js';
import { DiagramsService } from './diagrams.service.js';

/** Writes are limited harder than reads. */
export const WRITE_LIMIT = { default: { limit: 20, ttl: 60_000 } };

const bearer = (header?: string) => header?.match(/^Bearer (\S+)$/i)?.[1];

@Controller('diagrams')
export class DiagramsController {
  constructor(@Inject(DiagramsService) private readonly diagrams: DiagramsService) {}

  @Post()
  @Throttle(WRITE_LIMIT)
  create(@Body(new ZodPipe(createBodySchema)) body: CreateBody) {
    return this.diagrams.create(body);
  }

  @Get(':slug')
  get(@Param('slug') slug: string) {
    return this.diagrams.get(slug);
  }

  @Put(':slug')
  @Throttle(WRITE_LIMIT)
  update(
    @Param('slug') slug: string,
    @Headers('authorization') authorization: string | undefined,
    @Body(new ZodPipe(updateBodySchema)) body: UpdateBody,
  ) {
    return this.diagrams.update(slug, bearer(authorization), body);
  }

  @Post(':slug/fork')
  @Throttle(WRITE_LIMIT)
  fork(@Param('slug') slug: string) {
    return this.diagrams.fork(slug);
  }
}
