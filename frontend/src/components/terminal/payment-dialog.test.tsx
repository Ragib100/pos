import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pickFromSearch } from "@/lib/catalog/lookup";
import { ShortcutProvider } from "@/lib/shortcuts/shortcut-provider";
import { makeLookupItem } from "@/test/fixtures";
import { renderWithIntl } from "@/test/render";

import { addPickedToCart, emptyPosDraft, type PaymentMethodOut } from "@/lib/terminal/pos-cart";

import { PaymentDialog } from "./payment-dialog";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const METHODS: PaymentMethodOut[] = [
  {
    id: "pm-cash",
    code: "cash",
    name: "Cash",
    name_bn: "নগদ",
    requires_reference: false,
    is_active: true,
  },
  {
    id: "pm-bkash",
    code: "bkash",
    name: "bKash",
    name_bn: "বিকাশ",
    requires_reference: true,
    is_active: true,
  },
];

function setup(grandTotal = "156.00") {
  const onCompleted = vi.fn();
  const onShiftRequired = vi.fn();
  const onClose = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ShortcutProvider>{children}</ShortcutProvider>
    </QueryClientProvider>
  );
  const draft = addPickedToCart(emptyPosDraft("req-100"), pickFromSearch(makeLookupItem())).draft;
  const user = userEvent.setup();
  renderWithIntl(
    <Wrapper>
      <PaymentDialog
        draft={draft}
        grandTotal={grandTotal}
        onCompleted={onCompleted}
        onShiftRequired={onShiftRequired}
        onClose={onClose}
      />
    </Wrapper>,
  );
  return { user, onCompleted, onShiftRequired, onClose };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PaymentDialog", () => {
  it("calculates cash change and submits the completed sale", async () => {
    const posted: unknown[] = [];
    fetchMock.mockImplementation(async (input) => {
      const req = input as Request;
      const url = new URL(req.url);
      if (url.pathname === "/api/v1/payment-methods") {
        return json({ results: METHODS, count: METHODS.length, next: null });
      }
      if (url.pathname === "/api/v1/sales" && req.method === "POST") {
        posted.push(await req.json());
        return json(
          {
            id: "sale-1",
            bill_no: "B-001",
            grand_total: "156.00",
            paid_total: "156.00",
            change_given: "44.00",
          },
          201,
        );
      }
      return json({}, 404);
    });

    const { user, onCompleted } = setup("156.00");
    const tendered = await screen.findByLabelText(/Cash tendered/);
    await user.clear(tendered);
    await user.type(tendered, "200");
    expect(screen.getByTestId("pay-change")).toHaveTextContent("44.00");

    await user.click(screen.getByTestId("complete-sale-btn"));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(posted).toHaveLength(1);
    expect((posted[0] as { payments: unknown[] }).payments).toEqual([
      { payment_method_id: "pm-cash", amount: "156.00", tendered: "200.00", confirmed: false },
    ]);
  });

  it("blocks MFS completion until transaction ID and confirmation tick are provided (D-042)", async () => {
    const posted: unknown[] = [];
    fetchMock.mockImplementation(async (input) => {
      const req = input as Request;
      const url = new URL(req.url);
      if (url.pathname === "/api/v1/payment-methods") {
        return json({ results: METHODS, count: METHODS.length, next: null });
      }
      if (url.pathname === "/api/v1/sales" && req.method === "POST") {
        posted.push(await req.json());
        return json(
          {
            id: "sale-2",
            bill_no: "B-002",
            grand_total: "156.00",
            paid_total: "156.00",
            change_given: "0.00",
          },
          201,
        );
      }
      return json({}, 404);
    });

    const { user, onCompleted } = setup("156.00");
    const select = await screen.findByLabelText("Method");
    await user.selectOptions(select, "pm-bkash");

    await user.click(screen.getByTestId("complete-sale-btn"));
    expect(screen.getByText("Enter the transaction ID.")).toBeInTheDocument();
    expect(
      screen.getByText("Confirm the slip or MFS message before completing."),
    ).toBeInTheDocument();
    expect(posted).toHaveLength(0);

    await user.type(screen.getByLabelText(/Transaction ID/), "BK998877");
    await user.click(screen.getByLabelText("I checked the card slip or MFS confirmation message"));
    await user.click(screen.getByTestId("complete-sale-btn"));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect((posted[0] as { payments: unknown[] }).payments).toEqual([
      {
        payment_method_id: "pm-bkash",
        amount: "156.00",
        transaction_ref: "BK998877",
        confirmed: true,
      },
    ]);
  });
});
