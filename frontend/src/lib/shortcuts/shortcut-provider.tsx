"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  isEditableTarget,
  matchesShortcut,
  parseShortcut,
  worksWhileTyping,
  type Shortcut,
} from "./keys";

/**
 * Keyboard shortcut framework (F1-00; the POS screen must work without a mouse, FR-S-12).
 * - One window listener; screens register keys with useShortcut().
 * - Layers: "page" shortcuts are off while a "dialog" layer has any shortcut registered, so an open
 *   dialog owns the keyboard.
 * - Function keys, Escape and Ctrl/Alt combinations work while typing (the scan box keeps focus);
 *   plain keys do not, so typing a "2" never triggers a shortcut.
 * - A matched key's browser default is prevented (F1 help, F5 reload, Ctrl+P print...).
 */
export type ShortcutLayer = "page" | "dialog";

export type ShortcutEntry = {
  id: string;
  keys: string;
  description: string;
  layer: ShortcutLayer;
  allowInInputs?: boolean;
};

type Registration = ShortcutEntry & {
  parsed: Shortcut;
  handler: { current: (event: KeyboardEvent) => void };
};

const LAYER_ORDER: Record<ShortcutLayer, number> = { page: 0, dialog: 1 };

class ShortcutRegistry {
  private entries = new Map<string, Registration>();
  private listeners = new Set<() => void>();
  private snapshot: ShortcutEntry[] = [];

  register(registration: Registration) {
    this.entries.set(registration.id, registration);
    this.emit();
    return () => {
      this.entries.delete(registration.id);
      this.emit();
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = [...this.entries.values()].map(
      ({ id, keys, description, layer, allowInInputs }) => ({
        id,
        keys,
        description,
        layer,
        allowInInputs,
      }),
    );
    this.listeners.forEach((listener) => listener());
  }

  /** Runs the matching handler of the top layer. Returns true when a shortcut ran. */
  dispatch(event: KeyboardEvent): boolean {
    if (event.defaultPrevented || event.isComposing) return false;
    const all = [...this.entries.values()];
    if (all.length === 0) return false;
    const top = Math.max(...all.map((entry) => LAYER_ORDER[entry.layer]));
    const typing = isEditableTarget(event.target);
    const match = all
      .filter((entry) => LAYER_ORDER[entry.layer] === top)
      .reverse() // the most recently registered wins
      .find(
        (entry) =>
          matchesShortcut(entry.parsed, event) &&
          (!typing || (entry.allowInInputs ?? worksWhileTyping(entry.parsed))),
      );
    if (!match) return false;
    event.preventDefault();
    match.handler.current(event);
    return true;
  }
}

const RegistryContext = createContext<ShortcutRegistry | null>(null);

export function ShortcutProvider({ children }: { children: ReactNode }) {
  const registry = useMemo(() => new ShortcutRegistry(), []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => registry.dispatch(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [registry]);
  return <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>;
}

function useRegistry() {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("useShortcut needs a <ShortcutProvider> above it");
  return registry;
}

/**
 * Registers a shortcut while the component is mounted (and `enabled`).
 *   useShortcut("F2", holdBill, { description: t("hold") });
 */
export function useShortcut(
  keys: string,
  handler: (event: KeyboardEvent) => void,
  {
    description,
    layer = "page",
    enabled = true,
    allowInInputs,
  }: {
    description: string;
    layer?: ShortcutLayer;
    enabled?: boolean;
    allowInInputs?: boolean;
  },
) {
  const registry = useRegistry();
  const id = useId();
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!enabled) return;
    return registry.register({
      id,
      keys,
      description,
      layer,
      allowInInputs,
      parsed: parseShortcut(keys),
      handler: handlerRef,
    });
  }, [registry, id, keys, description, layer, enabled, allowInInputs]);
}

/** The shortcuts registered right now, for the help overlay. */
export function useRegisteredShortcuts(): ShortcutEntry[] {
  const registry = useRegistry();
  const empty = useCallback(() => [] as ShortcutEntry[], []);
  return useSyncExternalStore(registry.subscribe, registry.getSnapshot, empty);
}
