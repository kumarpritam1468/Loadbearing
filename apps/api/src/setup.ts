import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

/** Far above any real diagram (200 boxes), far below what would hurt to parse. */
export const BODY_LIMIT = '512kb';

/** Everything that configures the app, shared by `main.ts` and the e2e tests. */
export function setup(app: NestExpressApplication): void {
  const log = new Logger('http');
  // One line per request: never headers or bodies, so edit tokens stay out of the logs.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = performance.now();
    res.on('finish', () =>
      log.log({
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Math.round(performance.now() - start),
      }),
    );
    next();
  });
  // Behind a host's proxy, rate limits must count the client's address, not the proxy's.
  const hops = Number(process.env.TRUST_PROXY ?? 0);
  if (hops > 0) app.set('trust proxy', hops);
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    methods: ['GET', 'POST', 'PUT'],
    allowedHeaders: ['content-type', 'authorization'],
  });
  app.enableShutdownHooks();
}
