"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { clearDraft, loadDraft, saveDraft } from "./draft-store";

/**
 * State that is mirrored to IndexedDB on every change and restored on the next load.
 *   const [bill, setBill, { ready, clear }] = useDraft(`sale:${registerId}`, emptyBill, 1);
 * Until `ready` is true the value is `initial`; screens should not accept input before then, or the
 * restored draft would overwrite it. `clear()` removes the stored draft (after the sale completes).
 */
export function useDraft<T>(key: string, initial: T, version = 1) {
  const [value, setValue] = useState<T>(initial);
  const slot = `${key}@${version}`;
  // The draft slot whose stored value has been loaded; `ready` until the key or version changes.
  const [loadedSlot, setLoadedSlot] = useState<string | null>(null);
  const ready = loadedSlot === slot;
  const initialRef = useRef(initial);
  const loadedKey = useRef<string | null>(null);
  // Writes go one after another, so an older value never lands after a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    loadedKey.current = null;
    loadDraft<T>(key, version)
      .catch(() => undefined)
      .then((stored) => {
        if (cancelled) return;
        setValue(stored === undefined ? initialRef.current : stored);
        loadedKey.current = key;
        setLoadedSlot(`${key}@${version}`);
      });
    return () => {
      cancelled = true;
    };
  }, [key, version]);

  const update = useCallback(
    (next: T | ((previous: T) => T)) => {
      setValue((previous) => {
        const resolved = typeof next === "function" ? (next as (previous: T) => T)(previous) : next;
        if (loadedKey.current === key) {
          queue.current = queue.current
            .then(() => saveDraft(key, resolved, version))
            .catch((error) => console.error("Could not save the draft", error));
        }
        return resolved;
      });
    },
    [key, version],
  );

  const clear = useCallback(async () => {
    setValue(initialRef.current);
    queue.current = queue.current.then(() => clearDraft(key));
    await queue.current;
  }, [key]);

  /** Resolves when every pending write has reached storage (tests, and before navigating away). */
  const flush = useCallback(() => queue.current, []);

  return [value, update, { ready, clear, flush }] as const;
}
