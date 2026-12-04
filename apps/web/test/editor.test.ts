import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDiagram, type NodeType } from '@sds/shared';
import { CATALOG, defaultParams, NODE_TYPES } from '@/lib/catalog';
import { convert, fieldsOf, META, type Field } from '@/lib/fields';
import { startAutosave, STORAGE_KEY } from '@/lib/persistence';
import { exportJson, useStore } from '@/lib/store';

const fixtures = new URL('../../../packages/shared/fixtures/', import.meta.url);
const store = () => useStore.getState();
const reset = () => {
  store().load({ schemaVersion: 1, nodes: [], edges: [] }, { undoable: false });
};
const add = (type: NodeType) => {
  store().addNode(type, { x: 0, y: 0 });
  return store().nodes.at(-1)!.id;
};

beforeEach(reset);

describe('graph editing', () => {
  it('adds boxes with defaults and unique ids', () => {
    expect([add('service'), add('service')]).toEqual(['service-1', 'service-2']);
    expect(store().nodes[1]!.data.params).toEqual(defaultParams('service'));
  });

  it('connects, and refuses with a hint', () => {
    const client = add('client');
    const db = add('database');
    store().connect(db, client);
    expect(store().edges).toHaveLength(0);
    expect(store().hint).toMatch(/nothing can connect/);
    store().connect(client, db);
    expect(store().edges).toHaveLength(1);
    expect(store().hint).toBeNull();
  });

  it('undoes and redoes', () => {
    const a = add('client');
    const b = add('service');
    store().connect(a, b);
    store().undo();
    expect(store().edges).toHaveLength(0);
    store().undo();
    expect(store().nodes).toHaveLength(1);
    store().redo();
    store().redo();
    expect(store().edges).toHaveLength(1);
    store().undo();
    add('cache');
    expect(store().future).toHaveLength(0);
  });
});

describe('import and export', () => {
  it.each(readdirSync(fixtures))('round-trips %s exactly', (file) => {
    const json = JSON.parse(readFileSync(new URL(file, fixtures), 'utf8'));
    store().load(json);
    const exported = exportJson();
    expect(JSON.parse(exported)).toEqual(parseDiagram(json));
    reset();
    store().load(JSON.parse(exported));
    expect(exportJson()).toBe(exported);
  });

  it('leaves the graph alone when the input is invalid', () => {
    add('client');
    expect(() => store().load({ schemaVersion: 99 })).toThrow(/Invalid diagram/);
    expect(store().nodes).toHaveLength(1);
  });
});

describe('autosave', () => {
  const memory = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('saves after a change and restores it', () => {
    const storage = memory();
    const stop = startAutosave(storage);
    add('queue');
    vi.advanceTimersByTime(400);
    stop();
    reset();
    startAutosave(storage)();
    expect(store().nodes.map((n) => n.id)).toEqual(['queue-1']);
    expect(store().past).toHaveLength(0);
  });

  it('flushes a pending save when stopped', () => {
    const storage = memory();
    const stop = startAutosave(storage);
    add('cache');
    stop();
    expect(storage.data.get(STORAGE_KEY)).toContain('cache-1');
  });

  it('keeps a copy of a saved diagram it cannot read', () => {
    const storage = memory({ [STORAGE_KEY]: '{oops' });
    startAutosave(storage)();
    expect(storage.data.get('sds:diagram-unreadable')).toBe('{oops');
    expect(store().hint).toMatch(/Could not read/);
  });
});

describe('inspector fields', () => {
  const keys = (fields: Field[]): string[] =>
    fields.flatMap((f) => [f.key, ...(f.kind === 'group' ? keys(f.fields) : [])]);

  it.each(NODE_TYPES)('covers and labels every %s parameter', (type) => {
    const all = keys(fieldsOf(CATALOG[type].schema));
    const params = defaultParams(type) as Record<string, unknown>;
    for (const key of Object.keys(params)) expect(all).toContain(key);
    for (const key of all) expect(META[key], key).toBeDefined();
  });

  it('includes the optional cache limit', () => {
    expect(fieldsOf(CATALOG.cache.schema)).toContainEqual({
      kind: 'number',
      key: 'capacity',
      optional: true,
    });
  });

  it.each(['constant', 'uniform', 'exponential', 'normal', 'lognormal'] as const)(
    'converts to a valid %s distribution',
    (type) => {
      for (const value of [0, 20]) {
        const d = convert({ type: 'constant', value }, type);
        expect(() =>
          parseDiagram({
            schemaVersion: 1,
            nodes: [{ id: 's', type: 'service', params: { serviceTime: d } }],
            edges: [],
          }),
        ).not.toThrow();
      }
    },
  );
});
