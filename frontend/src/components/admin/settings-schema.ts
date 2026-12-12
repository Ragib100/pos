import { z } from "zod";

import { parseDecimalInput } from "@/lib/decimal";
import type { components } from "@contracts/schema";

export type ShopSettings = components["schemas"]["ShopSettings"];

/** Form values for PG-12: numbers and decimals are kept as text until the form is sent. */
export type SettingsForm = {
  vat_regime: ShopSettings["vat_regime"];
  turnover_tax_percent: string | null;
  service_charge_percent: string | null;
  return_days: string;
  stock_policy: ShopSettings["stock_policy"];
  idle_lock_minutes: string;
  approval_minutes: string;
  digits: ShopSettings["digits"];
  points_per_amount: string | null;
  point_value: string | null;
  expiry_warning_days: string;
  scale_enabled: boolean;
  scale_prefix: string;
  scale_item_digits: string;
  scale_value_type: "weight" | "price";
  scale_value_digits: string;
};

export type SettingsMessages = {
  required: string;
  wholeNumber: string;
  invalidNumber: string;
  tooManyDecimals: string;
  negativeNotAllowed: string;
  scaleTotal: string;
  scalePrefixInvalid: string;
};

const percent = (m: SettingsMessages) =>
  z
    .string()
    .nullable()
    .superRefine((value, ctx) => {
      if (!value) return void ctx.addIssue({ code: "custom", message: m.required });
      const parsed = parseDecimalInput(value, { places: 2 });
      if (!parsed.ok) {
        ctx.addIssue({
          code: "custom",
          message:
            parsed.error === "too_many_decimals"
              ? m.tooManyDecimals
              : parsed.error === "negative"
                ? m.negativeNotAllowed
                : m.invalidNumber,
        });
      }
    });

const wholeNumber = (m: SettingsMessages, min: number, max: number) =>
  z.string().refine((value) => /^\d+$/.test(value) && +value >= min && +value <= max, {
    message: `${m.wholeNumber} (${min}–${max})`,
  });

/** Validation for PG-12, mirroring the limits in contracts/schema.yml and D-046. */
export function settingsSchema(m: SettingsMessages) {
  return z
    .object({
      vat_regime: z.enum(["standard", "reduced_no_credit", "turnover_tax", "exempt"]),
      turnover_tax_percent: percent(m),
      service_charge_percent: percent(m),
      return_days: wholeNumber(m, 0, 365),
      stock_policy: z.enum(["block", "warn_allow", "allow"]),
      idle_lock_minutes: wholeNumber(m, 1, 120),
      approval_minutes: wholeNumber(m, 1, 60),
      digits: z.enum(["bn", "en"]),
      points_per_amount: percent(m),
      point_value: percent(m),
      expiry_warning_days: wholeNumber(m, 0, 365),
      scale_enabled: z.boolean(),
      scale_prefix: z.string(),
      scale_item_digits: z.string(),
      scale_value_type: z.enum(["weight", "price"]),
      scale_value_digits: z.string(),
    })
    .superRefine((v, ctx) => {
      if (!v.scale_enabled) return;
      if (!/^\d{2}$/.test(v.scale_prefix) || v.scale_prefix === "20") {
        ctx.addIssue({ code: "custom", path: ["scale_prefix"], message: m.scalePrefixInvalid });
      }
      const item = Number(v.scale_item_digits);
      const value = Number(v.scale_value_digits);
      const digitsOk = (n: number) => Number.isInteger(n) && n >= 1 && n <= 7;
      if (!digitsOk(item) || !digitsOk(value) || item + value !== 10) {
        ctx.addIssue({ code: "custom", path: ["scale_value_digits"], message: m.scaleTotal });
      }
    });
}

export function toForm(s: ShopSettings): SettingsForm {
  return {
    vat_regime: s.vat_regime,
    turnover_tax_percent: s.turnover_tax_percent,
    service_charge_percent: s.service_charge_percent,
    return_days: String(s.return_days),
    stock_policy: s.stock_policy,
    idle_lock_minutes: String(s.idle_lock_minutes),
    approval_minutes: String(s.approval_minutes),
    digits: s.digits,
    points_per_amount: s.loyalty_rule.points_per_amount,
    point_value: s.loyalty_rule.point_value,
    expiry_warning_days: String(s.expiry_warning_days),
    scale_enabled: s.scale_barcode !== null,
    scale_prefix: s.scale_barcode?.prefix ?? "",
    scale_item_digits: String(s.scale_barcode?.item_digits ?? 5),
    scale_value_type: s.scale_barcode?.value_type ?? "weight",
    scale_value_digits: String(s.scale_barcode?.value_digits ?? 5),
  };
}

const decimal = (value: string | null) => {
  const parsed = parseDecimalInput(value ?? "", { places: 2 });
  return parsed.ok && parsed.value !== null ? parsed.value : "0";
};

export function toPatch(f: SettingsForm): ShopSettings {
  return {
    vat_regime: f.vat_regime,
    turnover_tax_percent: decimal(f.turnover_tax_percent),
    service_charge_percent: decimal(f.service_charge_percent),
    return_days: Number(f.return_days),
    stock_policy: f.stock_policy,
    idle_lock_minutes: Number(f.idle_lock_minutes),
    approval_minutes: Number(f.approval_minutes),
    digits: f.digits,
    loyalty_rule: {
      points_per_amount: decimal(f.points_per_amount),
      point_value: decimal(f.point_value),
    },
    expiry_warning_days: Number(f.expiry_warning_days),
    scale_barcode: f.scale_enabled
      ? {
          prefix: f.scale_prefix,
          item_digits: Number(f.scale_item_digits),
          value_type: f.scale_value_type,
          value_digits: Number(f.scale_value_digits),
        }
      : null,
  };
}
