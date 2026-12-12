import type { components } from "@contracts/schema";

export type Grant = components["schemas"]["Grant"];
export type Permission = components["schemas"]["PermissionOut"];

/** Permissions grouped by area, areas and codes in a stable order (PG-14 matrix). */
export function groupByArea(permissions: Permission[]): [string, Permission[]][] {
  const groups = new Map<string, Permission[]>();
  for (const permission of permissions) {
    const list = groups.get(permission.area) ?? [];
    list.push(permission);
    groups.set(permission.area, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([area, list]) => [area, [...list].sort((a, b) => a.code.localeCompare(b.code))]);
}

/** Turns a permission on or off; turning it off also drops "needs approval". */
export function toggleGrant(grants: Grant[], code: string, on: boolean): Grant[] {
  const rest = grants.filter((grant) => grant.code !== code);
  return on ? [...rest, { code, requires_approval: false }] : rest;
}

/** Sets "needs approval" on a granted permission; does nothing if it is not granted. */
export function setApproval(grants: Grant[], code: string, requiresApproval: boolean): Grant[] {
  return grants.map((grant) =>
    grant.code === code ? { ...grant, requires_approval: requiresApproval } : grant,
  );
}

/** Grants sorted by code, so a saved role compares equal to what was loaded. */
export function normalizeGrants(grants: Grant[]): Grant[] {
  return [...grants]
    .map((grant) => ({ code: grant.code, requires_approval: grant.requires_approval ?? false }))
    .sort((a, b) => a.code.localeCompare(b.code));
}
