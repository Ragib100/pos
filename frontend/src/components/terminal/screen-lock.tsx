"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LockIcon, LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { AuthErrorAlert } from "@/components/session/auth-error";
import { PinKeypad } from "@/components/shared/pin-keypad";
import { Button, type ButtonProps } from "@/components/ui/button";
import { api, call } from "@/lib/api/client";
import { useMe } from "@/lib/session/me";
import { PIN_PATH } from "@/lib/session/routing";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import {
  DEFAULT_IDLE_LOCK_MINUTES,
  LOCK_STORAGE_KEY,
  readLocked,
  writeLocked,
} from "@/lib/terminal/screen-lock";
import { useIdleTimer } from "@/lib/terminal/use-idle-timer";

const LockContext = createContext<{ lock: () => void } | null>(null);

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === LOCK_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
function setLocked(locked: boolean) {
  writeLocked(locked);
  listeners.forEach((listener) => listener());
}

/**
 * PG-05 Screen lock for terminal pages: locks after `idle_lock_minutes` without input or with the
 * Lock button, and stays locked across refreshes and tabs. The page stays mounted underneath, so a
 * bill in progress is kept. Unlocking checks the PIN with auth.verify_pin.
 */
export function ScreenLockProvider({
  children,
  idleMinutes = DEFAULT_IDLE_LOCK_MINUTES,
}: {
  children: ReactNode;
  idleMinutes?: number;
}) {
  const locked = useSyncExternalStore(subscribe, readLocked, () => false);
  const lock = useCallback(() => setLocked(true), []);
  useIdleTimer(idleMinutes * 60_000, lock, !locked);

  return (
    <LockContext.Provider value={{ lock }}>
      <div inert={locked || undefined} aria-hidden={locked || undefined} className="contents">
        {children}
      </div>
      {locked ? <LockOverlay /> : null}
    </LockContext.Provider>
  );
}

export function useScreenLock() {
  const context = useContext(LockContext);
  if (!context) throw new Error("useScreenLock needs a <ScreenLockProvider> above it");
  return context;
}

/** Clears the lock, for a new sign-in on this device. */
export function clearScreenLock() {
  setLocked(false);
}

export function LockButton({ size = "touch" }: { size?: ButtonProps["size"] }) {
  const { lock } = useScreenLock();
  const t = useTranslations("terminal");
  return (
    <Button variant="destructive-soft" size={size} onClick={lock}>
      <LockIcon />
      {t("lock")}
    </Button>
  );
}

function LockOverlay() {
  const t = useTranslations("terminal");
  const { data: me } = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState("");

  // The overlay owns the keyboard: page shortcuts (F-keys of the sales screen) are off.
  useShortcut("Escape", () => setPin(""), { description: t("locked"), layer: "dialog" });

  const unlock = useMutation({
    mutationFn: (value: string) =>
      call(api.POST("/api/v1/auth/verify-pin", { body: { pin: value } })),
    onSuccess: () => {
      setPin("");
      setLocked(false);
    },
    onError: () => setPin(""),
  });

  const signOut = useMutation({
    mutationFn: () => call(api.POST("/api/v1/auth/logout")),
    meta: { skipGlobalErrors: true },
    onSettled: () => {
      setLocked(false);
      queryClient.clear();
      router.replace(PIN_PATH);
    },
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="screen-lock-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-background p-4"
    >
      <div className="flex w-full max-w-sm flex-col items-center gap-4 text-center">
        <LockIcon className="size-10 text-muted-foreground" />
        <div className="space-y-1">
          <h1 id="screen-lock-title" className="text-xl font-bold">
            {t("locked")}
          </h1>
          {me ? <p className="font-semibold">{me.user.full_name}</p> : null}
          <p className="text-sm text-muted-foreground">{t("lockedHelp")}</p>
        </div>
        <AuthErrorAlert
          error={unlock.error}
          wrongMessage={t("wrongPin")}
          lockedMessage={(time) => t("pinLocked", { time })}
        />
        <div className="w-full">
          <PinKeypad
            autoFocus
            className="mx-auto"
            value={pin}
            onChange={setPin}
            disabled={unlock.isPending}
            submitLabel={t("unlock")}
            onSubmit={(value) => unlock.mutate(value)}
          />
        </div>
        <Button
          variant="ghost"
          size="touch"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          <LogOutIcon />
          {t("signOut")}
        </Button>
      </div>
    </div>
  );
}
