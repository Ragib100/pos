import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LookupItem } from "@/lib/catalog/lookup";
import { ShortcutProvider } from "@/lib/shortcuts/shortcut-provider";
import { makeLookupItem } from "@/test/fixtures";
import { renderWithIntl } from "@/test/render";

import { ProductLookup } from "./product-lookup";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Answers lookups from a small catalog: `barcodes` by code, the rest by name or SKU. */
function serve(catalog: LookupItem[], barcodes: Record<string, LookupItem> = {}) {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    const barcode = url.searchParams.get("barcode");
    if (barcode !== null) return json(barcodes[barcode] ? [barcodes[barcode]] : []);
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    return json(
      catalog.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.name_bn ?? "").includes(q) ||
          item.sku.toLowerCase().includes(q),
      ),
    );
  });
}

const rice = makeLookupItem();
const oil = makeLookupItem({
  variant_id: "v-oil",
  product_id: "p-oil",
  name: "Rice Bran Oil 1L",
  name_bn: "রাইস ব্র্যান তেল ১ লি.",
  sku: "OIL-1L",
  price: "185.00",
  unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
  stock_on_hand: "0.000",
});
const shirt = (size: string) =>
  makeLookupItem({
    variant_id: `v-polo-${size}`,
    product_id: "p-polo",
    name: "Polo Shirt",
    name_bn: null,
    sku: `POLO-${size}`,
    option_values: { size },
    unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    stock_on_hand: null,
  });

function setup(props: Partial<Parameters<typeof ProductLookup>[0]> = {}) {
  const onPick = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ShortcutProvider>{children}</ShortcutProvider>
    </QueryClientProvider>
  );
  renderWithIntl(
    <Wrapper>
      <ProductLookup onPick={onPick} {...props} />
      <button type="button">elsewhere</button>
    </Wrapper>,
  );
  return { onPick, user: userEvent.setup(), box: screen.getByRole("combobox") };
}

const requests = () =>
  fetchMock.mock.calls.map(([input]) => new URL((input as Request).url).search);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("ProductLookup", () => {
  it("a scan (code + Enter) adds the barcode match at once and clears the box", async () => {
    serve([rice], { "8901234567890": { ...rice, barcode_unit_id: null } });
    const { onPick, user, box } = setup();
    await user.type(box, "8901234567890{Enter}");
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    expect(onPick.mock.calls[0][0]).toMatchObject({
      unitId: "u-kg",
      quantity: null,
      source: "barcode",
    });
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    expect(requests()[0]).toContain("barcode=8901234567890");
  });

  it("a weighing-scale label brings its weight (D-046)", async () => {
    const weighed = makeLookupItem({ is_weighted: true, scale_quantity: "0.750" });
    serve([], { "2100042007505": weighed });
    const { onPick, user, box } = setup();
    await user.type(box, "২১০০০৪২০০৭৫০৫{Enter}");
    await waitFor(() => expect(onPick).toHaveBeenCalled());
    expect(onPick.mock.calls[0][0]).toMatchObject({ quantity: "0.750" });
  });

  it("an unknown code shows a clear message and keeps the code selected for the next scan", async () => {
    serve([rice]);
    const { onPick, user, box } = setup();
    await user.type(box, "999999{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No product has the barcode or SKU 999999.",
    );
    expect(onPick).not.toHaveBeenCalled();
    expect(requests()).toEqual(["?barcode=999999", "?q=999999&limit=20"]);
  });

  it("a typed SKU that is not a barcode is found by exact SKU", async () => {
    serve([rice, oil]);
    const { onPick, user, box } = setup();
    await user.type(box, "oil-1l{Enter}");
    await waitFor(() => expect(onPick).toHaveBeenCalled());
    expect(onPick.mock.calls[0][0]).toMatchObject({
      item: { variant_id: "v-oil" },
      source: "search",
    });
  });

  it("typing a name searches after a pause; arrows and Enter pick", async () => {
    serve([rice, oil]);
    const { onPick, user, box } = setup();
    await user.type(box, "r");
    expect(fetchMock).not.toHaveBeenCalled(); // under the minimum length
    await user.type(box, "i");
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onPick.mock.calls[0][0]).toMatchObject({
      item: { variant_id: "v-oil" },
      unitId: "u-pcs",
    });
    expect(box).toHaveValue("");
  });

  it("searches Bangla names and shows them in Bangla", async () => {
    serve([rice, oil]);
    const { user, box } = setup();
    await user.type(box, "চাল");
    expect(await screen.findByRole("option")).toHaveTextContent("Miniket Rice");
  });

  it("a product with variants opens the variant picker; ← goes back; Esc clears", async () => {
    serve([shirt("M"), shirt("L"), rice]);
    const { onPick, user, box } = setup();
    await user.type(box, "polo");
    const group = await screen.findByRole("option", { name: /Polo Shirt/ });
    expect(group).toHaveTextContent("2 variants");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Choose a variant of Polo Shirt")).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      expect.stringContaining("M"),
      expect.stringContaining("L"),
    ]);
    await user.keyboard("{ArrowLeft}");
    expect(screen.queryByText("Choose a variant of Polo Shirt")).not.toBeInTheDocument();
    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    expect(onPick.mock.calls[0][0]).toMatchObject({ item: { variant_id: "v-polo-L" } });

    await user.type(box, "rice");
    await screen.findByRole("option");
    await user.keyboard("{Escape}");
    expect(box).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("sends the attached customer so prices follow their group", async () => {
    serve([rice]);
    const { user, box } = setup({ customerId: "c-7" });
    await user.type(box, "rice");
    await screen.findByRole("option");
    expect(requests()[0]).toContain("customer_id=c-7");
  });

  it("the focus key brings the cursor back", async () => {
    serve([]);
    const { user, box } = setup({ focusKey: "F3" });
    await user.click(screen.getByRole("button", { name: "elsewhere" }));
    expect(box).not.toHaveFocus();
    await user.keyboard("{F3}");
    expect(box).toHaveFocus();
  });

  it("shows a failure without picking", async () => {
    fetchMock.mockResolvedValue(json({ error: { code: "INTERNAL", message: "x" } }, 500));
    const { onPick, user, box } = setup();
    await user.type(box, "8901234567890{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Search did not work");
    expect(onPick).not.toHaveBeenCalled();
  });
});
