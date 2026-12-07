import { api, ApiError } from './api';
import { toDiagram } from './diagram';
import { INCOMING_KEY } from './persistence';
import { linkOf, useStore, type Link } from './store';

export const TOKENS_KEY = 'sds:tokens';
export const DEFAULT_TITLE = 'Untitled diagram';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Edit tokens by slug. Whoever holds one may overwrite that diagram, so they stay in this browser. */
function tokens(storage: Storage): Record<string, string> {
  try {
    return JSON.parse(storage.getItem(TOKENS_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export const tokenFor = (storage: Storage, slug: string): string | undefined =>
  tokens(storage)[slug];

const keepToken = (storage: Storage, slug: string, token: string) =>
  storage.setItem(TOKENS_KEY, JSON.stringify({ ...tokens(storage), [slug]: token }));

/** Update the server copy of the canvas, or create one if there is none we may write to. */
export async function save(storage: Storage, title?: string): Promise<Link> {
  const state = useStore.getState();
  const { doc } = state;
  const link = linkOf(state);
  const diagram = toDiagram(state);
  const name = title?.trim() || link?.title || DEFAULT_TITLE;

  let slug: string | undefined;
  const token = link && tokenFor(storage, link.slug);
  if (link && token) {
    try {
      slug = (await api.update(link.slug, token, name, diagram)).slug;
    } catch (error) {
      // Gone from the server, or not ours: make a new one.
      if (!(error instanceof ApiError && (error.status === 403 || error.status === 404))) {
        throw error;
      }
    }
  }
  if (!slug) {
    const created = await api.create(name, diagram);
    keepToken(storage, created.slug, created.editToken);
    slug = created.slug;
  }
  const saved = { slug, title: name };
  // Recorded against the document that was sent, even if another was opened meanwhile.
  useStore.setState((s) => ({ links: { ...s.links, [doc]: saved } }));
  return saved;
}

export const shareUrl = (origin: string, slug: string) => `${origin}/d/${slug}`;

/** Hand a shared diagram to the editor: as it is if this browser may edit it, else as a fork. */
export async function openInEditor(
  storage: Storage,
  shared: { slug: string; title: string; diagram: unknown },
): Promise<void> {
  let target = shared;
  if (!tokenFor(storage, shared.slug)) {
    const fork = await api.fork(shared.slug);
    keepToken(storage, fork.slug, fork.editToken);
    target = fork;
  }
  const { slug, title, diagram } = target;
  storage.setItem(INCOMING_KEY, JSON.stringify({ slug, title, diagram }));
}
