import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Diagram } from '@sds/shared';
import type { Diagram as Row, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';
import type { CreateBody, UpdateBody } from './bodies.js';
import { hashToken, newEditToken, newSlug, SLUG_PATTERN, tokenMatches } from './tokens.js';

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

@Injectable()
export class DiagramsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  create({ title, diagram }: CreateBody) {
    return this.insert({ title, ...columns(diagram) });
  }

  async get(slug: string) {
    return toPublic(await this.find(slug));
  }

  async update(slug: string, token: string | undefined, { title, diagram }: UpdateBody) {
    if (!token) throw new UnauthorizedException('An edit token is required.');
    const row = await this.find(slug);
    if (!tokenMatches(token, row.editTokenHash)) {
      throw new ForbiddenException('That edit token does not match this diagram.');
    }
    return toPublic(
      await this.prisma.diagram.update({
        where: { id: row.id },
        data: { title, ...columns(diagram) },
      }),
    );
  }

  async fork(slug: string) {
    const source = await this.find(slug);
    return this.insert({
      title: source.title,
      graph: source.graph as Prisma.InputJsonValue,
      schemaVersion: source.schemaVersion,
      forkedFrom: source.slug,
    });
  }

  /** The edit token is returned here, once; only its hash is stored. */
  private async insert(data: Omit<Prisma.DiagramCreateInput, 'slug' | 'editTokenHash'>) {
    const editToken = newEditToken();
    const row = await this.prisma.diagram.create({
      data: { ...data, slug: newSlug(), editTokenHash: hashToken(editToken) },
    });
    return { ...toPublic(row), editToken };
  }

  private async find(slug: string) {
    const row = SLUG_PATTERN.test(slug)
      ? await this.prisma.diagram.findUnique({ where: { slug } })
      : null;
    if (!row) throw new NotFoundException('No diagram at that link.');
    return row;
  }
}
