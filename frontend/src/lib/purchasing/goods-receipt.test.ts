import { describe, expect, it } from "vitest";

import { pickFromSearch } from "@/lib/catalog/lookup";
import { makeLookupItem } from "@/test/fixtures";

import {
  formatPOPrintText,
  grLineFromPicked,
  grLinesFromPO,
  grLineTotal,
  grTotals,
  isReceivablePO,
  isSupplierOverpay,
  poTotal,
  prLinesFromGR,
  prTotal,
  toGRCreateBody,
  toPOBody,
  toPRCreateBody,
  toSupplierBody,
  validateGRLines,
  type GROut,
  type POOut,
  type POPrintOut,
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

  it("normalizes suppliers, detects overpay, computes PO/PR totals and formats PO print", () => {
    expect(
      toSupplierBody({
        name: " Square ",
        contactPerson: " Kamal ",
        phone: " ০১৭১১০০০০০১ ",
        email: "",
        address: " Dhaka ",
        binNumber: " ০০১২৩ ",
        status: "active",
      }),
    ).toMatchObject({ name: "Square", phone: "01711000001", bin_number: "00123" });

    expect(isSupplierOverpay("500.00", "500.00")).toBe(false);
    expect(isSupplierOverpay("500.00", "500.01")).toBe(true);

    expect(
      poTotal([
        {
          lineId: "l1",
          variantId: "v1",
          sku: "RICE",
          name: "Rice",
          unitId: "u1",
          unitCode: "kg",
          units: [],
          qtyOrdered: "10",
          unitCost: "70.00",
        },
      ]),
    ).toBe("700.00");

    expect(
      toPOBody({
        supplierId: "sup-1",
        orderDate: "2026-12-20",
        lines: [
          {
            lineId: "l1",
            variantId: "v1",
            sku: "RICE",
            name: "Rice",
            unitId: "u1",
            unitCode: "kg",
            units: [],
            qtyOrdered: "5",
            unitCost: "70",
          },
        ],
      }),
    ).toMatchObject({
      supplier_id: "sup-1",
      order_date: "2026-12-20",
      items: [{ variant_id: "v1", unit_id: "u1", qty_ordered: "5", unit_cost: "70.00" }],
    });

    const printDoc: POPrintOut = {
      shop: {
        name: "Bismillah Store",
        name_bn: "বিসমিল্লাহ",
        bin_number: "00123",
        phone: "017",
        address: "Dhaka",
      },
      branch: {
        name: "Mirpur",
        name_bn: "মিরপুর",
        bin_number: "",
        phone: "",
        address: "",
      },
      supplier: {
        name: "Square",
        contact_person: "Kamal",
        phone: "01711",
        address: "Dhaka",
        bin_number: "",
      },
      po_no: "PO-0001",
      status: "sent",
      order_date: "2026-12-20",
      expected_date: "2026-12-22",
      lines: [
        {
          id: "i1",
          variant: { id: "v1", sku: "RICE", name: "Rice" },
          unit: { id: "u1", code: "kg" },
          qty_ordered: "10.000",
          qty_received: "0.000",
          unit_cost: "70.00",
          line_total: "700.00",
        },
      ],
      total: "700.00",
      note: "Urgent",
    };
    expect(formatPOPrintText(printDoc)).toContain("PURCHASE ORDER");
    expect(formatPOPrintText(printDoc)).toContain("PO-0001");

    const gr: GROut = {
      id: "gr-1",
      receipt_no: "GR-1",
      branch: { id: "b1", name: "Mirpur" },
      supplier: { id: "sup-1", name: "Square" },
      purchase_order_id: null,
      supplier_invoice_no: "INV-1",
      subtotal: "700.00",
      discount_total: "0.00",
      sd_total: "0.00",
      vat_total: "0.00",
      total: "700.00",
      received_by: { id: "u1", name: "Owner" },
      received_at: "2026-12-20T10:00:00Z",
      items: [
        {
          id: "gi-1",
          variant: { id: "v1", sku: "RICE", name: "Rice" },
          unit: { id: "u1", code: "kg" },
          purchase_order_item_id: null,
          batch_id: "bat-1",
          batch_no: "B1",
          expiry_date: "2027-01-01",
          quantity: "10.000",
          base_quantity: "10.000",
          unit_cost: "70.00",
          line_total: "700.00",
          landed_unit_cost: "70.00",
        },
      ],
    };
    const prLines = prLinesFromGR(gr);
    prLines[0].quantity = "2";
    expect(prTotal(prLines)).toBe("140.00");
    expect(
      toPRCreateBody({
        supplierId: "sup-1",
        goodsReceiptId: "gr-1",
        reason: "Damaged",
        lines: prLines,
      }),
    ).toEqual({
      supplier_id: "sup-1",
      goods_receipt_id: "gr-1",
      reason: "Damaged",
      items: [{ variant_id: "v1", batch_id: "bat-1", quantity: "2", unit_cost: "70.00" }],
    });
  });
});
