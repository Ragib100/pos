import { describe, expect, it } from "vitest";

import { pickFromSearch } from "@/lib/catalog/lookup";
import { makeLookupItem } from "@/test/fixtures";

import {
  grLineFromPicked,
  grLinesFromPO,
  grLineTotal,
  grTotals,
  isReceivablePO,
  toGRCreateBody,
  validateGRLines,
  type POOut,
} from "./goods-receipt";

describe("goods receipt helpers", () => {
  it("filters receivable purchase orders and pre-fills remaining unreceived lines (D-094)", () => {
    expect(isReceivablePO({ status: "sent" })).toBe(true);
    expect(isReceivablePO({ status: "partially_received" })).toBe(true);
    expect(isReceivablePO({ status: "draft" })).toBe(false);
    expect(isReceivablePO({ status: "received" })).toBe(false);
    expect(isReceivablePO({ status: "cancelled" })).toBe(false);

    const po: POOut = {
      id: "po-1",
      po_no: "PO-0001",
      status: "partially_received",
      branch: { id: "b1", name: "Mirpur" },
      supplier: { id: "sup-1", name: "Fresh Foods" },
      order_date: "2026-12-18",
      expected_date: "2026-12-20",
      total: "1500.00",
      note: "",
      created_at: "2026-12-18T10:00:00Z",
      items: [
        {
          id: "poi-1",
          variant: { id: "v1", sku: "RICE", name: "Miniket Rice" },
          unit: { id: "u-kg", code: "kg" },
          qty_ordered: "10.000",
          qty_received: "4.000",
          unit_cost: "70.00",
          line_total: "700.00",
        },
        {
          id: "poi-2",
          variant: { id: "v2", sku: "OIL", name: "Oil" },
          unit: { id: "u-l", code: "L" },
          qty_ordered: "5.000",
          qty_received: "5.000",
          unit_cost: "160.00",
          line_total: "800.00",
        },
      ],
    };

    const lines = grLinesFromPO(po);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      variantId: "v1",
      purchaseOrderItemId: "poi-1",
      quantity: "6",
      unitCost: "70.00",
    });
  });

  it("computes exact BigInt line totals, subtotal and grand total", () => {
    expect(grLineTotal("2.5", "70.00")).toBe("175.00");
    expect(grLineTotal("0.333", "100.00")).toBe("33.30");

    const line = grLineFromPicked(pickFromSearch(makeLookupItem()), 1);
    line.quantity = "3";
    line.unitCost = "50.00";
    expect(grTotals([line], { discount: "10.00", sd: "5.00", vat: "21.00" })).toEqual({
      subtotal: "150.00",
      total: "166.00",
    });
  });

  it("validates batch/expiry requirements and builds GRIn body", () => {
    const batchItem = makeLookupItem({
      variant_id: "v-napa",
      track_batches: true,
      has_expiry: true,
    });
    const line = grLineFromPicked(pickFromSearch(batchItem), 1);
    line.quantity = "10";
    line.unitCost = "12.5";

    const invalid = validateGRLines([line]);
    expect(invalid.valid).toBe(false);
    expect(invalid.lineIssues[line.lineId]).toEqual(["batch_required", "expiry_required"]);

    line.batchNo = "B-2026";
    line.expiryDate = "2027-06-30";
    expect(validateGRLines([line]).valid).toBe(true);

    expect(
      toGRCreateBody({
        clientRequestId: "gr-req-1",
        supplierId: "sup-1",
        supplierInvoiceNo: "INV-99",
        lines: [line],
      }),
    ).toEqual({
      client_request_id: "gr-req-1",
      supplier_id: "sup-1",
      supplier_invoice_no: "INV-99",
      items: [
        {
          variant_id: "v-napa",
          unit_id: "u-kg",
          quantity: "10",
          unit_cost: "12.50",
          batch_no: "B-2026",
          expiry_date: "2027-06-30",
        },
      ],
    });
  });
});
