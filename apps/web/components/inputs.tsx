'use client';

import { useState } from 'react';

export const inputClass =
  'w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-sm focus:border-sky-500 focus:outline-none';

/**
 * Keeps the typed text until Enter or blur, so one edit is one undo step. `onCommit` returns
 * an error message to show, or null if the value was accepted.
 */
export function DraftInput({
  label,
  value,
  unit,
  inputMode = 'decimal',
  onCommit,
}: {
  label: string;
  value: string;
  unit?: string;
  inputMode?: 'decimal' | 'text';
  onCommit: (text: string) => string | null;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  // The value changed underneath us (undo, import): drop the stale draft and error.
  if (seen !== value) {
    setSeen(value);
    setDraft(null);
    setError(null);
  }

  const commit = () => {
    if (draft === null || draft === value) {
      setDraft(null);
      return setError(null);
    }
    const message = onCommit(draft);
    setError(message);
    if (!message) setDraft(null);
  };

  return (
    <label className="block">
      <span className="mb-0.5 flex justify-between text-xs text-neutral-400">
        <span>{label}</span>
        {unit && <span className="text-neutral-600">{unit}</span>}
      </span>
      <input
        className={`${inputClass} ${error ? 'border-red-500' : ''}`}
        inputMode={inputMode}
        value={draft ?? value}
        aria-invalid={!!error}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setDraft(null);
            setError(null);
          }
        }}
      />
      {error && <span className="mt-0.5 block text-xs text-red-400">{error}</span>}
    </label>
  );
}

export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-xs text-neutral-400">{label}</span>
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

/** Parse a number typed by a person; NaN for blank or junk. */
export const toNumber = (text: string) => (text.trim() === '' ? NaN : Number(text));
