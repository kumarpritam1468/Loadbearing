import { afterAll, beforeAll, expect, it } from 'vitest';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
// Imported from dist: tsc emits the decorator metadata Nest needs.
import { AppModule } from '../dist/app.module.js';

let app: INestApplication;

beforeAll(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0);
});
afterAll(() => app.close());

it('GET /health returns ok', async () => {
  const res = await fetch(`${(await app.getUrl()).replace('[::1]', 'localhost')}/health`);
  expect(await res.json()).toEqual({ status: 'ok' });
});
