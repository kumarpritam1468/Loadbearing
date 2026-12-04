import { toDiagram } from './diagram';
import { useStore } from './store';

export const STORAGE_KEY = 'sds:diagram';
const BACKUP_KEY = 'sds:diagram-unreadable';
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
      useStore.getState().load(JSON.parse(saved), { undoable: false });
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
    } catch {
      useStore.getState().setHint('Autosave failed. Export the diagram to keep your work.');
    }
  };
  const unsubscribe = useStore.subscribe((s, previous) => {
    if (
      s.nodes === previous.nodes &&
      s.edges === previous.edges &&
      s.settings === previous.settings
    )
      return;
    clearTimeout(timer);
    timer = setTimeout(save, DELAY_MS);
  });

  return () => {
    unsubscribe();
    if (timer !== undefined) save();
  };
}
