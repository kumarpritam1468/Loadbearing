import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { setup } from './setup.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (see .env.example).');

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bodyParser: false,
  // JSON lines in production, readable text locally.
  logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production' }),
});
setup(app);
await app.listen(Number(process.env.PORT ?? 4000));
