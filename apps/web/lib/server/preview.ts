import { parseDiagram, type Diagram } from '@sds/shared';
import { cache } from 'react';
import { getDiagram } from './diagrams';

/** For link previews; null if the diagram cannot be shown. */
export const loadPreview = cache(
  async (slug: string): Promise<{ title: string; diagram: Diagram } | null> => {
    try {
      const shared = await getDiagram(slug);
      return { title: shared.title, diagram: parseDiagram(shared.diagram) };
    } catch {
      return null;
    }
  },
);
