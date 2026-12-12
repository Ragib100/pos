import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useIdleTimer } from "./use-idle-timer";

describe("useIdleTimer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fires after the idle time and restarts on activity", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimer(5 * 60_000, onIdle));

    act(() => vi.advanceTimersByTime(4 * 60_000));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    });
    act(() => vi.advanceTimersByTime(4 * 60_000));
    expect(onIdle).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(60_000));
    expect(onIdle).toHaveBeenCalledOnce();
  });

  it("does nothing while disabled", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimer(1000, onIdle, false));
    act(() => vi.advanceTimersByTime(10_000));
    expect(onIdle).not.toHaveBeenCalled();
  });
});
