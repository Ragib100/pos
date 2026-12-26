import { describe, expect, it } from "vitest";

import { formatUnreadBadge, notificationHref, notificationTypeKey } from "./notifications";

describe("notifications helpers", () => {
  it("maps alert types to their target pages (PG-66)", () => {
    expect(
      notificationHref({
        notification_type: "low_stock",
        entity_type: "variant",
        entity_id: "v1",
        branch_id: "b1",
      }),
    ).toBe("/admin/stock?view=low&branch_id=b1");

    expect(
      notificationHref({
        notification_type: "expiry",
        entity_type: "batch",
        entity_id: "batch-1",
        branch_id: null,
      }),
    ).toBe("/admin/stock?view=expiring");

    expect(
      notificationHref({
        notification_type: "due_overdue",
        entity_type: "customer",
        entity_id: "c1",
        branch_id: null,
      }),
    ).toBe("/admin/customers/dues");

    expect(
      notificationHref({
        notification_type: "shift_difference",
        entity_type: "shift",
        entity_id: "s-42",
        branch_id: "b1",
      }),
    ).toBe("/admin/shifts/s-42");

    expect(
      notificationHref({
        notification_type: "shift_difference",
        entity_type: "shift",
        entity_id: null,
        branch_id: null,
      }),
    ).toBe("/admin/shifts");

    expect(
      notificationHref({
        notification_type: "system",
        entity_type: "",
        entity_id: null,
        branch_id: null,
      }),
    ).toBeNull();
  });

  it("maps notification types to strict translation keys", () => {
    expect(notificationTypeKey("low_stock")).toBe("type_low_stock");
    expect(notificationTypeKey("expiry")).toBe("type_expiry");
    expect(notificationTypeKey("due_overdue")).toBe("type_due_overdue");
    expect(notificationTypeKey("shift_difference")).toBe("type_shift_difference");
    expect(notificationTypeKey("system")).toBe("type_system");
    expect(notificationTypeKey("unknown")).toBe("type_system");
  });

  it("formats unread badge count and caps above 99", () => {
    const fmt = (n: number) => String(n);
    expect(formatUnreadBadge(0, fmt)).toBe("");
    expect(formatUnreadBadge(5, fmt)).toBe("5");
    expect(formatUnreadBadge(99, fmt)).toBe("99");
    expect(formatUnreadBadge(142, fmt)).toBe("99+");
  });
});
