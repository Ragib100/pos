import { z } from "zod";

import { parseDecimalInput, type DecimalError } from "./decimal";

export type DecimalMessages = {
  required: string;
  invalidNumber: string;
  tooManyDecimals: string;
  negativeNotAllowed: string;
};

const errorMessage = (messages: DecimalMessages, error: DecimalError) =>
  ({
    invalid: messages.invalidNumber,
    too_many_decimals: messages.tooManyDecimals,
    negative: messages.negativeNotAllowed,
  })[error];

/**
 * A decimal-string field for zod (money, quantity, percent). The value is what DecimalInput
 * reports: a canonical string, null when empty, or the raw text when it did not parse.
 */
export function decimalString(
  messages: DecimalMessages,
  {
    places,
    required = false,
    allowNegative = false,
  }: {
    places: number;
    required?: boolean;
    allowNegative?: boolean;
  },
) {
  return z
    .string()
    .nullable()
    .superRefine((value, ctx) => {
      if (value === null || value === "") {
        if (required) ctx.addIssue({ code: "custom", message: messages.required });
        return;
      }
      const parsed = parseDecimalInput(value, { places, allowNegative });
      if (!parsed.ok)
        ctx.addIssue({ code: "custom", message: errorMessage(messages, parsed.error) });
    });
}
