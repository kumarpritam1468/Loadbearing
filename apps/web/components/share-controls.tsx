'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TITLE, save, shareUrl } from '@/lib/share';
import { linkOf, useStore, type Link } from '@/lib/store';
import { inputClass } from './inputs';

const button =
  'rounded border border-neutral-700 px-2 py-1 text-sm whitespace-nowrap enabled:hover:border-neutral-500 disabled:opacity-40';

export function ShareControls() {
  const empty = useStore((s) => s.nodes.length === 0);
  const link = useStore(linkOf);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState<Link | null>(null);
  const [copied, setCopied] = useState(false);
  const [title, setTitle] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (shared && !dialog.current!.open) dialog.current!.showModal();
  }, [shared]);

  const run = async (name: string | undefined, then: (saved: Link) => void) => {
    setBusy(true);
    try {
      then(await save(window.localStorage, name));
    } catch (error) {
      dialog.current?.close();
      useStore.getState().setHint(`Not saved. ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const show = (saved: Link) => {
    setTitle(saved.title);
    setCopied(false);
    setShared(saved);
  };

  const url = shared ? shareUrl(window.location.origin, shared.slug) : '';

  return (
    <>
      <button
        className={button}
        disabled={busy || empty}
        title={link ? `Saved as “${link.title}”` : 'Save to the server'}
        onClick={() =>
          void run(undefined, () => useStore.getState().setHint('Saved to the server.'))
        }
      >
        {busy ? 'Saving…' : 'Save'}
      </button>
      <button className={button} disabled={busy || empty} onClick={() => void run(undefined, show)}>
        Share
      </button>
      <dialog
        ref={dialog}
        onClose={() => setShared(null)}
        aria-label="Share"
        className="m-auto w-full max-w-lg rounded-xl border border-neutral-700 bg-neutral-950 p-4 text-neutral-100 backdrop:bg-black/60"
      >
        <h2 className="text-base font-semibold">Share this diagram</h2>
        <p className="mb-3 text-xs text-neutral-400">
          Anyone with the link can view, run and fork it. Only this browser can change it. Later
          edits reach the link when you press Save.
        </p>
        <form
          className="mb-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(title, show);
          }}
        >
          <input
            aria-label="Title"
            className={`${inputClass} min-w-0 flex-1`}
            maxLength={120}
            placeholder={DEFAULT_TITLE}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className={button} disabled={busy}>
            Rename
          </button>
        </form>
        <div className="flex gap-2">
          <input
            aria-label="Link"
            readOnly
            className={`${inputClass} min-w-0 flex-1`}
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <button
            className={button}
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <button className={`${button} mt-3`} onClick={() => dialog.current?.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
