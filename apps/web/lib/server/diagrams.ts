import { diagramSchema, type Diagram } from '@sds/shared';
import { z } from 'zod';
import { SLUG_PATTERN } from '../api';
import { db } from './db';
import type { Diagram as Row, Prisma } from './generated/prisma/client';
import { HttpError } from './http-error';
import { hashToken, newEditToken, newSlug, tokenMatches } from './tokens';

const title = z.string().trim().min(1).max(120);

/** zod strips unknown keys, so only schema fields reach the database. */
export const createBodySchema = z.object({
  title: title.default('Untitled diagram'),
  diagram: diagramSchema,
});
export const updateBodySchema = z.object({ title: title.optional(), diagram: diagramSchema });

/** What anyone with the link may see. The token hash and internal id never leave the server. */
const toPublic = (row: Row) => ({
  slug: row.slug,
  title: row.title,
  diagram: row.graph,
  schemaVersion: row.schemaVersion,
  forkedFrom: row.forkedFrom,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const columns = (diagram: Diagram) => ({
  graph: diagram as unknown as Prisma.InputJsonValue,
  schemaVersion: diagram.schemaVersion,
});

async function find(slug: string): Promise<Row> {
  const row = SLUG_PATTERN.test(slug) ? await db().diagram.findUnique({ where: { slug } }) : null;
  if (!row) throw new HttpError(404, 'No diagram at that link.');
  return row;
}

/** The edit token is returned here, once; only its hash is stored. */
async function insert(data: Omit<Prisma.DiagramCreateInput, 'slug' | 'editTokenHash'>) {
  const editToken = newEditToken();
  const row = await db().diagram.create({
    data: { ...data, slug: newSlug(), editTokenHash: hashToken(editToken) },
  });
  return { ...toPublic(row), editToken };
}

export const createDiagram = ({ title, diagram }: z.output<typeof createBodySchema>) =>
  insert({ title, ...columns(diagram) });

export const getDiagram = async (slug: string) => toPublic(await find(slug));

export async function updateDiagram(
  slug: string,
  token: string | undefined,
  { title, diagram }: z.output<typeof updateBodySchema>,
) {
  if (!token) throw new HttpError(401, 'An edit token is required.');
  const row = await find(slug);
  if (!tokenMatches(token, row.editTokenHash)) {
    throw new HttpError(403, 'That edit token does not match this diagram.');
  }
  const updated = await db().diagram.update({
    where: { id: row.id },
    data: { title, ...columns(diagram) },
  });
  return toPublic(updated);
}

export async function forkDiagram(slug: string) {
  const source = await find(slug);
  return insert({
    title: source.title,
    graph: source.graph as Prisma.InputJsonValue,
    schemaVersion: source.schemaVersion,
    forkedFrom: source.slug,
  });
}
