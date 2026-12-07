import { getDiagram, updateBodySchema, updateDiagram } from '@/lib/server/diagrams';
import { bearer, readBody, respond } from '@/lib/server/http';
import { limitWrites } from '@/lib/server/rate-limit';

type Context = { params: Promise<{ slug: string }> };

export function GET(_request: Request, { params }: Context) {
  return respond(async () => getDiagram((await params).slug));
}

export function PUT(request: Request, { params }: Context) {
  return respond(async () => {
    await limitWrites(request);
    const body = await readBody(request, updateBodySchema);
    return updateDiagram((await params).slug, bearer(request), body);
  });
}
