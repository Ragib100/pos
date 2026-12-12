/**
 * Key combinations for the shortcut framework, written like "F2", "Escape", "ctrl+/", "shift+F1".
 * Pure functions so matching is unit tested.
 */
export type Shortcut = {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
};

const MODIFIERS = ["ctrl", "alt", "shift", "meta"] as const;

export function parseShortcut(spec: string): Shortcut {
  const parts = spec.split("+").map((part) => part.trim());
  // "ctrl++" means ctrl and the plus key.
  const key = spec.endsWith("++") ? "+" : (parts.pop() ?? "");
  const mods = new Set(parts.map((part) => part.toLowerCase()));
  for (const mod of mods) {
    if (mod && !(MODIFIERS as readonly string[]).includes(mod)) {
      throw new Error(`Unknown modifier "${mod}" in shortcut "${spec}"`);
    }
  }
  return {
    key: normalizeKey(key),
    ctrl: mods.has("ctrl"),
    alt: mods.has("alt"),
    shift: mods.has("shift"),
    meta: mods.has("meta"),
  };
}

function normalizeKey(key: string) {
  if (/^f\d{1,2}$/i.test(key)) return key.toUpperCase();
  if (key.length === 1) return key.toLowerCase();
  const named: Record<string, string> = { esc: "Escape", del: "Delete", return: "Enter" };
  const lower = key.toLowerCase();
  return named[lower] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

type KeyEventLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

export function matchesShortcut(shortcut: Shortcut, event: KeyEventLike): boolean {
  return (
    normalizeKey(event.key) === shortcut.key &&
    event.ctrlKey === shortcut.ctrl &&
    event.altKey === shortcut.alt &&
    event.metaKey === shortcut.meta &&
    // Shift changes printable characters ("?" is shift+/), so it only counts for named keys.
    (shortcut.key.length === 1 || event.shiftKey === shortcut.shift)
  );
}

/** Function keys, Escape and Ctrl/Alt combinations also work while typing in a field. */
export function worksWhileTyping(shortcut: Shortcut): boolean {
  return (
    /^F\d{1,2}$/.test(shortcut.key) || shortcut.key === "Escape" || shortcut.ctrl || shortcut.alt
  );
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  const type = (target as HTMLInputElement).type;
  return !["button", "checkbox", "radio", "submit", "reset", "range", "color"].includes(type);
}

/** "ctrl+/" → "Ctrl + /" for the help overlay. */
export function formatShortcut(spec: string): string {
  const shortcut = parseShortcut(spec);
  const parts = [
    shortcut.ctrl && "Ctrl",
    shortcut.alt && "Alt",
    shortcut.shift && "Shift",
    shortcut.meta && "Meta",
    shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key,
  ].filter(Boolean);
  return parts.join(" + ");
}
