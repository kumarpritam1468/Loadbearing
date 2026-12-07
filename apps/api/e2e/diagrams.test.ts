import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Imported from dist: tsc emits the decorator metadata Nest needs.
import { AppModule } from '../dist/app.module.js';
import { setup } from '../dist/setup.js';

// A separate database, so tests never touch local work.
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://sds:sds@localhost:5432/sds_test';
const ORIGIN = 'http://localhost:3000';
const diagram = JSON.parse(
  readFileSync(
    new URL('../../../packages/shared/fixtures/url-shortener.json', import.meta.url),
    'utf8',
  ),
);

let app: NestExpressApplication;
let url: string;

async function boot() {
  app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
  });
  setup(app);
  await app.listen(0);
  url = (await app.getUrl()).replace('[::1]', 'localhost');
}

beforeAll(async () => {
  process.env.DATABASE_URL = DATABASE_URL;
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL },
    stdio: 'pipe',
  });
});

const query = async (sql: string, values: unknown[] = []) => {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
};

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`${url}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : body && JSON.stringify(body),
  });

const create = async () => (await send('POST', '/diagrams', { title: 'Mine', diagram })).json();
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe('diagrams', () => {
  beforeAll(boot);
  afterAll(() => app.close());

  it('creates and reads back a diagram without leaking the token', async () => {
    const made = await create();
    expect(made.slug).toMatch(/^[A-Za-z0-9_-]{21}$/);
    expect(made.editToken).toHaveLength(32);

    const read = await (await send('GET', `/diagrams/${made.slug}`)).json();
    expect(read).toMatchObject({ title: 'Mine', schemaVersion: 1, forkedFrom: null });
    expect(read.diagram.nodes).toHaveLength(diagram.nodes.length);
    expect(Object.keys(read)).not.toContain('editToken');
    expect(Object.keys(read)).not.toContain('editTokenHash');

    const [row] = await query('SELECT "editTokenHash" FROM "Diagram" WHERE slug = $1', [made.slug]);
    expect(row.editTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.editTokenHash).not.toContain(made.editToken);
  });

  it('only updates with the right token', async () => {
    const made = await create();
    const other = await create();
    const path = `/diagrams/${made.slug}`;
    const body = { title: 'Renamed', diagram };

    expect((await send('PUT', path, body)).status).toBe(401);
    expect((await send('PUT', path, body, auth(other.editToken))).status).toBe(403);
    expect((await send('PUT', path, body, auth(made.editToken))).status).toBe(200);
    // The title is kept when left out.
    await send('PUT', path, { diagram }, auth(made.editToken));
    expect((await (await send('GET', path)).json()).title).toBe('Renamed');
  });

  it('forks into an independent copy with its own token', async () => {
    const made = await create();
    const response = await send('POST', `/diagrams/${made.slug}/fork`);
    expect(response.status).toBe(201);
    const fork = await response.json();
    expect(fork.slug).not.toBe(made.slug);
    expect(fork.forkedFrom).toBe(made.slug);
    expect(fork.diagram).toEqual(made.diagram);
    const path = `/diagrams/${fork.slug}`;
    expect((await send('PUT', path, { diagram }, auth(made.editToken))).status).toBe(403);
  });

  it('refuses bad input', async () => {
    const bad = await send('POST', '/diagrams', {
      diagram: { schemaVersion: 1, nodes: [{ id: 'a', type: 'mainframe' }], edges: [] },
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).message).toContain('nodes[0]');
    expect((await send('POST', '/diagrams', {})).status).toBe(400);
    const huge = JSON.stringify({ diagram, padding: 'x'.repeat(600_000) });
    expect((await send('POST', '/diagrams', huge)).status).toBe(413);
  });

  it('answers 404 for unknown and malformed slugs', async () => {
    for (const slug of ['a'.repeat(21), 'nope']) {
      expect((await send('GET', `/diagrams/${slug}`)).status).toBe(404);
      expect((await send('POST', `/diagrams/${slug}/fork`)).status).toBe(404);
    }
  });

  it('allows only the web origin to read responses', async () => {
    const response = await send('GET', '/health', undefined, { origin: 'https://evil.example' });
    expect(response.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  });
});

describe('rate limit', () => {
  beforeAll(boot);
  afterAll(() => app.close());

  it('blocks a burst of writes', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await send('POST', '/diagrams', {})).status);
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(400));
    expect(statuses[20]).toBe(429);
  });
});
