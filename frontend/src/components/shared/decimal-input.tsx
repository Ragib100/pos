"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { MONEY_PLACES, parseDecimalInput, QUANTITY_PLACES, toFixedPlaces } from "@/lib/decimal";
import { cn } from "@/lib/utils";

type DecimalInputProps = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  /** Canonical decimal string, or null when empty. */
  value: string | null;
  onValueChange: (value: string | null) => void;
  places: number;
  allowNegative?: boolean;
  /** Pad to `places` decimals when the field loses focus ("12.5" → "12.50"). */
  padOnBlur?: boolean;
  prefix?: string;
};

/**
 * Text input for decimal strings. Accepts Bangla or ASCII digits and separators, reports a
 * canonical string and never converts to a float. Text that does not parse is kept as typed so the
 * person can fix it; the form's schema reports the error.
 */
export function DecimalInput({
  value,
  onValueChange,
  places,
  allowNegative = false,
  padOnBlur = false,
  prefix,
  className,
  onBlur,
  ...props
}: DecimalInputProps) {
  const [text, setText] = useState(value ?? "");
  const lastReported = useRef<string | null>(value);

  // Follow changes made from outside (form reset, recalled bill), not our own reports.
  useEffect(() => {
    if (value !== lastReported.current) {
      lastReported.current = value;
      setText(value ?? "");
    }
  }, [value]);

  const report = (next: string | null) => {
    lastReported.current = next;
    onValueChange(next);
  };

  const input = (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      className={cn("text-right tabular", prefix && "pl-8", className)}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        const parsed = parseDecimalInput(raw, { places, allowNegative });
        // An unparsable value is reported as typed; the schema turns it into a field error.
        report(parsed.ok ? parsed.value : raw);
      }}
      onBlur={(event) => {
        const parsed = parseDecimalInput(text, { places, allowNegative });
        if (parsed.ok && parsed.value !== null && padOnBlur) {
          const padded = toFixedPlaces(parsed.value, places);
          setText(padded);
          report(padded);
        }
        onBlur?.(event);
      }}
    />
  );

  if (!prefix) return input;
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
      >
        {prefix}
      </span>
      {input}
    </div>
  );
}

/** Money: 2 decimals, taka sign, padded on blur. */
export function MoneyInput(props: Omit<DecimalInputProps, "places" | "prefix" | "padOnBlur">) {
  return <DecimalInput places={MONEY_PLACES} prefix="৳" padOnBlur {...props} />;
}

/** Quantity: up to 3 decimals (weighed items). */
export function QuantityInput(props: Omit<DecimalInputProps, "places">) {
  return <DecimalInput places={QUANTITY_PLACES} {...props} />;
}
