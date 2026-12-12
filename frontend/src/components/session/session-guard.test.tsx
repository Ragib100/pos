import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeMe } from "@/test/fixtures";
import { renderWithIntl } from "@/test/render";

import { SessionGuard } from "./session-guard";

const replace = vi.fn();
let pathname = "/pos";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
}));

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function renderGuard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderWithIntl(
    <Wrapper>
      <SessionGuard>
        <p>Sales screen</p>
      </SessionGuard>
    </Wrapper>,
  );
}

describe("SessionGuard", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    pathname = "/pos";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    replace.mockReset();
  });

  it("shows the page when the session may stay", async () => {
    fetchMock.mockImplementation(async () => json(200, makeMe()));
    renderGuard();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your session");
    expect(await screen.findByText("Sales screen")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends an ended session to sign-in and back here afterwards", async () => {
    fetchMock.mockImplementation(async () =>
      json(401, { error: { code: "AUTH_SESSION_ENDED", message: "Signed out.", details: {} } }),
    );
    renderGuard();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?next=%2Fpos"));
    expect(screen.queryByText("Sales screen")).not.toBeInTheDocument();
  });

  it("sends a session without a context to the context choice", async () => {
    fetchMock.mockImplementation(async () => json(200, makeMe({ context: null })));
    renderGuard();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/select-context"));
    expect(screen.queryByText("Sales screen")).not.toBeInTheDocument();
  });

  it("shows a server error with its request ID and a retry button", async () => {
    fetchMock.mockImplementation(async () =>
      json(500, {
        error: { code: "INTERNAL", message: "Boom", details: {}, request_id: "req-42" },
      }),
    );
    renderGuard();
    // useMe retries a server error once before giving up.
    expect(
      await screen.findByText("Reference for support: req-42", {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
