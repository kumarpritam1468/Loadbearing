import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';
import { HttpError } from './http-error';

// Kept on globalThis so hot reloads in development do not open a new pool each time.
const cache = globalThis as { prisma?: PrismaClient };

/** Created on first use, so building and the editor work without a database. */
export function db(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    throw new HttpError(503, 'Saving is not set up on this server (DATABASE_URL is missing).');
  }
  // Small pool: each serverless instance gets its own.
  cache.prisma ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 3 }),
  });
  return cache.prisma;
}
