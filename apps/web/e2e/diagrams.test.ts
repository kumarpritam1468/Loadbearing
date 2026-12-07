import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as fork } from '@/app/api/diagrams/[slug]/fork/route';
import { GET, PUT } from '@/app/api/diagrams/[slug]/route';
import { POST } from '@/app/api/diagrams/route';
import { loadPreview } from '@/lib/server/preview';

// A separate database, so tests never touch local work. Handlers connect on first use.
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://sds:sds@localhost:5432/sds_test';
process.env.DATABASE_URL = DATABASE_URL;

const diagram = JSON.parse(
  readFileSync(
    new URL('../../../packages/shared/fixtures/url-shortener.json', import.meta.url),
    'utf8',
  ),
);

const query = async (sql: string, values: unknown[] = []) => {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
};

const request = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/diagrams', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body),
  });
const at = (slug: string) => ({ params: Promise.resolve({ slug }) });
const read = (slug: string) => GET(new Request('http://localhost'), at(slug));
const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const create = async () => (await POST(request({ title: 'Mine', diagram }))).json();

beforeAll(() => {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL, DIRECT_URL: DATABASE_URL },
    stdio: 'pipe',
  });
});
beforeEach(() => query('DELETE FROM "RateLimit"'));

describe('diagrams', () => {
  it('creates and reads back a diagram without leaking the token', async () => {
    const made = await create();
    expect(made.slug).toMatch(/^[A-Za-z0-9_-]{21}$/);
    expect(made.editToken).toHaveLength(32);

    const body = await (await read(made.slug)).json();
    expect(body).toMatchObject({ title: 'Mine', schemaVersion: 1, forkedFrom: null });
    expect(body.diagram.nodes).toHaveLength(diagram.nodes.length);
    expect(Object.keys(body)).not.toContain('editToken');
    expect(Object.keys(body)).not.toContain('editTokenHash');
    expect((await loadPreview(made.slug))?.title).toBe('Mine');

    const [row] = await query('SELECT "editTokenHash" FROM "Diagram" WHERE slug = $1', [made.slug]);
    expect(row.editTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.editTokenHash).not.toContain(made.editToken);
  });

  it('only updates with the right token', async () => {
    const made = await create();
    const other = await create();
    const put = (body: unknown, headers?: Record<string, string>) =>
      PUT(request(body, headers), at(made.slug));
    const body = { title: 'Renamed', diagram };

    expect((await put(body)).status).toBe(401);
    expect((await put(body, auth(other.editToken))).status).toBe(403);
    expect((await put(body, auth(made.editToken))).status).toBe(200);
    // The title is kept when left out.
    await put({ diagram }, auth(made.editToken));
    expect((await (await read(made.slug)).json()).title).toBe('Renamed');
  });

  it('forks into an independent copy with its own token', async () => {
    const made = await create();
    const response = await fork(request(), at(made.slug));
    expect(response.status).toBe(201);
    const copy = await response.json();
    expect(copy.slug).not.toBe(made.slug);
    expect(copy.forkedFrom).toBe(made.slug);
    expect(copy.diagram).toEqual(made.diagram);
    const stolen = await PUT(request({ diagram }, auth(made.editToken)), at(copy.slug));
    expect(stolen.status).toBe(403);
  });

  it('refuses bad input', async () => {
    const bad = await POST(
      request({
        diagram: { schemaVersion: 1, nodes: [{ id: 'a', type: 'mainframe' }], edges: [] },
      }),
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).message).toContain('nodes[0]');
    expect((await POST(request({}))).status).toBe(400);
    expect((await POST(request('{nope'))).status).toBe(400);
    expect((await POST(request({ diagram }, { 'content-type': 'text/plain' }))).status).toBe(415);
    const huge = JSON.stringify({ diagram, padding: 'x'.repeat(600_000) });
    expect((await POST(request(huge))).status).toBe(413);
  });

  it('answers 404 for unknown and malformed slugs', async () => {
    for (const slug of ['a'.repeat(21), 'nope']) {
      expect((await read(slug)).status).toBe(404);
      expect((await fork(request(), at(slug))).status).toBe(404);
      expect(await loadPreview(slug)).toBeNull();
    }
  });
});

describe('rate limit', () => {
  const from = (ip: string) => POST(request({}, { 'x-real-ip': ip }));

  it('blocks a burst of writes from one address, even when they arrive together', async () => {
    const statuses = await Promise.all(
      Array.from({ length: 25 }, async () => (await from('10.0.0.1')).status),
    );
    expect(statuses.filter((s) => s === 400)).toHaveLength(20);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);
    expect((await from('10.0.0.2')).status).toBe(400);
  });

  it('starts again after the window and stores no address', async () => {
    for (let i = 0; i < 21; i++) await from('10.0.0.3');
    const [row] = await query('SELECT key FROM "RateLimit"');
    expect(row.key).not.toContain('10.0.0.3');
    await query('UPDATE "RateLimit" SET "resetAt" = now() - interval \'1 second\'');
    expect((await from('10.0.0.3')).status).toBe(400);
  });
});
