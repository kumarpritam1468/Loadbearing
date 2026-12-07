import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDiagram } from '@sds/shared';
import { INCOMING_KEY, startAutosave } from '@/lib/persistence';
import { layout } from '@/lib/preview';
import { openInEditor, save, tokenFor } from '@/lib/share';
import { linkOf, useStore } from '@/lib/store';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
const slugOf = (c: string) => c.repeat(21);
const diagram = {
  schemaVersion: 1,
  nodes: [{ id: 'client-1', type: 'client', position: { x: 0, y: 0 } }],
  edges: [],
};

/** Records calls and answers them in order. */
function server(...answers: { status?: number; body?: object }[]) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(`${init.method ?? 'GET'} ${new URL(url).pathname}`);
    const { status = 200, body = {} } = answers.shift()!;
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

beforeEach(() => useStore.getState().load(diagram, { undoable: false }));
afterEach(() => vi.unstubAllGlobals());

describe('saving', () => {
  it('creates once, then updates the same diagram', async () => {
    const storage = memory();
    const slug = slugOf('a');
    const calls = server({ body: { slug, editToken: 'secret' } }, { body: { slug } });

    await save(storage, 'Mine');
    await save(storage);

    expect(calls).toEqual(['POST /diagrams', `PUT /diagrams/${slug}`]);
    expect(tokenFor(storage, slug)).toBe('secret');
    expect(linkOf(useStore.getState())).toEqual({ slug, title: 'Mine' });
  });

  it('makes a new copy when the old one is gone', async () => {
    const storage = memory();
    server(
      { body: { slug: slugOf('a'), editToken: 't' } },
      { status: 404 },
      { body: { slug: slugOf('b'), editToken: 'u' } },
    );
    await save(storage);
    expect((await save(storage)).slug).toBe(slugOf('b'));
  });

  it('never saves an imported diagram over the previous one, and undo restores the link', async () => {
    const storage = memory();
    server({ body: { slug: slugOf('a'), editToken: 't' } });
    await save(storage);

    useStore.getState().load(diagram);
    expect(linkOf(useStore.getState())).toBeUndefined();
    useStore.getState().undo();
    expect(linkOf(useStore.getState())?.slug).toBe(slugOf('a'));
    useStore.getState().clear();
    expect(linkOf(useStore.getState())).toBeUndefined();
  });

  it('reports a rate limit in plain words and keeps no link', async () => {
    server({ status: 429 });
    await expect(save(memory())).rejects.toThrow('Too many requests');
    expect(linkOf(useStore.getState())).toBeUndefined();
  });
});

describe('opening a shared diagram', () => {
  it('forks when this browser has no token, and keeps the previous work one undo away', async () => {
    const storage = memory();
    const previous = {
      ...diagram,
      nodes: [{ id: 'service-1', type: 'service', position: { x: 0, y: 0 } }],
    };
    storage.setItem('sds:diagram', JSON.stringify(parseDiagram(previous)));
    const calls = server({
      body: { slug: slugOf('f'), editToken: 't', title: 'Theirs', diagram },
    });

    await openInEditor(storage, { slug: slugOf('a'), title: 'Theirs', diagram });
    expect(calls).toEqual([`POST /diagrams/${slugOf('a')}/fork`]);

    const stop = startAutosave(storage);
    expect(useStore.getState().nodes[0]!.data.kind).toBe('client');
    expect(linkOf(useStore.getState())?.slug).toBe(slugOf('f'));
    expect(storage.getItem(INCOMING_KEY)).toBe('');
    useStore.getState().undo();
    expect(useStore.getState().nodes[0]!.data.kind).toBe('service');
    stop();
  });
});

describe('schema versions and previews', () => {
  it('explains a diagram from a newer app', () => {
    expect(() => parseDiagram({ ...diagram, schemaVersion: 2 })).toThrow('newer version');
  });

  it('fits every box inside the preview frame', () => {
    const wide = parseDiagram({
      ...diagram,
      nodes: [diagram.nodes[0], { id: 'db', type: 'database', position: { x: 4000, y: 900 } }],
    });
    for (const { x, y } of layout(wide, 1100, 440).boxes.values()) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1100);
      expect(y).toBeLessThan(440);
    }
  });
});
