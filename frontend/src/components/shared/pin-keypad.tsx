"use client";

import { DeleteIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, type ComponentProps, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { toAsciiDigits, toBanglaDigits } from "@/lib/decimal";
import { cn } from "@/lib/utils";

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;

/**
 * Touch PIN keypad (D-023) for PIN sign-in, the screen lock and manager approval (PG-04, PG-05,
 * PG-39). Works with taps and with a keyboard: digits (Bangla or ASCII), Backspace, Escape to
 * clear, Enter to submit. The PIN is never shown, only a dot per digit.
 */
export function PinKeypad({
  value,
  onChange,
  onSubmit,
  disabled = false,
  submitLabel,
  minLength = PIN_MIN_LENGTH,
  maxLength = PIN_MAX_LENGTH,
  autoFocus = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (pin: string) => void;
  disabled?: boolean;
  submitLabel?: string;
  minLength?: number;
  maxLength?: number;
  /** Take keyboard focus when shown, so a PIN can be typed straight away. */
  autoFocus?: boolean;
  className?: string;
}) {
  const t = useTranslations("pinKeypad");
  const locale = useLocale();
  const showDigit = (digit: string) => (locale === "bn" ? toBanglaDigits(digit) : digit);
  const canSubmit = !disabled && value.length >= minLength;
  const groupRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoFocus) groupRef.current?.focus();
  }, [autoFocus]);

  const press = useCallback(
    (digit: string) => {
      if (!disabled && value.length < maxLength) onChange(value + digit);
    },
    [disabled, maxLength, onChange, value],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const key = toAsciiDigits(event.key);
    if (/^\d$/.test(key)) {
      event.preventDefault();
      press(key);
    } else if (event.key === "Backspace") {
      event.preventDefault();
      onChange(value.slice(0, -1));
    } else if (event.key === "Escape") {
      event.preventDefault();
      onChange("");
    } else if (event.key === "Enter" && canSubmit) {
      event.preventDefault();
      onSubmit(value);
    }
  };

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={t("label")}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={cn("w-full max-w-xs space-y-4 rounded-xl outline-none", className)}
    >
      <div
        className="flex h-touch items-center justify-center gap-3"
        aria-live="polite"
        aria-label={t("digitsEntered", { count: value.length })}
        role="status"
      >
        {Array.from({ length: maxLength }, (_, index) => (
          <span
            key={index}
            data-filled={index < value.length || undefined}
            className={cn(
              "size-4 rounded-full border-2 border-input transition-colors",
              index < value.length && "border-inverse bg-inverse",
              index >= minLength && index >= value.length && "opacity-40",
            )}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <KeypadKey key={digit} disabled={disabled} onClick={() => press(digit)}>
            {showDigit(digit)}
          </KeypadKey>
        ))}
        <KeypadKey disabled={disabled || value === ""} onClick={() => onChange("")}>
          <span className="text-sm">{t("clear")}</span>
        </KeypadKey>
        <KeypadKey disabled={disabled} onClick={() => press("0")}>
          {showDigit("0")}
        </KeypadKey>
        <KeypadKey
          disabled={disabled || value === ""}
          onClick={() => onChange(value.slice(0, -1))}
          aria-label={t("backspace")}
        >
          <DeleteIcon className="size-6" />
        </KeypadKey>
      </div>

      <Button size="touch" className="w-full" disabled={!canSubmit} onClick={() => onSubmit(value)}>
        {submitLabel ?? t("submit")}
      </Button>
    </div>
  );
}

function KeypadKey({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      className="h-key w-full text-2xl font-bold"
      // Keep focus on the keypad group so physical keys keep working after a tap.
      onMouseDown={(event) => event.preventDefault()}
      {...props}
    >
      {children}
    </Button>
  );
}
