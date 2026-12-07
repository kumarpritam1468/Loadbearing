import { forkDiagram } from '@/lib/server/diagrams';
import { respond } from '@/lib/server/http';
import { limitWrites } from '@/lib/server/rate-limit';

export function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return respond(async () => {
    await limitWrites(request);
    return forkDiagram((await params).slug);
  }, 201);
}
