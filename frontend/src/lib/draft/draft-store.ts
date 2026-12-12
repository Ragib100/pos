import { createStore, del, get, set, type UseStore } from "idb-keyval";

/**
 * Local draft storage (F1-00): a bill in progress survives a refresh, a crash or a power cut
 * (FR-S-13, PAGES.md PG-40 "Draft protection"). IndexedDB, not localStorage: it is written
 * asynchronously, holds structured data and is not limited to a few megabytes.
 *
 * This is retry safety only, not offline selling (D-028): the draft keeps its client_request_id,
 * so sending it again after a failure creates the document once (D-032).
 */
export type StoredDraft<T> = {
  value: T;
  /** Bump when the draft's shape changes; older drafts are dropped instead of misread. */
  version: number;
  savedAt: string;
};

let store: UseStore | null | undefined;

function draftStore(): UseStore | null {
  if (store === undefined) {
    store = typeof indexedDB === "undefined" ? null : createStore("pos-drafts", "drafts");
  }
  return store;
}

/** Only for tests: forget the cached store so a fresh IndexedDB is picked up. */
export function resetDraftStoreForTests() {
  store = undefined;
}

const memory = new Map<string, StoredDraft<unknown>>();

export async function loadDraft<T>(key: string, version: number): Promise<T | undefined> {
  const db = draftStore();
  const stored = (db ? await get<StoredDraft<T>>(key, db) : memory.get(key)) as
    StoredDraft<T> | undefined;
  if (!stored) return undefined;
  if (stored.version !== version) {
    await clearDraft(key);
    return undefined;
  }
  return stored.value;
}

export async function saveDraft<T>(key: string, value: T, version: number): Promise<void> {
  const stored: StoredDraft<T> = { value, version, savedAt: new Date().toISOString() };
  const db = draftStore();
  if (db) await set(key, stored, db);
  else memory.set(key, stored);
}

export async function clearDraft(key: string): Promise<void> {
  const db = draftStore();
  if (db) await del(key, db);
  else memory.delete(key);
}

/** A new idempotency key for a stock or money document (D-032). */
export function newClientRequestId(): string {
  return crypto.randomUUID();
}
