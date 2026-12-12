import "fake-indexeddb/auto";

import { act, renderHook, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import {
  clearDraft,
  loadDraft,
  newClientRequestId,
  resetDraftStoreForTests,
  saveDraft,
} from "./draft-store";
import { useDraft } from "./use-draft";

beforeEach(() => {
  // A fresh, empty IndexedDB per test.
  globalThis.indexedDB = new IDBFactory();
  resetDraftStoreForTests();
});

type Bill = { requestId: string; lines: { sku: string; quantity: string }[] };

describe("draft store", () => {
  it("saves, loads and clears", async () => {
    await saveDraft("sale:r1", { lines: [1] }, 1);
    expect(await loadDraft("sale:r1", 1)).toEqual({ lines: [1] });
    await clearDraft("sale:r1");
    expect(await loadDraft("sale:r1", 1)).toBeUndefined();
  });

  it("drops a draft saved with another shape version", async () => {
    await saveDraft("sale:r1", { old: true }, 1);
    expect(await loadDraft("sale:r1", 2)).toBeUndefined();
    expect(await loadDraft("sale:r1", 1)).toBeUndefined();
  });

  it("makes unique request IDs", () => {
    expect(newClientRequestId()).not.toBe(newClientRequestId());
  });
});

describe("useDraft", () => {
  const empty: Bill = { requestId: "req-1", lines: [] };

  it("restores a bill after a reload, with the same request ID", async () => {
    const first = renderHook(() => useDraft<Bill>("sale:r1", empty));
    await waitFor(() => expect(first.result.current[2].ready).toBe(true));
    act(() =>
      first.result.current[1]((bill) => ({ ...bill, lines: [{ sku: "RICE-5", quantity: "2" }] })),
    );
    await first.result.current[2].flush();
    first.unmount();

    // "Refresh": a new component with a new default request ID.
    const second = renderHook(() => useDraft<Bill>("sale:r1", { requestId: "req-2", lines: [] }));
    await waitFor(() => expect(second.result.current[2].ready).toBe(true));
    expect(second.result.current[0]).toEqual({
      requestId: "req-1",
      lines: [{ sku: "RICE-5", quantity: "2" }],
    });
  });

  it("clears the stored draft after the sale", async () => {
    const hook = renderHook(() => useDraft<Bill>("sale:r1", empty));
    await waitFor(() => expect(hook.result.current[2].ready).toBe(true));
    act(() => hook.result.current[1]({ ...empty, lines: [{ sku: "OIL-1L", quantity: "1" }] }));
    await act(() => hook.result.current[2].clear());
    expect(hook.result.current[0]).toEqual(empty);
    expect(await loadDraft("sale:r1", 1)).toBeUndefined();
  });

  it("keeps drafts of different registers apart", async () => {
    await saveDraft("sale:r1", { requestId: "a", lines: [] }, 1);
    const hook = renderHook(() => useDraft<Bill>("sale:r2", empty));
    await waitFor(() => expect(hook.result.current[2].ready).toBe(true));
    expect(hook.result.current[0]).toEqual(empty);
  });
});
