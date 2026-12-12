import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShortcutProvider } from "@/lib/shortcuts/shortcut-provider";
import { LOCK_STORAGE_KEY } from "@/lib/terminal/screen-lock";
import { makeMe } from "@/test/fixtures";
import { renderWithIntl } from "@/test/render";

import { LockButton, ScreenLockProvider } from "./screen-lock";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/pos" }));

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function renderLock(idleMinutes = 5) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["auth", "me"], makeMe());
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ShortcutProvider>{children}</ShortcutProvider>
    </QueryClientProvider>
  );
  return renderWithIntl(
    <Wrapper>
      <ScreenLockProvider idleMinutes={idleMinutes}>
        <p>Bill with 3 lines</p>
        <LockButton />
      </ScreenLockProvider>
    </Wrapper>,
  );
}

describe("ScreenLockProvider", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchMock.mockReset();
    replace.mockReset();
  });

  it("locks with the button, keeps the page underneath and unlocks with the right PIN", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    renderLock();

    await user.click(screen.getByRole("button", { name: "Lock" }));
    const dialog = screen.getByRole("dialog", { name: "Screen locked" });
    expect(dialog).toBeInTheDocument();
    expect(localStorage.getItem(LOCK_STORAGE_KEY)).toBe("1");
    // The bill stays mounted (kept), but cannot be reached.
    expect(screen.getByText("Bill with 3 lines", { selector: "p" })).toBeInTheDocument();

    await user.keyboard("1234{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const request = fetchMock.mock.calls[0]![0] as Request;
    expect(request.url).toMatch(/\/api\/v1\/auth\/verify-pin$/);
    expect(await request.json()).toEqual({ pin: "1234" });
    expect(localStorage.getItem(LOCK_STORAGE_KEY)).toBeNull();
  });

  it("shows the wrong-PIN and locked-PIN messages and stays locked", async () => {
    const user = userEvent.setup();
    localStorage.setItem(LOCK_STORAGE_KEY, "1");
    fetchMock
      .mockImplementationOnce(async () =>
        json(401, { error: { code: "AUTH_INVALID_CREDENTIALS", message: "x", details: {} } }),
      )
      .mockImplementationOnce(async () =>
        json(423, {
          error: {
            code: "AUTH_LOCKED",
            message: "Locked",
            details: { locked_until: "2026-12-12T08:30:00Z" },
          },
        }),
      );
    renderLock();

    // Locked from storage, as after a refresh.
    expect(screen.getByRole("dialog", { name: "Screen locked" })).toBeInTheDocument();
    await user.keyboard("9999{Enter}");
    expect(await screen.findByText("Wrong PIN. Try again.")).toBeInTheDocument();
    await user.keyboard("9999{Enter}");
    expect(
      await screen.findByText(/Too many wrong PINs\. Try again after 2:30/),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("locks by itself after the idle time", () => {
    vi.useFakeTimers();
    renderLock(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole("dialog", { name: "Screen locked" })).toBeInTheDocument();
  });

  it("signs out to PIN sign-in", async () => {
    const user = userEvent.setup();
    localStorage.setItem(LOCK_STORAGE_KEY, "1");
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    renderLock();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/pos/pin"));
    expect(localStorage.getItem(LOCK_STORAGE_KEY)).toBeNull();
  });
});
