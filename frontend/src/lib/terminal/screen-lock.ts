/**
 * Terminal screen lock state (PG-05, D-043). The lock is kept in localStorage so a refresh or a
 * second tab stays locked; it does not end the session, which the server ends after 12 hours.
 */
export const LOCK_STORAGE_KEY = "pos:screen-locked";

/**
 * Minutes without input before the terminal locks. The shop setting `idle_lock_minutes` replaces
 * this default once auth.me carries it (requested by handoff; settings.get needs
 * shop.settings.update, which cashiers do not have).
 */
export const DEFAULT_IDLE_LOCK_MINUTES = 5;

export function readLocked(): boolean {
  try {
    return localStorage.getItem(LOCK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeLocked(locked: boolean) {
  try {
    if (locked) localStorage.setItem(LOCK_STORAGE_KEY, "1");
    else localStorage.removeItem(LOCK_STORAGE_KEY);
  } catch {
    // Without storage the lock still works for this page; it just does not survive a refresh.
  }
}

/** Events that count as activity and restart the idle timer. */
export const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
] as const;
