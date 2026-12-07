import { db } from './db';
import { HttpError } from './http-error';
import { hashToken } from './tokens';

export const WRITE_LIMIT = 20;
const WINDOW_SECONDS = 60;

/**
 * The client's address. Vercel sets these headers itself, overwriting whatever the client sent.
 * On another host, make sure the proxy does the same, or the limit can be dodged.
 */
export const clientAddress = (request: Request) =>
  request.headers.get('x-real-ip') ??
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
  'local';

/** At most `WRITE_LIMIT` writes a minute per address. Counted in one statement, so it is atomic. */
export async function limitWrites(request: Request): Promise<void> {
  // Hashed so that addresses are not stored.
  const key = hashToken(clientAddress(request));
  const [row] = await db().$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${WINDOW_SECONDS}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < now() THEN excluded."resetAt" ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  if (row!.count > WRITE_LIMIT) {
    throw new HttpError(429, 'Too many requests. Wait a minute and try again.', {
      'retry-after': String(WINDOW_SECONDS),
    });
  }
  // A new window is a cheap moment to drop old rows, so the table stays small.
  if (row!.count === 1) await db().$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" < now()`;
}
