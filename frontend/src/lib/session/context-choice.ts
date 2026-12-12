import type { components } from "@contracts/schema";

export type Membership = components["schemas"]["MembershipOut"];
export type ContextChoice = {
  membership_id: string;
  branch_id: string;
  register_id: string | null;
};

export const LAST_CONTEXT_KEY = "pos:last-context";

export function registersOf(membership: Membership | undefined, branchId: string | null) {
  if (!membership || !branchId) return [];
  return membership.registers.filter((register) => register.branch_id === branchId);
}

/** True when `choice` is still allowed by the user's memberships. */
export function isValidChoice(memberships: Membership[], choice: ContextChoice | null) {
  if (!choice) return false;
  const membership = memberships.find((m) => m.membership_id === choice.membership_id);
  if (!membership || !membership.branches.some((b) => b.id === choice.branch_id)) return false;
  return (
    choice.register_id === null ||
    registersOf(membership, choice.branch_id).some((r) => r.id === choice.register_id)
  );
}

/**
 * What the context form starts with (PG-02): the last choice on this device when it is still
 * allowed, otherwise the only option at each level (shop, branch, register) where there is one.
 */
export function initialChoice(
  memberships: Membership[],
  remembered: ContextChoice | null,
): { membership_id: string | null; branch_id: string | null; register_id: string | null } {
  if (isValidChoice(memberships, remembered)) return remembered!;
  const membership = memberships.length === 1 ? memberships[0] : undefined;
  const branch = membership?.branches.length === 1 ? membership.branches[0] : undefined;
  const registers = registersOf(membership, branch?.id ?? null);
  return {
    membership_id: membership?.membership_id ?? null,
    branch_id: branch?.id ?? null,
    register_id: registers.length === 1 ? registers[0].id : null,
  };
}

export function readRememberedChoice(): ContextChoice | null {
  try {
    const raw = localStorage.getItem(LAST_CONTEXT_KEY);
    return raw ? (JSON.parse(raw) as ContextChoice) : null;
  } catch {
    return null;
  }
}

export function rememberChoice(choice: ContextChoice) {
  try {
    localStorage.setItem(LAST_CONTEXT_KEY, JSON.stringify(choice));
  } catch {
    // Storage can be unavailable (private mode); remembering is only a convenience.
  }
}

/**
 * After password sign-in (PG-01): exactly one shop, one branch and at most one register there means
 * nothing to choose, so the context is set straight away. Otherwise null (go to /select-context).
 */
export function singleContextChoice(memberships: Membership[]): ContextChoice | null {
  if (memberships.length !== 1) return null;
  const [membership] = memberships;
  if (membership.branches.length !== 1) return null;
  const registers = registersOf(membership, membership.branches[0].id);
  if (registers.length > 1) return null;
  return {
    membership_id: membership.membership_id,
    branch_id: membership.branches[0].id,
    register_id: registers[0]?.id ?? null,
  };
}
