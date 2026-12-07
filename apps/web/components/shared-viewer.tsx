'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type SharedDiagram } from '@/lib/api';
import { openInEditor, tokenFor } from '@/lib/share';
import { useStore } from '@/lib/store';
import { Editor } from './editor';

const button =
  'rounded border border-neutral-700 px-2 py-1 text-sm whitespace-nowrap enabled:hover:border-neutral-500 disabled:opacity-40';

function Actions({ shared }: { shared: SharedDiagram }) {
  const [busy, setBusy] = useState(false);
  const [owner] = useState(() => !!tokenFor(window.localStorage, shared.slug));
  const open = async () => {
    setBusy(true);
    try {
      await openInEditor(window.localStorage, shared);
      window.location.assign('/sim'); // a fresh page, so nothing from the viewer carries over
    } catch (error) {
      useStore.getState().setHint((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <>
      <span className="max-w-60 truncate text-sm text-neutral-400" title={shared.title}>
        {shared.title}
      </span>
      <button
        className={`${button} border-sky-700 text-sky-200`}
        disabled={busy}
        onClick={() => void open()}
      >
        {owner ? 'Edit' : 'Fork to edit'}
      </button>
    </>
  );
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: boolean }
  | { status: 'ready'; shared: SharedDiagram };

export function SharedViewer({ slug }: { slug: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    setState({ status: 'loading' });
    api
      .get(slug)
      .then((shared) => {
        if (stale) return;
        useStore.getState().load(shared.diagram, { undoable: false });
        setState({ status: 'ready', shared });
      })
      .catch((error: Error) => {
        const retry = error instanceof ApiError && error.status !== 404;
        if (!stale) setState({ status: 'error', message: error.message, retry });
      });
    return () => {
      stale = true;
    };
  }, [slug, attempt]);

  if (state.status === 'ready') return <Editor view={<Actions shared={state.shared} />} />;
  return (
    <main className="grid h-dvh place-content-center justify-items-center gap-3 p-6 text-center">
      {state.status === 'loading' ? (
        <p role="status" className="text-neutral-400">
          Loading diagram…
        </p>
      ) : (
        <>
          <p role="alert" className="max-w-md whitespace-pre-line">
            {state.message}
          </p>
          <div className="flex gap-2">
            {state.retry && (
              <button className={button} onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            )}
            <a className={button} href="/sim">
              Open the editor
            </a>
          </div>
        </>
      )}
    </main>
  );
}
