import { parseDiagram, type Diagram } from '@sds/shared';
import { api } from './api';

/** Server-side fetch for link previews; null if the diagram cannot be shown. */
export async function loadPreview(
  slug: string,
): Promise<{ title: string; diagram: Diagram } | null> {
  try {
    // Cached briefly, so crawlers do not use up the web server's rate limit.
    const shared = await api.get(slug, { next: { revalidate: 60 } } as RequestInit);
    return { title: shared.title, diagram: parseDiagram(shared.diagram) };
  } catch {
    return null;
  }
}

export const BOX = { width: 168, height: 64 };

/** Scale the editor's positions to fit a frame, never enlarging. */
export function layout(diagram: Diagram, width: number, height: number) {
  const xs = diagram.nodes.map((n) => n.position.x);
  const ys = diagram.nodes.map((n) => n.position.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX + BOX.width;
  const spanY = Math.max(...ys) - minY + BOX.height;
  const scale = Math.min(1, width / spanX, height / spanY);
  const left = (width - spanX * scale) / 2;
  const top = (height - spanY * scale) / 2;
  const boxes = new Map(
    diagram.nodes.map((n) => [
      n.id,
      {
        node: n,
        x: left + (n.position.x - minX) * scale,
        y: top + (n.position.y - minY) * scale,
      },
    ]),
  );
  return { scale, boxes };
}
