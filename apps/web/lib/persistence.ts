import { toDiagram } from './diagram';
import { SCENARIO_KEY } from './scenario';
import { linkOf, useStore, type Link } from './store';

export const STORAGE_KEY = 'sds:diagram';
const BACKUP_KEY = 'sds:diagram-unreadable';
export const LINK_KEY = 'sds:link';
/** A shared diagram on its way into the editor. */
export const INCOMING_KEY = 'sds:incoming';
const DELAY_MS = 300;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/**
 * Restore the saved diagram, then save after every change. Returns a function that
 * flushes any pending save and stops.
 */
export function startAutosave(storage: Storage): () => void {
  const saved = storage.getItem(STORAGE_KEY);
  if (saved !== null) {
    try {
      // Skip when the canvas already shows it (a remount), which keeps undo history.
      if (saved !== JSON.stringify(toDiagram(useStore.getState()))) {
        useStore.getState().load(JSON.parse(saved), { undoable: false });
      }
      const link = JSON.parse(storage.getItem(LINK_KEY) || 'null') as Link | null;
      if (link) useStore.getState().setLink(link);
    } catch {
      // Keep the unreadable text so autosave does not destroy it.
      storage.setItem(BACKUP_KEY, saved);
      useStore
        .getState()
        .setHint(`Could not read the saved diagram. A copy is in "${BACKUP_KEY}".`);
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(toDiagram(useStore.getState())));
      storage.setItem(LINK_KEY, JSON.stringify(linkOf(useStore.getState()) ?? null));
    } catch {
      useStore.getState().setHint('Autosave failed. Export the diagram to keep your work.');
    }
  };
  const unsubscribe = useStore.subscribe((s, previous) => {
    if (
      s.nodes === previous.nodes &&
      s.edges === previous.edges &&
      s.settings === previous.settings &&
      linkOf(s) === linkOf(previous)
    )
      return;
    clearTimeout(timer);
    timer = setTimeout(save, DELAY_MS);
  });

  const incoming = storage.getItem(INCOMING_KEY);
  if (incoming) {
    storage.setItem(INCOMING_KEY, '');
    try {
      const { diagram, slug, title } = JSON.parse(incoming) as Link & { diagram: unknown };
      useStore.getState().load(diagram); // undoable, so earlier work is not lost
      useStore.getState().setLink({ slug, title });
      storage.setItem(SCENARIO_KEY, '');
      save();
      if (saved !== null) {
        useStore.getState().setHint('Your previous diagram is one Undo away.');
      }
    } catch (error) {
      useStore.getState().setHint(`Could not open that diagram. ${(error as Error).message}`);
    }
  }

  return () => {
    unsubscribe();
    if (timer !== undefined) save();
  };
}
