import { describe, expect, it } from "vitest";

import { groupByArea, normalizeGrants, setApproval, toggleGrant } from "./role-grants";

describe("role grants", () => {
  it("groups permissions by area in a stable order", () => {
    const groups = groupByArea([
      { code: "sale.void", area: "sales", description: "" },
      { code: "catalog.view", area: "catalog", description: "" },
      { code: "sale.create", area: "sales", description: "" },
    ]);
    expect(groups.map(([area, list]) => [area, list.map((p) => p.code)])).toEqual([
      ["catalog", ["catalog.view"]],
      ["sales", ["sale.create", "sale.void"]],
    ]);
  });

  it("toggles a permission and drops its approval flag when removed", () => {
    let grants = toggleGrant([], "sale.void", true);
    grants = setApproval(grants, "sale.void", true);
    expect(grants).toEqual([{ code: "sale.void", requires_approval: true }]);
    expect(toggleGrant(grants, "sale.void", false)).toEqual([]);
    expect(setApproval([], "sale.void", true)).toEqual([]);
  });

  it("normalizes for comparison", () => {
    expect(
      normalizeGrants([
        { code: "b", requires_approval: false },
        { code: "a", requires_approval: true },
      ]),
    ).toEqual([
      { code: "a", requires_approval: true },
      { code: "b", requires_approval: false },
    ]);
  });
});
