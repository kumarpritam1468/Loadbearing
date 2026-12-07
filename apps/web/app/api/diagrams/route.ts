import { createBodySchema, createDiagram } from '@/lib/server/diagrams';
import { readBody, respond } from '@/lib/server/http';
import { limitWrites } from '@/lib/server/rate-limit';

export function POST(request: Request) {
  return respond(async () => {
    await limitWrites(request);
    return createDiagram(await readBody(request, createBodySchema));
  }, 201);
}
